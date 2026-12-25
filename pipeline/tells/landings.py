"""Validated per-ability throw models and trapwire ground-truth checks.

Fits pure-NumPy ridge regression models predicting horizontal landing distance
from (aim pitch dz, forward velocity, vertical velocity, ray wall distance)
using GRID damage events as ground truth. Evaluated with 5-fold cross-validation
grouped by game_id so rounds from the same match never leak across folds.
"""
from __future__ import annotations

import math

import numpy as np

from .config import ALL_UTILITY
from .geometry import Occupancy, point_to_segment_dist, wall_distance

THROWN_IDS: list[str] = [ab for ab, spec in ALL_UTILITY.items() if spec["kind"] == "thrown"]
RIDGE_LAMBDA = 0.5
ERROR_BIN_EDGES = (0.0, 3.0, 6.0, 10.0)


class ThrowModel:
    """Fitted standardized ridge regression model predicting thrown utility landing distance."""

    def __init__(
        self,
        ability: str,
        weights: np.ndarray,
        min_range_m: float = 1.0,
        max_range_m: float = 55.0,
        metrics: dict | None = None,
    ) -> None:
        self.ability = ability
        self.weights = weights
        self.min_range_m = min_range_m
        self.max_range_m = max_range_m
        self.metrics = metrics


def build_features(dz: np.ndarray, v_fwd: np.ndarray, vz: np.ndarray, wall_dist_m: np.ndarray) -> np.ndarray:
    """Feature matrix [1, dz, dz^2, dz^3, v_fwd, vz, dz*v_fwd, wall_dist_m, min(wall_dist_m, 25)]."""
    dz = np.asarray(dz, dtype=float)
    v_fwd = np.asarray(v_fwd, dtype=float)
    vz = np.asarray(vz, dtype=float)
    wd = np.asarray(wall_dist_m, dtype=float)
    return np.column_stack([
        np.ones(len(dz)),
        dz,
        dz * dz,
        dz * dz * dz,
        v_fwd,
        vz,
        dz * v_fwd,
        wd,
        np.minimum(wd, 25.0),
    ])


def fit_ridge(x_mat: np.ndarray, y: np.ndarray, lam: float = RIDGE_LAMBDA) -> np.ndarray:
    """Standardized ridge regression (keeps intercept unpenalized and treats dz/dz^2/dz^3 fairly)."""
    mu = x_mat[:, 1:].mean(axis=0)
    sd = x_mat[:, 1:].std(axis=0)
    sd = np.where(sd < 1e-8, 1.0, sd)
    x_scaled = np.column_stack([np.ones(len(x_mat)), (x_mat[:, 1:] - mu) / sd])
    reg = lam * np.eye(x_scaled.shape[1])
    reg[0, 0] = 0.0
    ws = np.linalg.solve(x_scaled.T @ x_scaled + reg, x_scaled.T @ y)
    # Transform back to original feature scale
    w = np.zeros(x_mat.shape[1], dtype=float)
    w[1:] = ws[1:] / sd
    w[0] = ws[0] - float(np.dot(w[1:], mu))
    return w


def error_bins(errs_m: np.ndarray) -> list[dict]:
    labels = ["0-3 m", "3-6 m", "6-10 m", "10 m+"]
    counts = [
        int(((errs_m >= 0.0) & (errs_m < 3.0)).sum()),
        int(((errs_m >= 3.0) & (errs_m < 6.0)).sum()),
        int(((errs_m >= 6.0) & (errs_m < 10.0)).sum()),
        int((errs_m >= 10.0).sum()),
    ]
    return [{"label": lbl, "count": cnt} for lbl, cnt in zip(labels, counts)]


def fit_and_validate_throw_models(con, geo: dict) -> tuple[dict[str, ThrowModel], list[dict]]:
    """Fit and 5-fold game-grouped CV validate a throw model for every thrown ability."""
    models: dict[str, ThrowModel] = {}
    validation: list[dict] = []

    for ab in THROWN_IDS:
        spec = ALL_UTILITY[ab]
        dat = con.execute("""
            WITH matched AS (
              SELECT c.game_id, c.map, c.px, c.py, c.dx, c.dy, c.dz, c.velx, c.vely, c.velz,
                     d.vx, d.vy, d.t - c.t AS dt
              FROM damage_r d
              JOIN casts_r c
                ON c.game_id = d.game_id AND c.round_no = d.round_no
               AND c.player_id = d.attacker_id AND c.ability = d.source
               AND d.t >= c.t AND d.t - c.t <= 12.0 AND c.quality = 'ok' AND NOT c.low_rate
              WHERE d.source = $ab
              QUALIFY ROW_NUMBER() OVER (PARTITION BY d.game_id, d.round_no, d.attacker_id, c.ts ORDER BY d.t) = 1
            )
            SELECT game_id, map, px, py, dx, dy, dz, velx, vely, velz, vx, vy FROM matched
        """, {"ab": ab}).fetchnumpy()

        n = len(dat["px"])
        if n < 50:
            continue

        game_ids = dat["game_id"]
        maps = dat["map"]
        px = dat["px"].astype(float)
        py = dat["py"].astype(float)
        dx = dat["dx"].astype(float)
        dy = dat["dy"].astype(float)
        dz = dat["dz"].astype(float)
        velx = dat["velx"].astype(float)
        vely = dat["vely"].astype(float)
        velz = dat["velz"].astype(float)
        vx = dat["vx"].astype(float)
        vy = dat["vy"].astype(float)

        # Compute wall distance along 2D aim ray per cast (cm -> m).
        wd_m = np.zeros(n, dtype=float)
        for i in range(n):
            m = maps[i]
            if m in geo:
                occ = geo[m][0]
                wd_m[i] = wall_distance(occ, px[i], py[i], dx[i], dy[i], max_cm=4000.0) / 100.0
            else:
                wd_m[i] = 25.0

        h = np.hypot(dx, dy) + 1e-9
        ux, uy = dx / h, dy / h
        v_fwd = (velx * ux + vely * uy) / 100.0
        vz = velz / 100.0
        true_r_m = np.hypot(vx - px, vy - py) / 100.0

        x_mat = build_features(dz, v_fwd, vz, wd_m)

        # 5-fold CV grouped by game_id (deterministic hash order)
        unique_games = sorted(set(game_ids.tolist()))
        g2fold = {g: i % 5 for i, g in enumerate(unique_games)}
        folds = np.array([g2fold[g] for g in game_ids.tolist()], dtype=int)

        max_r = spec["max_range"] / 100.0
        pred_x = np.zeros(n, dtype=float)
        pred_y = np.zeros(n, dtype=float)
        errs = np.zeros(n, dtype=float)
        base_errs = np.hypot(vx - px, vy - py) / 100.0
        zone_hits = 0
        zone_total = 0

        for f in range(5):
            te = folds == f
            tr = ~te
            if tr.sum() < 15 or te.sum() == 0:
                continue
            w = fit_ridge(x_mat[tr], true_r_m[tr])
            pr = np.clip(x_mat[te] @ w, 1.0, max_r)
            px_te = px[te] + ux[te] * pr * 100.0
            py_te = py[te] + uy[te] * pr * 100.0
            pred_x[te] = px_te
            pred_y[te] = py_te
            errs[te] = np.hypot(vx[te] - px_te, vy[te] - py_te) / 100.0

            te_idx = np.flatnonzero(te)
            for idx, lx_i, ly_i in zip(te_idx, px_te, py_te):
                m = maps[idx]
                if m in geo:
                    occ, zones = geo[m]
                    zp = int(zones.zone_of(occ, [lx_i], [ly_i])[0])
                    zv = int(zones.zone_of(occ, [vx[idx]], [vy[idx]])[0])
                    zone_total += 1
                    if zp == zv:
                        zone_hits += 1

        w_full = fit_ridge(x_mat, true_r_m)
        med_err = float(np.median(errs))
        med_base = float(np.median(base_errs))
        reduction = (1.0 - med_err / max(med_base, 1e-6)) * 100.0
        zone_match = (zone_hits / zone_total * 100.0) if zone_total else 0.0

        metrics = {
            "id": ab,
            "label": spec["label"],
            "agent": spec["agent"],
            "category": spec["category"],
            "model": "ridge_throw_cv",
            "n": n,
            "games": len(unique_games),
            "medianErrM": round(med_err, 2),
            "p25ErrM": round(float(np.percentile(errs, 25)), 2),
            "p75ErrM": round(float(np.percentile(errs, 75)), 2),
            "baselineErrM": round(med_base, 2),
            "reductionPct": round(reduction, 1),
            "zoneMatchPct": round(zone_match, 1),
            "bins": error_bins(errs),
        }
        models[ab] = ThrowModel(ability=ab, weights=w_full, min_range_m=1.0, max_range_m=max_r, metrics=metrics)
        validation.append(metrics)
        print(
            f"  [throw CV] {ab:13s}: n={n:4d} ({len(unique_games):3d} games) "
            f"med={med_err:.2f}m (p25={metrics['p25ErrM']:.2f}, p75={metrics['p75ErrM']:.2f}) "
            f"vs base={med_base:.1f}m (-{reduction:.1f}%) zone={zone_match:.1f}%"
        )

    return models, validation


def predict_thrown(
    model: ThrowModel,
    occ: Occupancy,
    px: float,
    py: float,
    dx: float,
    dy: float,
    dz: float,
    velx: float,
    vely: float,
    velz: float,
) -> tuple[float, float, float, bool]:
    """Predict (lx, ly, range_cm, ok) for a thrown utility cast."""
    h = math.hypot(dx, dy)
    if h < 1e-6:
        return float(px), float(py), 0.0, False
    ux, uy = dx / h, dy / h
    wd_m = wall_distance(occ, px, py, dx, dy, max_cm=4000.0) / 100.0
    v_fwd = (velx * ux + vely * uy) / 100.0
    vz = velz / 100.0
    x_mat = build_features(np.array([dz]), np.array([v_fwd]), np.array([vz]), np.array([wd_m]))
    pred_r_m = float(np.clip((x_mat @ model.weights)[0], model.min_range_m, model.max_range_m))
    pred_r_cm = pred_r_m * 100.0
    lx = float(px + ux * pred_r_cm)
    ly = float(py + uy * pred_r_cm)
    # Clamp gently into the drawn map bounds so stray casts don't leave the canvas.
    x_hi = occ.x0 + (occ.w - 1) * 50.0
    y_hi = occ.y0 + (occ.h - 1) * 50.0
    lx = max(occ.x0, min(x_hi, lx))
    ly = max(occ.y0, min(y_hi, ly))
    return lx, ly, pred_r_cm, True


def validate_trapwire(con, geo: dict) -> dict | None:
    """Validate ray-marched trapwire segments against ground-truth damage_r victim positions."""
    rows = con.execute("""
        SELECT d.game_id, d.round_no, d.map, d.t AS dmg_t, d.vx, d.vy,
               l.px, l.py, l.lx, l.ly, l.x2, l.y2
        FROM damage_r d
        JOIN landings l
          ON l.game_id = d.game_id AND l.round_no = d.round_no
         AND l.player_id = d.attacker_id AND l.ability = 'trapwire'
        WHERE d.source = 'trapwire' AND d.t >= l.t
    """).fetchall()
    if not rows:
        return None

    # Deduplicate to shortest point-to-segment distance per unique damage event.
    by_evt: dict[tuple, tuple[float, float, str, float, float, float, float]] = {}
    games = set()
    for gid, rn, m, dt, vx, vy, px, py, lx, ly, x2, y2 in rows:
        games.add(gid)
        sd = point_to_segment_dist(vx, vy, lx, ly, x2, y2) / 100.0
        cd = math.hypot(vx - px, vy - py) / 100.0
        key = (gid, rn, round(dt, 2), round(vx, 1), round(vy, 1))
        if key not in by_evt or sd < by_evt[key][0]:
            by_evt[key] = (sd, cd, m, lx, ly, vx, vy)

    sds = np.array([v[0] for v in by_evt.values()], dtype=float)
    cds = np.array([v[1] for v in by_evt.values()], dtype=float)
    zone_hits = 0
    zone_total = 0
    for _, _, m, lx, ly, vx, vy in by_evt.values():
        if m in geo:
            occ, zones = geo[m]
            zp = int(zones.zone_of(occ, [lx], [ly])[0])
            zv = int(zones.zone_of(occ, [vx], [vy])[0])
            zone_total += 1
            if zp == zv:
                zone_hits += 1

    med_err = float(np.median(sds))
    med_base = float(np.median(cds))
    reduction = (1.0 - med_err / max(med_base, 1e-6)) * 100.0
    zone_match = (zone_hits / zone_total * 100.0) if zone_total else 0.0
    spec = ALL_UTILITY["trapwire"]
    res = {
        "id": "trapwire",
        "label": spec["label"],
        "agent": spec["agent"],
        "category": spec["category"],
        "model": "wall_ray_8m",
        "n": len(sds),
        "games": len(games),
        "medianErrM": round(med_err, 2),
        "p25ErrM": round(float(np.percentile(sds, 25)), 2),
        "p75ErrM": round(float(np.percentile(sds, 75)), 2),
        "baselineErrM": round(med_base, 2),
        "reductionPct": round(reduction, 1),
        "zoneMatchPct": round(zone_match, 1),
        "bins": error_bins(sds),
    }
    print(
        f"  [wire  GT] trapwire     : n={res['n']:4d} ({res['games']:3d} games) "
        f"med={med_err:.2f}m (p25={res['p25ErrM']:.2f}, p75={res['p75ErrM']:.2f}) "
        f"vs base={med_base:.1f}m (-{reduction:.1f}%) zone={zone_match:.1f}%"
    )
    return res
