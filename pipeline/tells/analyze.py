"""Everything a coach sees: maps, placeable & thrown landings, Operator profiles,
tells, chronological backtests, predictability vs win rate, anti-strat cards,
2D round replays, and insight cards.

Usage: python -m tells.analyze            (after tells.ingest and tells.prepare)

Writes JSON aggregates for the web app to WEB_DATA_DIR (git-ignored; served only behind the judge login).
"""
from __future__ import annotations

import base64
import math
import shutil
import time
from collections import Counter, defaultdict

import duckdb
import numpy as np
import orjson
import pyarrow as pa

from .config import (
    ALL_UTILITY,
    C9_TEAM_IDS,
    CALLOUTS_DIR,
    CLEARING_ABILITIES,
    DB_PATH,
    EYE_HEIGHT_CM,
    PLACEABLES,
    WEB_DATA_DIR,
)
from .geometry import CELL_CM, build_occupancy, build_zones, estimate_landing, load_callout_override
from .landings import fit_and_validate_throw_models, predict_thrown, validate_trapwire

THREE_SITE_MAPS = {"haven", "lotus"}
MIN_GAMES_PER_MAP = 25          # maps with fewer games are skipped (not enough footsteps to draw them)
UTILITY_IDS = list(ALL_UTILITY)
PLACEABLE_IDS = list(PLACEABLES)


# ------------------------------------------------------------------ helpers

def wilson_lb(k: int, n: int, z: float = 1.64) -> float:
    if n == 0:
        return 0.0
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    m = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return max(0.0, (c - m) / d)


def entropy_mm(counts: list[int]) -> float:
    """Shannon entropy (nats) with the Miller-Madow small-sample correction."""
    n = sum(counts)
    if n == 0:
        return 0.0
    h = -sum((c / n) * math.log(c / n) for c in counts if c)
    m = sum(1 for c in counts if c)
    return h + (m - 1) / (2 * n)


def b64(a: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def r1(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else round(float(v), 1)


def ri(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else int(round(float(v)))


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(orjson.dumps(obj, option=orjson.OPT_SERIALIZE_NUMPY))


def agent_name(a: str | None) -> str:
    if not a:
        return "?"
    return "KAY/O" if a.lower() == "kay/o" else a.title()


def side_word(side: str) -> str:
    return "attack" if side == "attacker" else "defence"


# ------------------------------------------------------------------ maps

def build_maps(con):
    maps = [m for (m, n) in con.execute(
        "SELECT map, count(*) FROM g GROUP BY 1 ORDER BY 2 DESC").fetchall() if n >= MIN_GAMES_PER_MAP]
    geo = {}
    for m in maps:
        pts = con.execute("""
            SELECT x, y FROM samples WHERE map = $m
            UNION ALL SELECT px, py FROM casts_r WHERE map = $m
            UNION ALL SELECT rp.x, rp.y FROM round_players rp JOIN g USING (game_id) WHERE g.map = $m AND rp.x IS NOT NULL
        """, {"m": m}).fetchnumpy()
        xs, ys = pts["x"].astype(float), pts["y"].astype(float)
        occ = build_occupancy(m, xs, ys)
        plants = con.execute("SELECT plant_x, plant_y FROM r WHERE map=$m AND plant_x IS NOT NULL", {"m": m}).fetchnumpy()
        plants = np.stack([plants["plant_x"], plants["plant_y"]], 1).astype(float)
        # Spawns: where each side stands when the round (buy phase) starts.
        sp = con.execute("""
            WITH b AS (SELECT side, x, y, floor(x / 400) AS bx, floor(y / 400) AS b_y FROM start_pos sp JOIN g USING (game_id)
                       WHERE g.map=$m AND side IN ('attacker', 'defender')),
                 top AS (SELECT side, bx, b_y FROM b GROUP BY side, bx, b_y QUALIFY row_number() OVER (PARTITION BY side ORDER BY count(*) DESC) = 1)
            SELECT b.side, median(b.x), median(b.y) FROM b JOIN top USING (side)
            WHERE abs(b.bx - top.bx) <= 1 AND abs(b.b_y - top.b_y) <= 1 GROUP BY 1""", {"m": m}).fetchall()
        spawn = {s: np.array([x, y]) for s, x, y in sp}
        override = load_callout_override(m, CALLOUTS_DIR)
        zones = build_zones(occ, plants, 3 if m in THREE_SITE_MAPS else 2,
                            spawn["attacker"], spawn["defender"], callout_override=override)
        geo[m] = (occ, zones)
        tag = " [callouts]" if override else ""
        print(f"  map {m}: {occ.w}x{occ.h} cells, {int(occ.mask.sum())} walkable, {len(xs)} samples, "
              f"sites {zones.site_names}{tag}")
    return geo


def map_json(m, occ, zones, games):
    dens = np.log1p(occ.density)
    dens = (255 * dens / max(dens.max(), 1e-9)).astype(np.uint8)
    dens[~occ.mask] = 0
    return {
        "map": m, "games": games, "cell": CELL_CM, "x0": occ.x0, "y0": occ.y0, "w": occ.w, "h": occ.h,
        "density": b64(dens), "mask": b64(occ.mask.astype(np.uint8)),
        "zoneGrid": b64(zones.grid.astype(np.int16)),
        "zones": [{"id": i, "name": n, "x": r1(c[0]), "y": r1(c[1])} for i, (n, c) in enumerate(zip(zones.names, zones.centres))],
        "sites": [{"name": n, "x": r1(c[0]), "y": r1(c[1])} for n, c in zip(zones.site_names, zones.sites)],
        "spawns": {"attacker": [r1(v) for v in zones.atk_spawn], "defender": [r1(v) for v in zones.def_spawn]},
    }


# ------------------------------------------------------------------ landings

def build_landings(con, geo, throw_models: dict):
    rows = defaultdict(list)
    stats = {}
    id_sql = ",".join("'" + a + "'" for a in UTILITY_IDS)
    for m, (occ, zones) in geo.items():
        c = con.execute(f"""
            SELECT c.game_id, c.round_no, c.player_id, c.team_id, c.side, c.agent, c.ability, c.t,
                   c.px, c.py, c.pz, c.dx, c.dy, c.dz, c.velx, c.vely, c.velz, c.low_rate,
                   COALESCE(g.patch, 'unknown') AS patch
            FROM casts_r c JOIN g ON g.game_id = c.game_id
            WHERE c.map=$m AND c.ability IN ({id_sql})
        """, {"m": m}).fetchnumpy()
        n = len(c["px"])
        lx = np.zeros(n); ly = np.zeros(n); x2 = np.full(n, np.nan); y2 = np.full(n, np.nan)
        ok = np.zeros(n, bool); rng = np.zeros(n)
        cats = []
        for i in range(n):
            ab = c["ability"][i]
            spec = ALL_UTILITY[ab]
            cats.append(spec["category"])
            if spec["kind"] == "thrown" and ab in throw_models:
                tx, ty, trng, tok = predict_thrown(
                    throw_models[ab], occ,
                    float(c["px"][i]), float(c["py"][i]),
                    float(c["dx"][i]), float(c["dy"][i]), float(c["dz"][i]),
                    float(c["velx"][i]), float(c["vely"][i]), float(c["velz"][i]),
                )
                lx[i], ly[i], ok[i], rng[i] = tx, ty, tok, trng
            else:
                res = estimate_landing(
                    occ, "wall" if spec["kind"] == "wall" else "floor",
                    c["px"][i], c["py"][i], c["pz"][i],
                    c["dx"][i], c["dy"][i], c["dz"][i],
                    spec["max_range"], EYE_HEIGHT_CM,
                )
                lx[i], ly[i], ok[i], rng[i] = res["x"], res["y"], res["ok"], res["range"]
                if "x2" in res:
                    x2[i], y2[i] = res["x2"], res["y2"]
        zone = zones.zone_of(occ, lx, ly) if n else np.zeros(0, int)
        for k in ("game_id", "round_no", "player_id", "team_id", "side", "agent", "ability", "t", "px", "py", "low_rate", "patch"):
            rows[k].extend(c[k].tolist())
        rows["category"].extend(cats)
        rows["map"].extend([m] * n)
        for k, v in (("lx", lx), ("ly", ly), ("x2", x2), ("y2", y2), ("ok", ok), ("range", rng), ("zone", zone)):
            rows[k].extend(v.tolist())
        for ab in UTILITY_IDS:
            sel = c["ability"] == ab
            if not sel.any():
                continue
            cx, cy = occ.to_cell(lx[sel], ly[sel])
            cx = np.clip(cx, 0, occ.w - 1); cy = np.clip(cy, 0, occ.h - 1)
            d_wall = occ.dist_to_wall[cy, cx] * CELL_CM
            st = stats.setdefault(ab, {"n": 0, "ok": 0, "near_wall": 0, "walkable": 0, "range": [], "wired": 0})
            st["n"] += int(sel.sum()); st["ok"] += int(ok[sel].sum())
            st["near_wall"] += int((d_wall <= 150).sum())
            st["walkable"] += int(occ.walkable(lx[sel], ly[sel]).sum())
            st["wired"] += int((~np.isnan(x2[sel])).sum())
            st["range"].extend(rng[sel].tolist())
    con.register("land_tmp", pa.table(rows))
    con.execute("CREATE OR REPLACE TABLE landings AS SELECT * FROM land_tmp")
    con.unregister("land_tmp")
    out = {}
    for ab, st in stats.items():
        spec = ALL_UTILITY[ab]
        out[ab] = {
            "label": spec["label"], "agent": spec["agent"], "kind": spec["kind"], "category": spec["category"],
            "n": st["n"], "hitWall": st["ok"] / st["n"], "nearWall": st["near_wall"] / st["n"],
            "walkable": st["walkable"] / st["n"], "wired": st["wired"] / st["n"],
            "medianRangeM": float(np.median(st["range"])) / 100.0,
        }
        print(f"  {ab:13s} ({spec['kind']:6s}): n={st['n']:5d} ok={out[ab]['hitWall']:.2f} "
              f"near_wall={out[ab]['nearWall']:.2f} walkable={out[ab]['walkable']:.2f} "
              f"med_range={out[ab]['medianRangeM']:.1f} m")
    return out


def zone_samples(con, geo):
    """Attach a zone and a 'forwardness' score (0 = own spawn, 1 = enemy spawn) to every position sample."""
    parts = []
    for m, (occ, zones) in geo.items():
        s = con.execute("""
            SELECT s.game_id, s.round_no, s.player_id, s.t, s.x, s.y, rp.team_id, rp.side, rp.has_op, rp.agent
            FROM samples s JOIN round_players rp USING (game_id, round_no, player_id)
            WHERE s.map=$m AND s.t < 100""", {"m": m}).fetchnumpy()
        x, y = s["x"].astype(float), s["y"].astype(float)
        zone = zones.zone_of(occ, x, y)
        A, D = zones.atk_spawn, zones.def_spawn
        da = np.hypot(x - A[0], y - A[1]); dd = np.hypot(x - D[0], y - D[1])
        frac_from_atk = da / (da + dd + 1e-9)
        fwd = np.where(s["side"] == "attacker", frac_from_atk, 1 - frac_from_atk)
        tbl = {k: s[k] for k in s}
        tbl.update(zone=zone, fwd=fwd, map=np.array([m] * len(x)))
        parts.append(pa.table(tbl))
    con.register("zs_tmp", pa.concat_tables(parts))
    con.execute("CREATE OR REPLACE TABLE samples_z AS SELECT * FROM zs_tmp")
    con.unregister("zs_tmp")
    con.execute("""
        CREATE OR REPLACE TABLE fwd_p75 AS
        SELECT map, side, CASE WHEN t < 20 THEN 0 WHEN t < 40 THEN 1 ELSE 2 END AS win,
               quantile_cont(fwd, 0.75) AS p75
        FROM samples_z GROUP BY ALL""")


# ------------------------------------------------------------------ per-team analysis

def team_index(con):
    return con.execute("""
        WITH tg AS (
          SELECT team1_id AS team_id, team1_name AS name, game_id, series_id, map, is_gc, low_rate, scheduled_start FROM g
          UNION ALL SELECT team2_id, team2_name, game_id, series_id, map, is_gc, low_rate, scheduled_start FROM g)
        SELECT team_id, arg_max(name, scheduled_start) AS name, count(DISTINCT series_id) AS series,
               count(*) AS games, bool_or(is_gc) AS gc, avg(low_rate::int) AS low_rate_share,
               list(DISTINCT map) AS maps
        FROM tg GROUP BY team_id ORDER BY games DESC""").fetchall()


def evidence(con, team_id, m, side=None):
    q = """SELECT count(*) AS rounds,
                  sum((r.winner_team_id = $t)::int) AS wins,
                  count(DISTINCT r.game_id) AS games,
                  count(DISTINCT r.sid) AS matches
           FROM r WHERE r.map=$m AND """
    if side == "attacker":
        q += "r.atk_team_id=$t"
    elif side == "defender":
        q += "r.def_team_id=$t"
    else:
        q += "(r.atk_team_id=$t OR r.def_team_id=$t)"
    rounds, wins, games, matches = con.execute(q, {"m": m, "t": team_id}).fetchone()
    return {"rounds": int(rounds or 0), "wins": int(wins or 0), "games": int(games or 0), "matches": int(matches or 0)}


def placements_for(con, team_id, m, players_idx):
    # Precompute readable 5-agent team composition per (game_id, round_no)
    comp_rows = con.execute("""
        SELECT game_id, round_no, string_agg(agent, '+' ORDER BY lower(agent))
        FROM round_players WHERE team_id=$t
        GROUP BY 1, 2""", {"t": team_id}).fetchall()
    round_comp: dict[tuple[str, int], str] = {}
    for gid, rn, raw in comp_rows:
        if raw:
            round_comp[(gid, rn)] = " · ".join(agent_name(a) for a in raw.split("+"))

    rows = con.execute("""
        SELECT l.ability, l.side, l.t, l.player_id, l.lx, l.ly, l.x2, l.y2, l.zone, l.px, l.py,
               l.game_id, l.round_no, r.winner_team_id = l.team_id AS won, l.patch
        FROM landings l JOIN r USING (game_id, round_no)
        WHERE l.team_id=$t AND l.map=$m ORDER BY l.game_id, l.round_no, l.t""", {"t": team_id, "m": m}).fetchall()
    games: dict[str, int] = {}
    patches: list[str] = []
    patch_idx: dict[str, int] = {}
    comps: list[str] = []
    comp_idx: dict[str, int] = {}
    out = []
    for ab, side, t, pid, lx, ly, x2, y2, zone, px, py, gid, rn, won, patch in rows:
        gi = games.setdefault(gid, len(games))
        p_str = patch or "unknown"
        if p_str not in patch_idx:
            patch_idx[p_str] = len(patches)
            patches.append(p_str)
        c_str = round_comp.get((gid, rn), "Unknown")
        if c_str not in comp_idx:
            comp_idx[c_str] = len(comps)
            comps.append(c_str)
        out.append([
            UTILITY_IDS.index(ab),
            0 if side == "attacker" else 1,
            r1(t),
            players_idx.get(pid, -1),
            ri(lx), ri(ly),
            ri(x2), ri(y2),
            int(zone),
            ri(px), ri(py),
            gi * 100 + rn,
            1 if won else 0,
            patch_idx[p_str],
            comp_idx[c_str],
        ])
    return out, patches, comps


def placeable_cards(con, team_id, m, zones, players):
    """Card type 1: 'Team places <ability> at <zone> in 60% of defence rounds (18/30)'."""
    cards = []
    for side in ("defender", "attacker"):
        for ab, spec in PLACEABLES.items():
            n_rounds = con.execute("""
                SELECT count(DISTINCT (rp.game_id, rp.round_no)) FROM round_players rp JOIN r USING (game_id, round_no)
                WHERE r.map=$m AND rp.team_id=$t AND rp.side=$s AND lower(rp.agent)=$a""",
                                   {"m": m, "t": team_id, "s": side, "a": spec["agent"].lower()}).fetchone()[0]
            if n_rounds < 8:
                continue
            zc = con.execute("""
                SELECT zone, count(DISTINCT (game_id, round_no)) AS k, avg(lx), avg(ly),
                       count(DISTINCT game_id) AS games
                FROM landings WHERE map=$m AND team_id=$t AND side=$s AND ability=$ab AND t < 40
                  AND NOT (side = 'attacker' AND t < 0)
                GROUP BY zone ORDER BY k DESC LIMIT 2""", {"m": m, "t": team_id, "s": side, "ab": ab}).fetchall()
            for zone, k, ax, ay, games in zc[:1]:
                share = k / n_rounds
                if k < 4 or share < 0.25:
                    continue
                cards.append({
                    "type": "placeable", "side": side, "ability": ab, "zone": int(zone),
                    "text": f"{{team}} puts the {spec['label'].lower()} ({spec['agent']}) at "
                            f"{zones.names[zone]} in {share:.0%} of {side_word(side)} rounds on {{map}}",
                    "k": k, "n": n_rounds, "games": games, "point": [r1(ax), r1(ay)],
                    "strength": wilson_lb(k, n_rounds),
                })
    return cards


def antistrat_cards(con, team_id, m, zones, p_cards):
    """For heavily trapped defence zones (k/n >= 35%, n >= 8), measure attacker win rate
    attacking the nearest site vs avoiding it, plus top clearing/info abilities in won rounds."""
    cards = []
    seen_zones = set()
    traps = [c for c in p_cards if c["side"] == "defender" and c["n"] >= 8 and c["k"] / c["n"] >= 0.35]
    traps.sort(key=lambda c: -c["strength"])
    clear_sql = ",".join("'" + a + "'" for a in CLEARING_ABILITIES)

    for tr in traps[:2]:
        z = tr["zone"]
        if z in seen_zones:
            continue
        seen_zones.add(z)
        z_pt = zones.centres[z]
        nearest_site = int(zones.site_of(z_pt[0], z_pt[1])[0])
        site_name = zones.site_names[nearest_site]

        # Opposing attack rounds against this defence on this map.
        opp_rounds = con.execute("""
            SELECT game_id, round_no, atk_team_id, winner_team_id, plant_x, plant_y
            FROM r WHERE map=$m AND def_team_id=$t""", {"m": m, "t": team_id}).fetchall()
        if len(opp_rounds) < 10:
            continue

        at_site_w = at_site_n = away_w = away_n = 0
        won_keys = []
        for gid, rn, atk_id, win_id, px, py in opp_rounds:
            atk_won = win_id == atk_id
            if px is None:
                continue
            ps = int(zones.site_of(px, py)[0])
            if ps == nearest_site:
                at_site_n += 1
                if atk_won:
                    at_site_w += 1
                    won_keys.append((gid, rn, atk_id))
            else:
                away_n += 1
                if atk_won:
                    away_w += 1

        if at_site_n < 3 or away_n < 3:
            continue

        # Top clearing/info utility attackers used from/near the zone or overall during won rounds hitting that site.
        top_clear = None
        if won_keys:
            won_gids = list({g for g, _, _ in won_keys})
            won_set = set(won_keys)
            cast_rows = con.execute(f"""
                SELECT game_id, round_no, team_id, ability, px, py
                FROM casts_r
                WHERE map=$m AND side='attacker' AND ability IN ({clear_sql})
                  AND t BETWEEN -3 AND 45
                  AND game_id IN ({','.join("'" + g + "'" for g in won_gids)})""", {"m": m}).fetchall()
            ab_rounds: dict[str, set] = defaultdict(set)
            for gid, rn, tid, ab, cx, cy in cast_rows:
                if (gid, rn, tid) not in won_set:
                    continue
                if math.hypot(cx - z_pt[0], cy - z_pt[1]) <= 2600.0:
                    ab_rounds[ab].add((gid, rn))
            if ab_rounds:
                best_ab, rs = max(ab_rounds.items(), key=lambda kv: len(kv[1]))
                if len(rs) >= 2:
                    top_clear = (best_ab.replace("-", " "), len(rs), len(won_set))

        at_rate = at_site_w / at_site_n
        away_rate = away_w / away_n
        if away_rate >= at_rate:
            advice = f"Avoiding {site_name} Site won {away_rate:.0%} ({away_w}/{away_n}) vs {at_rate:.0%} hitting it ({at_site_w}/{at_site_n})."
        else:
            advice = f"Teams still won {at_rate:.0%} hitting {site_name} Site ({at_site_w}/{at_site_n}) vs {away_rate:.0%} elsewhere ({away_w}/{away_n})."
        if top_clear:
            advice += f" Top clear in won hits: {top_clear[0]} ({top_clear[1]}/{top_clear[2]})."

        cards.append({
            "type": "antistrat",
            "side": "defender",
            "zone": int(z),
            "site": nearest_site,
            "ability": tr.get("ability"),
            "text": f"Anti-strat vs {zones.names[z]} ({tr['k']}/{tr['n']} trap rate): {advice}",
            "k": away_w if away_rate >= at_rate else at_site_w,
            "n": away_n if away_rate >= at_rate else at_site_n,
            "strength": wilson_lb(away_w if away_rate >= at_rate else at_site_w,
                                  away_n if away_rate >= at_rate else at_site_n) * 0.92,
        })
    return cards


def backtest_team_map(con, team_id, m, zones, cards):
    """Chronological early-half → late-half backtest for placeable hotspots and attack tells."""
    games = [g for (g,) in con.execute("""
        SELECT DISTINCT g.game_id FROM g JOIN r USING (game_id)
        WHERE g.map=$m AND (r.atk_team_id=$t OR r.def_team_id=$t)
        ORDER BY g.scheduled_start, g.started_ts, g.game_id""", {"m": m, "t": team_id}).fetchall()]
    if len(games) < 4:
        return []
    mid = len(games) // 2
    early_set = set(games[:mid])
    late_set = set(games[mid:])
    events = []

    # 1. Placeable hotspots learned on early half, tested on late half.
    early_in = ",".join("'" + g + "'" for g in early_set)
    late_in = ",".join("'" + g + "'" for g in late_set)
    for side in ("defender", "attacker"):
        for ab, spec in PLACEABLES.items():
            n_early = con.execute(f"""
                SELECT count(DISTINCT (rp.game_id, rp.round_no)) FROM round_players rp JOIN r USING (game_id, round_no)
                WHERE r.map=$m AND rp.team_id=$t AND rp.side=$s AND lower(rp.agent)=$a AND rp.game_id IN ({early_in})""",
                                  {"m": m, "t": team_id, "s": side, "a": spec["agent"].lower()}).fetchone()[0]
            if n_early < 6:
                continue
            top = con.execute(f"""
                SELECT zone, count(DISTINCT (game_id, round_no)) AS k
                FROM landings WHERE map=$m AND team_id=$t AND side=$s AND ability=$ab
                  AND t < 40 AND NOT (side='attacker' AND t < 0) AND game_id IN ({early_in})
                GROUP BY zone ORDER BY k DESC LIMIT 1""", {"m": m, "t": team_id, "s": side, "ab": ab}).fetchone()
            if not top:
                continue
            zone, k_early = int(top[0]), int(top[1])
            if k_early < 3 or k_early / n_early < 0.25:
                continue
            n_late = con.execute(f"""
                SELECT count(DISTINCT (rp.game_id, rp.round_no)) FROM round_players rp JOIN r USING (game_id, round_no)
                WHERE r.map=$m AND rp.team_id=$t AND rp.side=$s AND lower(rp.agent)=$a AND rp.game_id IN ({late_in})""",
                                 {"m": m, "t": team_id, "s": side, "a": spec["agent"].lower()}).fetchone()[0]
            if n_late < 3:
                continue
            k_late = con.execute(f"""
                SELECT count(DISTINCT (game_id, round_no))
                FROM landings WHERE map=$m AND team_id=$t AND side=$s AND ability=$ab AND zone=$z
                  AND t < 40 AND NOT (side='attacker' AND t < 0) AND game_id IN ({late_in})""",
                                 {"m": m, "t": team_id, "s": side, "ab": ab, "z": zone}).fetchone()[0]
            bt = {"k": int(k_late), "n": int(n_late), "rate": round(k_late / n_late, 3), "kind": "placeable"}
            events.append(bt)
            for c in cards:
                if c["type"] == "placeable" and c["side"] == side and c.get("ability") == ab and c.get("zone") == zone:
                    c["backtest"] = {"k": bt["k"], "n": bt["n"], "rate": bt["rate"]}

    # 2. Attack tells learned on early half, tested on late half.
    occ = _OCC[m]
    rounds_all = con.execute("""
        SELECT game_id, round_no, plant_x, plant_y FROM r WHERE map=$m AND atk_team_id=$t""",
                             {"m": m, "t": team_id}).fetchall()
    early_out = {(g, rn): (int(zones.site_of(x, y)[0]) if x is not None else -1)
                 for g, rn, x, y in rounds_all if g in early_set}
    late_out = {(g, rn): (int(zones.site_of(x, y)[0]) if x is not None else -1)
                for g, rn, x, y in rounds_all if g in late_set}
    if len(early_out) >= 8 and len(late_out) >= 6:
        base_early = Counter(early_out.values())
        cues = con.execute("""
            SELECT game_id, round_no, agent, ability, px, py
            FROM casts_r WHERE map=$m AND team_id=$t AND side='attacker' AND t BETWEEN -3 AND 15""",
                           {"m": m, "t": team_id}).fetchnumpy()
        if len(cues["px"]) > 0:
            zc = zones.zone_of(occ, cues["px"].astype(float), cues["py"].astype(float))
            cue_early = defaultdict(set)
            cue_late = defaultdict(set)
            for g, rn, ag, ab, z in zip(cues["game_id"], cues["round_no"], cues["agent"], cues["ability"], zc):
                key = (ag, ab, int(z))
                if (g, rn) in early_out:
                    cue_early[key].add((g, rn))
                elif (g, rn) in late_out:
                    cue_late[key].add((g, rn))
            for key, rs_e in cue_early.items():
                if len(rs_e) < 4:
                    continue
                oc_e = Counter(early_out[k] for k in rs_e)
                site, k_e = max(((s, cnt) for s, cnt in oc_e.items() if s >= 0), key=lambda sc: sc[1], default=(-1, 0))
                if site < 0:
                    continue
                share_e = k_e / len(rs_e)
                base_s = base_early[site] / len(early_out)
                if k_e < 3 or share_e < 0.6 or share_e < base_s * 1.25:
                    continue
                rs_l = cue_late.get(key, set())
                if len(rs_l) < 2:
                    continue
                k_l = sum(1 for rk in rs_l if late_out[rk] == site)
                bt = {"k": int(k_l), "n": int(len(rs_l)), "rate": round(k_l / len(rs_l), 3), "kind": "tell"}
                events.append(bt)
                ag, ab, z = key
                for c in cards:
                    if c["type"] == "tell" and c.get("zone") == z and c.get("site") == site:
                        c["backtest"] = {"k": bt["k"], "n": bt["n"], "rate": bt["rate"]}
    return events


def op_profile(con, team_id, m, zones, players_idx, players):
    out = {"sides": {}}
    cards = []
    for side in ("defender", "attacker"):
        buys = con.execute("""
            SELECT tr.buy, count(*) AS rounds, sum(tr.has_op::int) AS op
            FROM team_round tr JOIN r USING (game_id, round_no)
            WHERE r.map=$m AND tr.team_id=$t AND tr.side=$s GROUP BY 1""", {"m": m, "t": team_id, "s": side}).fetchall()
        by_buy = {b: {"rounds": n, "op": int(k or 0)} for b, n, k in buys}
        holders = con.execute("""
            SELECT rp.player_id, count(*) FROM round_players rp JOIN r USING (game_id, round_no)
            WHERE r.map=$m AND rp.team_id=$t AND rp.side=$s AND rp.has_op GROUP BY 1 ORDER BY 2 DESC""",
                              {"m": m, "t": team_id, "s": side}).fetchall()
        op_rounds = sum(c for _, c in holders)
        windows = []
        for wi, (lo, hi) in enumerate(((0, 20), (20, 40))):
            per_round = con.execute("""
                SELECT s.game_id, s.round_no, arg_min(s.zone, s.t) AS zone, arg_min(s.x, s.t) AS x, arg_min(s.y, s.t) AS y,
                       arg_min(s.fwd, s.t) AS fwd, any_value(p.p75) AS p75
                FROM samples_z s JOIN r USING (game_id, round_no)
                LEFT JOIN fwd_p75 p ON p.map = s.map AND p.side = s.side AND p.win = $wi
                WHERE s.map=$m AND s.team_id=$t AND s.side=$s AND s.has_op AND s.t >= $lo AND s.t < $hi
                GROUP BY 1, 2""", {"m": m, "t": team_id, "s": side, "lo": lo, "hi": hi, "wi": wi}).fetchall()
            n = len(per_round)
            zc = Counter(z for _, _, z, *_ in per_round)
            aggressive = sum(1 for *_, fwd, p75 in per_round if p75 is not None and fwd > p75)
            windows.append({
                "window": f"{lo}-{hi}s", "rounds": n, "aggressive": aggressive,
                "zones": [{"zone": int(z), "k": k} for z, k in zc.most_common(6)],
                "points": [[ri(x), ri(y), 1 if (p75 is not None and fwd > p75) else 0] for _, _, _, x, y, fwd, p75 in per_round],
            })
        duels = con.execute("""
            SELECT count(*) AS n, sum((fk.killer_team = $t)::int) AS won
            FROM first_kill fk JOIN round_players rp
              ON rp.game_id = fk.game_id AND rp.round_no = fk.round_no AND rp.has_op AND rp.team_id = $t AND rp.side = $s
                 AND (rp.player_id = fk.killer_id OR rp.player_id = fk.victim_id)
            WHERE fk.map=$m""", {"m": m, "t": team_id, "s": side}).fetchone()
        op_kills = con.execute("""
            SELECT kx, ky, t FROM kills_r k JOIN round_players rp ON rp.game_id=k.game_id AND rp.round_no=k.round_no
               AND rp.player_id=k.killer_id
            WHERE k.map=$m AND rp.team_id=$t AND rp.side=$s AND k.weapon='operator' AND k.t >= 0""",
                               {"m": m, "t": team_id, "s": side}).fetchall()
        out["sides"][side] = {
            "byBuy": by_buy, "opRounds": op_rounds,
            "holders": [{"player": players_idx.get(p, -1), "rounds": c} for p, c in holders[:4]],
            "windows": windows, "firstDuels": {"n": duels[0] or 0, "won": int(duels[1] or 0)},
            "kills": [[ri(x), ri(y), r1(t)] for x, y, t in op_kills],
        }
        full = by_buy.get("full", {"rounds": 0, "op": 0})
        if full["rounds"] >= 8 and full["op"] >= 3 and full["op"] / full["rounds"] >= 0.2 and holders:
            top_p, top_c = holders[0]
            cards.append({
                "type": "op_ownership", "side": side,
                "text": f"{{team}} buys an Operator in {full['op'] / full['rounds']:.0%} of full-buy {side_word(side)} "
                        f"rounds on {{map}}; {{player:{players_idx.get(top_p, -1)}}} holds it {top_c / max(op_rounds, 1):.0%} of the time",
                "k": full["op"], "n": full["rounds"], "strength": wilson_lb(full["op"], full["rounds"]),
            })
        w0, w1 = windows
        if w0["rounds"] >= 6 and w0["zones"]:
            z = w0["zones"][0]["zone"]
            k0 = w0["zones"][0]["k"]
            k1 = next((zz["k"] for zz in w1["zones"] if zz["zone"] == z), 0)
            share0, share1 = k0 / w0["rounds"], (k1 / w1["rounds"] if w1["rounds"] else 0)
            if share0 >= 0.35 and k0 >= 4:
                style = "aggressive" if w0["aggressive"] / w0["rounds"] >= 0.5 else "passive"
                cards.append({
                    "type": "op_setup", "side": side, "zone": int(z),
                    "text": f"{{team}}'s Operator holds {zones.names[z]} ({style}) in {share0:.0%} of {side_word(side)} rounds "
                            f"at 0-20 s, and {share1:.0%} at 20-40 s (n={w0['rounds']} / {w1['rounds']})",
                    "k": k0, "n": w0["rounds"], "strength": wilson_lb(k0, w0["rounds"]),
                })
        if duels[0] and duels[0] >= 6:
            cards.append({
                "type": "op_duel", "side": side,
                "text": f"{{team}}'s Operator is in the opening duel of {duels[0]} {side_word(side)} rounds on {{map}} "
                        f"and wins {int(duels[1]) / duels[0]:.0%} of them",
                "k": int(duels[1]), "n": duels[0], "strength": wilson_lb(int(duels[1]), duels[0]) * 0.8,
            })
    return out, cards


def build_round_replay(con, team_id, gid, rn, cue_agent, cue_ability, site_name):
    """Export a compact event-based 2D replay clip (-3s..65s, <=45 events) for a tell example round."""
    events = []
    # Positions from samples
    s_rows = con.execute("""
        SELECT s.t, rp.side, rp.agent, s.x, s.y, rp.team_id = $t AS is_team
        FROM samples s JOIN round_players rp USING (game_id, round_no, player_id)
        WHERE s.game_id=$g AND s.round_no=$rn AND s.t BETWEEN -3 AND 65
        ORDER BY s.t LIMIT 120""", {"g": gid, "rn": rn, "t": team_id}).fetchall()
    # Ability casts (prioritize the tell cue itself)
    c_rows = con.execute("""
        SELECT t, side, agent, ability, px, py, team_id = $t AS is_team
        FROM casts_r WHERE game_id=$g AND round_no=$rn AND t BETWEEN -3 AND 65
        ORDER BY t""", {"g": gid, "rn": rn, "t": team_id}).fetchall()
    k_rows = con.execute("""
        SELECT t, killer_side, weapon, kx, ky, vx, vy, killer_team = $t AS is_team
        FROM kills_r WHERE game_id=$g AND round_no=$rn AND t BETWEEN 0 AND 65
        ORDER BY t""", {"g": gid, "rn": rn, "t": team_id}).fetchall()
    p_row = con.execute("""
        SELECT (plant_ts - freeze_end_ts)/1000.0, plant_x, plant_y, winner_team_id = atk_team_id
        FROM r WHERE game_id=$g AND round_no=$rn""", {"g": gid, "rn": rn}).fetchone()

    for t, side, ag, ab, x, y, is_team in c_rows:
        is_cue = (ag == cue_agent and ab == cue_ability and t <= 15 and is_team)
        if is_cue or t <= 45:
            events.append({
                "t": r1(t),
                "side": 0 if side == "attacker" else 1,
                "agent": ag or "?",
                "x": ri(x),
                "y": ri(y),
                "kind": "cue" if is_cue else "cast",
                "label": ab.replace("-", " "),
            })
    for t, side, weapon, kx, ky, vx, vy, is_team in k_rows:
        events.append({
            "t": r1(t),
            "side": 0 if side == "attacker" else 1,
            "agent": "",
            "x": ri(vx),
            "y": ri(vy),
            "kind": "kill",
            "label": (weapon or "kill").replace("-", " "),
        })
    won_atk = False
    if p_row and p_row[1] is not None:
        won_atk = bool(p_row[3])
        if p_row[0] is not None and -3 <= p_row[0] <= 65:
            events.append({
                "t": r1(p_row[0]),
                "side": 0,
                "agent": "",
                "x": ri(p_row[1]),
                "y": ri(p_row[2]),
                "kind": "plant",
                "label": f"Plant {site_name}",
            })
    # Add sparse position samples to keep timeline smooth while staying <= 45 events total.
    events.sort(key=lambda e: e["t"])
    budget = max(0, 45 - len(events))
    if len(events) > 45:
        # Keep cue, plant, kills first, then casts.
        prio = [e for e in events if e["kind"] in ("cue", "plant", "kill")]
        rest = [e for e in events if e["kind"] == "cast"]
        events = sorted(prio + rest[: max(0, 45 - len(prio))], key=lambda e: e["t"])
    elif budget > 0 and s_rows:
        stride = max(1, len(s_rows) // budget)
        for t, side, ag, x, y, _ in s_rows[::stride][:budget]:
            events.append({
                "t": r1(t),
                "side": 0 if side == "attacker" else 1,
                "agent": ag or "?",
                "x": ri(x),
                "y": ri(y),
                "kind": "pos",
                "label": "",
            })
        events.sort(key=lambda e: e["t"])
    return {"round": f"R{rn}", "won": won_atk, "events": events[:45]}


def tells_for(con, team_id, m, zones, players_idx):
    """Card type 4: an early cue (a cast from/at a zone in the first 15 s) that predicts the plant site."""
    rounds = con.execute("""
        SELECT game_id, round_no, plant_x, plant_y FROM r WHERE map=$m AND atk_team_id=$t""",
                         {"m": m, "t": team_id}).fetchall()
    if len(rounds) < 12:
        return [], {}
    outcome = {}
    for gid, rn, x, y in rounds:
        outcome[(gid, rn)] = int(zones.site_of(x, y)[0]) if x is not None else -1
    n_all = len(rounds)
    base = Counter(outcome.values())
    cues = con.execute("""
        SELECT c.game_id, c.round_no, c.agent, c.ability, c.px, c.py, c.player_id
        FROM casts_r c WHERE c.map=$m AND c.team_id=$t AND c.side='attacker' AND c.t BETWEEN -3 AND 15""",
                       {"m": m, "t": team_id}).fetchnumpy()
    if len(cues["px"]) == 0:
        return [], {}
    zc = zones.zone_of(_OCC[m], cues["px"].astype(float), cues["py"].astype(float))
    by_cue = defaultdict(set)
    for gid, rn, ag, ab, z in zip(cues["game_id"], cues["round_no"], cues["agent"], cues["ability"], zc):
        if (gid, rn) in outcome:
            by_cue[(ag, ab, int(z))].add((gid, rn))
    cards, tells = [], []
    for (ag, ab, z), rs in by_cue.items():
        n = len(rs)
        if n < 6:
            continue
        oc = Counter(outcome[k] for k in rs)
        site, k = max(((s, c) for s, c in oc.items() if s >= 0), key=lambda sc: sc[1], default=(-1, 0))
        if site < 0:
            continue
        share = k / n
        base_share = base[site] / n_all
        if k < 4 or share < 0.6 or share < base_share * 1.25:
            continue
        pos_rounds = sorted([rk for rk in rs if outcome[rk] == site])
        tells.append({
            "agent": ag, "ability": ab, "zone": z, "site": site, "k": k, "n": n,
            "base": round(base_share, 3), "strength": wilson_lb(k, n),
            "text": f"{{team}}'s {agent_name(ag)} uses {ab.replace('-', ' ')} from {zones.names[z]} in the first 15 s "
                    f"→ they plant {zones.site_names[site]} {share:.0%} of the time ({k}/{n}; usually {base_share:.0%})",
            "_pos_rounds": pos_rounds,
        })
    tells.sort(key=lambda d: -d["strength"])
    seen, keep = set(), []
    for tl in tells:
        key = (tl["agent"], tl["ability"])
        if key in seen:
            continue
        seen.add(key)
        keep.append(tl)

    # Export compact 2D replay clips for up to top 2 tells per team-map (2 rounds each).
    replays: dict[str, list[dict]] = {}
    for ti, tl in enumerate(keep[:6]):
        pos_rounds = tl.pop("_pos_rounds", [])
        if ti < 2 and pos_rounds:
            rid = f"{tl['agent']}:{tl['ability']}:{tl['zone']}:{tl['site']}"
            clips = [
                build_round_replay(con, team_id, str(gid), int(rn), tl["agent"], tl["ability"], zones.site_names[tl["site"]])
                for gid, rn in pos_rounds[:2]
            ]
            replays[rid] = clips
            tl["replayId"] = rid
    for tl in keep[6:8]:
        tl.pop("_pos_rounds", None)

    for tl in keep[:4]:
        card = {
            "type": "tell", "side": "attacker", "zone": tl["zone"], "site": tl["site"], "text": tl["text"],
            "k": tl["k"], "n": tl["n"], "strength": tl["strength"],
        }
        if "replayId" in tl:
            card["replayId"] = tl["replayId"]
        cards.append(card)
    plant_dist = {zones.site_names[s] if s >= 0 else "No plant": c for s, c in base.items()}
    return cards, {"tells": keep[:8], "plants": plant_dist, "rounds": n_all, "replays": replays}


_OCC: dict = {}


def habits_for(con, team_id, m, zones, players_idx):
    """Habit channels for the Predictability Index, per side."""
    res = {}
    place_ids_sql = ",".join("'" + a + "'" for a in PLACEABLE_IDS)
    for side in ("defender", "attacker"):
        chans = []
        rows = con.execute("""
            SELECT player_id, any_value(agent), list(zone) FROM (
              SELECT game_id, round_no, player_id, any_value(agent) agent, arg_min(zone, t) zone FROM samples_z
              WHERE map=$m AND team_id=$t AND side=$s AND t >= 3 AND t < 20 GROUP BY 1, 2, 3)
            GROUP BY 1""", {"m": m, "t": team_id, "s": side}).fetchall()
        for pid, agent, zl in rows:
            if len(zl) >= 6:
                chans.append(("setup", pid, agent, None, zl))
        rows = con.execute(f"""
            SELECT player_id, any_value(agent), ability, list(zone) FROM (
              SELECT game_id, round_no, player_id, ability, any_value(agent) agent, arg_min(zone, t) zone FROM landings
              WHERE map=$m AND team_id=$t AND side=$s AND ability IN ({place_ids_sql})
                AND t < 40 AND NOT (side = 'attacker' AND t < 0)
              GROUP BY 1, 2, 3, 4)
            GROUP BY 1, 3""", {"m": m, "t": team_id, "s": side}).fetchall()
        for pid, agent, ab, zl in rows:
            if len(zl) >= 6:
                chans.append(("placeable", pid, agent, ab, zl))
        if side == "attacker":
            pl = con.execute("SELECT plant_x, plant_y FROM r WHERE map=$m AND atk_team_id=$t AND plant_x IS NOT NULL",
                             {"m": m, "t": team_id}).fetchall()
            if len(pl) >= 6:
                sites = zones.site_of(np.array([p[0] for p in pl]), np.array([p[1] for p in pl]))
                chans.append(("plant", None, None, None, [int(s) + 10000 for s in sites]))
        k_zones = len(zones.names)
        out = []
        for kind, pid, agent, ab, zl in chans:
            c = Counter(zl)
            top, k = c.most_common(1)[0]
            K = len(zones.site_names) if kind == "plant" else k_zones
            h = min(entropy_mm(list(c.values())) / math.log(K), 1.0)
            out.append({"kind": kind, "player": players_idx.get(pid, -1) if pid else -1, "agent": agent,
                        "ability": ab, "top": int(top) - 10000 if kind == "plant" else int(top),
                        "k": k, "n": len(zl), "hNorm": round(h, 3)})
        res[side] = out
    return res


def predictability(channels: list[dict]) -> float | None:
    if len(channels) < 3:
        return None
    w = sum(c["n"] for c in channels)
    return 1 - sum(c["hNorm"] * c["n"] for c in channels) / w


def habit_text(ch, zones, side):
    if ch["kind"] == "plant":
        return f"plants {zones.site_names[ch['top']]}"
    if ch["kind"] == "placeable":
        return f"puts the {ALL_UTILITY[ch['ability']]['label'].lower()} at {zones.names[ch['top']]}"
    return f"sets up at {zones.names[ch['top']]} early"


def compute_predictability_vs_winrate(con, team_docs: dict) -> dict:
    """Correlate Predictability Index with round win rate across all profiles (>=20 rounds)."""
    wr_map = {}
    for tid, m, side, rounds, wins in con.execute("""
        SELECT atk_team_id, map, 'attacker', COUNT(*), SUM((winner_team_id=atk_team_id)::INT) FROM r GROUP BY 1,2
        UNION ALL
        SELECT def_team_id, map, 'defender', COUNT(*), SUM((winner_team_id=def_team_id)::INT) FROM r GROUP BY 1,2
    """).fetchall():
        wr_map[(tid, m, side)] = (int(wins or 0), int(rounds or 0))

    result = {}
    for side in ("attacker", "defender"):
        pts = []
        for tid, doc in team_docs.items():
            for m, md in doc["maps"].items():
                p = md["pi"].get(side)
                if p and p["rounds"] >= 20 and (tid, m, side) in wr_map:
                    w, n = wr_map[(tid, m, side)]
                    if n >= 20:
                        pts.append((p["value"], w / n, w, n))
        if len(pts) < 16:
            continue
        pis = np.array([x[0] for x in pts], dtype=float)
        wrs = np.array([x[1] for x in pts], dtype=float)
        r_val = float(np.corrcoef(pis, wrs)[0, 1])
        qs = np.percentile(pis, [0, 25, 50, 75, 100])
        labels = ["Q1 (least predictable)", "Q2", "Q3", "Q4 (most predictable)"]
        quartiles = []
        for qi in range(4):
            lo, hi = qs[qi], qs[qi + 1]
            sel = (pis >= lo) & (pis <= hi if qi == 3 else pis < hi)
            idx_list = np.flatnonzero(sel)
            tot_w = sum(pts[i][2] for i in idx_list)
            tot_n = sum(pts[i][3] for i in idx_list)
            quartiles.append({
                "label": labels[qi],
                "piMin": round(float(lo) * 100, 1),
                "piMax": round(float(hi) * 100, 1),
                "profiles": int(sel.sum()),
                "rounds": int(tot_n),
                "winRate": round(float(tot_w / tot_n) if tot_n else 0.0, 4),
            })
        result[side] = {
            "profiles": len(pts),
            "r": round(r_val, 3),
            "quartiles": quartiles,
        }
        print(f"  [PI vs WR] {side:8s}: n={len(pts)} profiles, r={r_val:.3f}, "
              f"Q1={quartiles[0]['winRate']:.3f} vs Q4={quartiles[3]['winRate']:.3f}")
    return result


# ------------------------------------------------------------------ main

def main():
    t0 = time.time()
    con = duckdb.connect(str(DB_PATH))
    print("maps…")
    geo = build_maps(con)
    _OCC.update({m: occ for m, (occ, _) in geo.items()})

    print("fitting & validating thrown utility models (5-fold game-grouped CV)…")
    throw_models, throw_validation = fit_and_validate_throw_models(con, geo)

    print("landings (8 Sentinel placeables + 7 thrown utility)…")
    plaus = build_landings(con, geo, throw_models)

    print("validating trapwire against ground-truth damage events…")
    wire_val = validate_trapwire(con, geo)
    validation = ([wire_val] if wire_val else []) + throw_validation

    print("zoning samples…")
    zone_samples(con, geo)

    if WEB_DATA_DIR.exists():
        shutil.rmtree(WEB_DATA_DIR)
    games_per_map = dict(con.execute("SELECT map, count(*) FROM g GROUP BY 1").fetchall())
    for m, (occ, zones) in geo.items():
        dump(WEB_DATA_DIR / "maps" / f"{m}.json", map_json(m, occ, zones, games_per_map[m]))

    teams = team_index(con)
    print(f"teams: {len(teams)}")
    all_pi = []
    bt_agg = {"placeable": {"cards": 0, "k": 0, "n": 0}, "tell": {"cards": 0, "k": 0, "n": 0}}
    team_docs = {}

    for team_id, name, n_series, n_games, gc, low_rate_share, maps in teams:
        maps = [m for m in maps if m in geo]
        if not maps:
            continue
        players = con.execute("""
            SELECT rp.player_id, arg_max(rp.player_name, r.start_ts), count(*) AS n, list(DISTINCT rp.agent)
            FROM round_players rp JOIN r USING (game_id, round_no) WHERE rp.team_id=$t GROUP BY 1 ORDER BY n DESC""",
                              {"t": team_id}).fetchall()
        players_idx = {p: i for i, (p, *_rest) in enumerate(players)}
        doc = {"id": team_id, "name": name, "isC9": team_id in C9_TEAM_IDS, "gc": bool(gc),
               "lowRateShare": round(float(low_rate_share), 2),
               "players": [{"name": n, "rounds": c, "agents": sorted(a for a in ag if a)} for _, n, c, ag in players],
               "maps": {}}
        for m in maps:
            occ, zones = geo[m]
            ev = {"all": evidence(con, team_id, m), "attacker": evidence(con, team_id, m, "attacker"),
                  "defender": evidence(con, team_id, m, "defender")}
            if ev["all"]["rounds"] < 10:
                continue
            p_cards = placeable_cards(con, team_id, m, zones, players)
            as_cards = antistrat_cards(con, team_id, m, zones, p_cards)
            op, op_cards = op_profile(con, team_id, m, zones, players_idx, players)
            tell_cards, tell_info = tells_for(con, team_id, m, zones, players_idx)
            habits = habits_for(con, team_id, m, zones, players_idx)
            combined_cards = p_cards + as_cards + op_cards + tell_cards
            bt_events = backtest_team_map(con, team_id, m, zones, combined_cards)
            for be in bt_events:
                slot = bt_agg[be["kind"]]
                slot["cards"] += 1
                slot["k"] += be["k"]
                slot["n"] += be["n"]
            pi = {}
            for side, chans in habits.items():
                v = predictability(chans)
                if v is not None and ev[side]["rounds"] >= 10:
                    pi[side] = {"value": round(v, 3), "channels": chans, "rounds": ev[side]["rounds"]}
                    all_pi.append((team_id, m, side, v))
            agents = con.execute("""
                SELECT rp.agent, count(*) FROM round_players rp JOIN r USING (game_id, round_no)
                WHERE r.map=$m AND rp.team_id=$t GROUP BY 1 ORDER BY 2 DESC""", {"m": m, "t": team_id}).fetchall()
            placements, patches, comps = placements_for(con, team_id, m, players_idx)
            doc["maps"][m] = {
                "evidence": ev, "agents": [[a, c] for a, c in agents],
                "patches": patches,
                "comps": comps,
                "placements": placements,
                "op": op, "tells": tell_info, "habits": habits, "pi": pi,
                "cards": combined_cards,
            }
        team_docs[team_id] = doc

    # Predictability percentiles + cards 5 & 6
    by_side = defaultdict(list)
    for t, m, s, v in all_pi:
        by_side[s].append(v)
    for s in by_side:
        by_side[s].sort()
    for t, m, s, v in all_pi:
        arr = by_side[s]
        pct = float(np.searchsorted(arr, v, side="right")) / len(arr)
        d = team_docs[t]["maps"][m]
        d["pi"][s]["percentile"] = round(pct, 3)
        d["pi"][s]["of"] = len(arr)
        zones = geo[m][1]
        if d["pi"][s]["rounds"] >= 20 and (pct >= 0.75 or pct <= 0.25 or team_docs[t]["isC9"]):
            word = "more" if pct >= 0.5 else "less"
            share = math.floor(100 * (pct if pct >= 0.5 else 1 - pct)) / 100
            d["cards"].append({
                "type": "predictability", "side": s,
                "text": f"{side_word(s).capitalize()} on {{map}}: Predictability {round(v * 100)} — {word} predictable than "
                        f"{share:.0%} of {len(arr)} team-map {side_word(s)} profiles (n={d['pi'][s]['rounds']} rounds)",
                "k": d["pi"][s]["rounds"], "n": d["pi"][s]["rounds"], "strength": abs(pct - 0.5) * 1.2,
                "pi": round(v, 3), "percentile": round(pct, 3),
            })
        if team_docs[t]["isC9"]:
            chans = [c for c in d["pi"][s]["channels"] if c["n"] >= 6]
            if chans:
                best = max(chans, key=lambda c: wilson_lb(c["k"], c["n"]))
                who = "{team}" if best["player"] < 0 else f"{{team}}'s {agent_name(best['agent'])} ({{player:{best['player']}}})"
                counter = {"plant": "An opponent who scouts this can stack that site.",
                           "placeable": "An opponent who scouts this can clear it with utility before entering.",
                           "setup": "An opponent who scouts this can pre-aim it."}[best["kind"]]
                d["cards"].append({
                    "type": "self_scout", "side": s, "zone": best["top"] if best["kind"] != "plant" else None,
                    "text": f"Self-scout: {who} {habit_text(best, zones, s)} in {best['k'] / best['n']:.0%} of "
                            f"{side_word(s)} rounds on {{map}} ({best['k']}/{best['n']}). {counter}",
                    "k": best["k"], "n": best["n"], "strength": wilson_lb(best["k"], best["n"]) + 0.2,
                })

    print("predictability vs win rate…")
    pi_vs_wr = compute_predictability_vs_winrate(con, team_docs)

    backtest_summary = {}
    for k, slot in bt_agg.items():
        backtest_summary[k] = {
            "cards": slot["cards"],
            "k": slot["k"],
            "n": slot["n"],
            "rate": round(slot["k"] / slot["n"], 4) if slot["n"] else 0.0,
        }
        print(f"  [backtest] {k:10s}: {slot['cards']} patterns, held {slot['k']}/{slot['n']} "
              f"({backtest_summary[k]['rate']:.1%}) in later matches")

    for t, doc in team_docs.items():
        for m, d in doc["maps"].items():
            d["cards"].sort(key=lambda c: -c["strength"])
            for c in d["cards"]:
                c["strength"] = round(c["strength"], 3)
        dump(WEB_DATA_DIR / "teams" / f"{t}.json", doc)

    c9gc_opps = [row[0] for row in con.execute("""
        SELECT CASE WHEN team1_id='3429' THEN team2_id ELSE team1_id END, min(scheduled_start)
        FROM g WHERE '3429' IN (team1_id, team2_id) GROUP BY 1 ORDER BY 2""").fetchall()]
    events = con.execute("SELECT event, count(*) FROM series GROUP BY 1 ORDER BY min(scheduled_start)").fetchall()
    summary = con.execute("""SELECT (SELECT count(DISTINCT series_id) FROM g), (SELECT count(*) FROM g),
        (SELECT count(*) FROM r), (SELECT count(*) FROM casts_r), (SELECT count(*) FROM landings)""").fetchone()
    index = {
        "generated": time.strftime("%Y-%m-%d %H:%M"),
        "dataset": {"matches": summary[0], "maps": summary[1], "rounds": summary[2], "casts": summary[3],
                    "placements": summary[4], "events": [[e, n] for e, n in events]},
        "maps": [{"name": m, "games": games_per_map[m], "sites": geo[m][1].site_names} for m in geo],
        "placeables": [{
            "id": a,
            "label": ALL_UTILITY[a]["label"],
            "agent": ALL_UTILITY[a]["agent"],
            "kind": ALL_UTILITY[a]["kind"],
            "category": ALL_UTILITY[a]["category"],
            "max_range": ALL_UTILITY[a]["max_range"],
            "plausibility": plaus.get(a),
        } for a in UTILITY_IDS],
        "validation": validation,
        "backtest": backtest_summary,
        "predictabilityVsWinRate": pi_vs_wr,
        "teams": [{"id": t, "name": d["name"], "isC9": d["isC9"], "gc": d["gc"], "lowRateShare": d["lowRateShare"],
                   "maps": {m: v["evidence"]["all"]["rounds"] for m, v in d["maps"].items()},
                   "c9gcOpponent": t in c9gc_opps}
                  for t, d in sorted(team_docs.items(), key=lambda kv: (not kv[1]["isC9"], kv[0] not in c9gc_opps,
                                                                       -sum(v["evidence"]["all"]["rounds"] for v in kv[1]["maps"].values())))],
        "c9gcOpponents": c9gc_opps,
    }
    dump(WEB_DATA_DIR / "index.json", index)
    con.close()
    print(f"wrote {len(team_docs)} teams, {len(geo)} maps to {WEB_DATA_DIR} in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
