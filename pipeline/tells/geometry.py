"""Maps drawn from data, callout zones, and aim-ray landing estimates.

No Riot map art is used anywhere. A map's outline is the set of 50 cm cells that
players have stood in (cast positions, damage/kill positions, freeze-end positions).
Everything here is NumPy only.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

CELL_CM = 50.0


def _shift_or(mask: np.ndarray, r: int) -> np.ndarray:
    out = mask.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > r * r:
                continue
            out |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return out


def _shift_and(mask: np.ndarray, r: int) -> np.ndarray:
    out = mask.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > r * r:
                continue
            out &= np.roll(np.roll(mask, dy, 0), dx, 1)
    return out


def box_blur(a: np.ndarray, r: int) -> np.ndarray:
    k = 2 * r + 1
    p = np.pad(a, r, mode="edge").astype(np.float64)
    c = p.cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)))
    s = c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
    return s / (k * k)


class Occupancy:
    """50 cm walkability and density grid derived from player footstep samples."""

    def __init__(
        self,
        map_name: str,
        x0: float,
        y0: float,
        w: int,
        h: int,
        density: np.ndarray,
        mask: np.ndarray,
        dist_to_wall: np.ndarray | None = None,
    ) -> None:
        self.map_name = map_name
        self.x0 = x0
        self.y0 = y0
        self.w = w
        self.h = h
        self.density = density          # float counts per cell (h, w)
        self.mask = mask                # walkable cells (h, w) bool
        self.dist_to_wall = dist_to_wall  # cells to nearest non-walkable cell (h, w)

    def to_cell(self, x, y):
        return ((np.asarray(x) - self.x0) / CELL_CM).astype(int), ((np.asarray(y) - self.y0) / CELL_CM).astype(int)

    def walkable(self, x, y) -> np.ndarray:
        cx, cy = self.to_cell(x, y)
        ok = (cx >= 0) & (cx < self.w) & (cy >= 0) & (cy < self.h)
        out = np.zeros(np.shape(cx), dtype=bool)
        out[ok] = self.mask[cy[ok], cx[ok]]
        return out


def main_component(xs: np.ndarray, ys: np.ndarray, block_cm: float = 400.0) -> np.ndarray:
    """Boolean mask of samples that belong to the largest connected blob of the map.

    A few samples sit far outside the playable area (spectator / out-of-bounds positions);
    they would stretch the drawn map. Label 4 m blocks with a simple flood fill and keep the biggest."""
    bx = np.floor((xs - xs.min()) / block_cm).astype(int)
    by = np.floor((ys - ys.min()) / block_cm).astype(int)
    grid_w, grid_h = bx.max() + 1, by.max() + 1
    cnt = np.zeros((grid_h, grid_w), dtype=np.int64)
    np.add.at(cnt, (by, bx), 1)
    occ = cnt >= max(3, int(np.percentile(cnt[cnt > 0], 10)))
    labels = np.zeros((grid_h, grid_w), dtype=np.int32)
    best, best_size, cur = 0, 0, 0
    for sy, sx in zip(*np.nonzero(occ)):
        if labels[sy, sx]:
            continue
        cur += 1
        stack, size = [(sy, sx)], 0
        labels[sy, sx] = cur
        while stack:
            y, x = stack.pop()
            size += cnt[y, x]
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < grid_h and 0 <= nx < grid_w and occ[ny, nx] and not labels[ny, nx]:
                    labels[ny, nx] = cur
                    stack.append((ny, nx))
        if size > best_size:
            best, best_size = cur, size
    keep = labels == best
    keep = _shift_or(keep, 1)  # tolerate the blob's ragged edge
    return keep[by, bx]


def build_occupancy(map_name: str, xs: np.ndarray, ys: np.ndarray, min_count: int = 2) -> Occupancy:
    sel = main_component(xs, ys)
    xs, ys = xs[sel], ys[sel]
    lo_x, hi_x = np.percentile(xs, [0.05, 99.95])
    lo_y, hi_y = np.percentile(ys, [0.05, 99.95])
    pad = 10 * CELL_CM
    x0, y0 = lo_x - pad, lo_y - pad
    w = int((hi_x - lo_x + 2 * pad) / CELL_CM) + 1
    h = int((hi_y - lo_y + 2 * pad) / CELL_CM) + 1
    cx = ((xs - x0) / CELL_CM).astype(int)
    cy = ((ys - y0) / CELL_CM).astype(int)
    ok = (cx >= 0) & (cx < w) & (cy >= 0) & (cy < h)
    dens = np.zeros((h, w), dtype=np.float64)
    np.add.at(dens, (cy[ok], cx[ok]), 1.0)
    raw = dens >= min_count
    # Closing fills the small holes between samples; opening removes isolated specks.
    mask = _shift_and(_shift_or(raw, 2), 2)
    mask = _shift_or(_shift_and(mask, 1), 1) | (raw & _shift_and(_shift_or(raw, 1), 1))
    mask[:2, :] = mask[-2:, :] = False
    mask[:, :2] = mask[:, -2:] = False
    occ = Occupancy(map_name, float(x0), float(y0), w, h, dens, mask)
    occ.dist_to_wall = distance_to_wall(mask)
    return occ


def distance_to_wall(mask: np.ndarray, max_r: int = 40) -> np.ndarray:
    dist = np.full(mask.shape, max_r, dtype=np.int16)
    dist[~mask] = 0
    frontier = ~mask
    for r in range(1, max_r):
        grown = _shift_or(frontier, 1)
        newly = grown & ~frontier
        dist[newly] = r
        frontier = grown
        if frontier.all():
            break
    return dist


def march(occ: Occupancy, x: float, y: float, dx: float, dy: float, max_cm: float, step_cm: float = 10.0):
    """Walk along a 2D direction until leaving walkable space or reaching max_cm.

    Returns (x, y, travelled_cm, hit_wall)."""
    n = np.hypot(dx, dy)
    if n < 1e-6:
        return x, y, 0.0, False
    dx, dy = dx / n, dy / n
    steps = int(max_cm / step_cm)
    if steps < 1:
        return x, y, 0.0, False
    ts = np.arange(1, steps + 1) * step_cm
    px, py = x + dx * ts, y + dy * ts
    ok = occ.walkable(px, py)
    # Tolerate starting in a cell the mask missed (first metre).
    start = 0
    while start < min(10, len(ok)) and not ok[start]:
        start += 1
    if start == len(ok):
        return x, y, 0.0, True
    bad = np.flatnonzero(~ok[start:])
    if bad.size == 0:
        return float(px[-1]), float(py[-1]), float(ts[-1]), False
    i = start + bad[0] - 1
    if i < 0:
        return x, y, 0.0, True
    return float(px[i]), float(py[i]), float(ts[i]), True


def wall_distance(occ: Occupancy, px: float, py: float, dx: float, dy: float, max_cm: float = 4000.0) -> float:
    """Distance (cm) along the 2D aim ray until hitting the first non-walkable wall cell."""
    _, _, travelled, _ = march(occ, px, py, dx, dy, max_cm, step_cm=25.0)
    return float(travelled)


def point_to_segment_dist(vx: float, vy: float, x1: float, y1: float,
                          x2: float | None = None, y2: float | None = None) -> float:
    """Shortest Euclidean distance from point (vx, vy) to segment (x1, y1)-(x2, y2)."""
    if x2 is None or y2 is None or math.isnan(x2) or math.isnan(y2):
        return float(math.hypot(vx - x1, vy - y1))
    dx, dy = x2 - x1, y2 - y1
    l2 = dx * dx + dy * dy
    if l2 < 1e-6:
        return float(math.hypot(vx - x1, vy - y1))
    t = max(0.0, min(1.0, ((vx - x1) * dx + (vy - y1) * dy) / l2))
    return float(math.hypot(vx - (x1 + t * dx), vy - (y1 + t * dy)))


def wall_normal(occ: Occupancy, x: float, y: float) -> tuple[float, float]:
    """Unit vector pointing from the nearest wall into walkable space, from the smoothed mask gradient."""
    cx, cy = occ.to_cell(x, y)
    r = 4
    y0, y1 = max(cy - r, 1), min(cy + r + 1, occ.h - 1)
    x0, x1 = max(cx - r, 1), min(cx + r + 1, occ.w - 1)
    m = occ.mask[y0 - 1:y1 + 1, x0 - 1:x1 + 1].astype(float)
    if m.size == 0:
        return 0.0, 0.0
    gy, gx = np.gradient(m)
    nx, ny = gx.sum(), gy.sum()
    n = np.hypot(nx, ny)
    return (nx / n, ny / n) if n > 1e-6 else (0.0, 0.0)


def estimate_landing(occ: Occupancy, kind: str, px, py, dx, dy, dz, max_range: float, eye_cm: float):
    """Returns dict with landing (x, y), optional far anchor (x2, y2) for wires, and plausibility flags."""
    horiz = float(np.hypot(dx, dy))
    if kind == "wall":
        ax, ay, travelled, hit = march(occ, px, py, dx, dy, max_range)
        res = {"x": ax, "y": ay, "range": travelled, "ok": bool(hit)}
        if hit:
            nx, ny = wall_normal(occ, ax, ay)
            if nx or ny:
                bx, by, width, hit2 = march(occ, ax, ay, nx, ny, 1600.0)
                if hit2 and width > 100:
                    res.update(x2=bx, y2=by, width=width)
        return res
    # floor placement: intersect the 3D aim ray with the caster's floor, then clip at walls
    if dz < -0.02 and horiz > 1e-3:
        h_dist = eye_cm / -dz * horiz
    else:
        h_dist = max_range
    h_dist = min(h_dist, max_range)
    lx, ly, travelled, hit = march(occ, px, py, dx, dy, h_dist)
    return {"x": lx, "y": ly, "range": travelled, "ok": True, "clipped": bool(hit)}


# ---------------------------------------------------------------- zones

def kmeans(points: np.ndarray, k: int, iters: int = 60, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    # farthest-point init: deterministic and well spread
    c = [points[rng.integers(len(points))]]
    for _ in range(1, k):
        d = np.min(((points[:, None, :] - np.array(c)[None]) ** 2).sum(-1), axis=1)
        c.append(points[int(np.argmax(d))])
    c = np.array(c, dtype=float)
    for _ in range(iters):
        lab = np.argmin(((points[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
        new = np.array([points[lab == j].mean(0) if np.any(lab == j) else c[j] for j in range(k)])
        if np.allclose(new, c):
            break
        c = new
    lab = np.argmin(((points[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
    return c, lab


def compass_names(centres: np.ndarray) -> list[str]:
    """Name sites by where they sit on our drawn map (north = +y)."""
    if len(centres) == 1:
        return ["Site"]
    spread = centres.max(0) - centres.min(0)
    axis = 0 if spread[0] >= spread[1] else 1
    order = np.argsort(centres[:, axis])
    labels_by_rank = (["West", "Centre", "East"] if axis == 0 else ["South", "Centre", "North"])
    if len(centres) == 2:
        labels_by_rank = [labels_by_rank[0], labels_by_rank[2]]
    names = [""] * len(centres)
    for rank, idx in enumerate(order):
        names[idx] = labels_by_rank[rank]
    return names


class Zones:
    """Voronoi callout zones, site centroids, and spawn references for a map."""

    def __init__(
        self,
        centres: np.ndarray,
        names: list[str],
        grid: np.ndarray,
        sites: np.ndarray,
        site_names: list[str],
        atk_spawn: np.ndarray,
        def_spawn: np.ndarray,
    ) -> None:
        self.centres = centres          # (k, 2) cm
        self.names = names
        self.grid = grid                # (h, w) int16 zone id per cell, -1 off-map
        self.sites = sites              # (s, 2)
        self.site_names = site_names
        self.atk_spawn = atk_spawn
        self.def_spawn = def_spawn

    def zone_of(self, occ: Occupancy, x, y) -> np.ndarray:
        cx, cy = occ.to_cell(x, y)
        cx = np.clip(cx, 0, occ.w - 1)
        cy = np.clip(cy, 0, occ.h - 1)
        z = self.grid[cy, cx]
        miss = z < 0
        if np.any(miss):
            pts = np.stack([np.asarray(x, dtype=float)[miss], np.asarray(y, dtype=float)[miss]], 1)
            z = z.copy()
            z[miss] = np.argmin(((pts[:, None, :] - self.centres[None]) ** 2).sum(-1), axis=1)
        return z

    def site_of(self, x, y) -> np.ndarray:
        pts = np.stack([np.asarray(x, float), np.asarray(y, float)], -1).reshape(-1, 2)
        return np.argmin(((pts[:, None, :] - self.sites[None]) ** 2).sum(-1), axis=1)


SITE_RADIUS_CM = 1000.0


def load_callout_override(map_name: str, callouts_dir: Path | None) -> dict | None:
    if callouts_dir is None:
        return None
    path = Path(callouts_dir) / f"{map_name}.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def apply_callout_override(names: list[str], site_names: list[str], override: dict | None) -> tuple[list[str], list[str]]:
    """Apply optional real VALORANT site/zone callout overrides cleanly."""
    if not override:
        return names, site_names
    new_sites = list(site_names)
    site_map = override.get("sites")
    if isinstance(site_map, dict):
        for i, old in enumerate(new_sites):
            if old in site_map and site_map[old]:
                new_sites[i] = str(site_map[old]).strip()
            elif str(i) in site_map and site_map[str(i)]:
                new_sites[i] = str(site_map[str(i)]).strip()
    elif isinstance(site_map, list):
        for i, val in enumerate(site_map[:len(new_sites)]):
            if val:
                new_sites[i] = str(val).strip()

    new_names = list(names)
    zone_map = override.get("zones")
    if isinstance(zone_map, dict):
        for k, v in zone_map.items():
            if not v:
                continue
            try:
                idx = int(k)
            except (TypeError, ValueError):
                continue
            if 0 <= idx < len(new_names):
                new_names[idx] = str(v).strip()
    return new_names, new_sites


def build_zones(occ: Occupancy, plants: np.ndarray, n_sites: int, atk_spawn: np.ndarray,
                def_spawn: np.ndarray, k: int = 18, callout_override: dict | None = None) -> Zones:
    sites, _ = kmeans(plants, n_sites)
    site_names = compass_names(sites)
    ys, xs = np.nonzero(occ.mask)
    cells = np.stack([occ.x0 + (xs + 0.5) * CELL_CM, occ.y0 + (ys + 0.5) * CELL_CM], 1)
    sub = cells[:: max(1, len(cells) // 20000)]
    centres, _ = kmeans(sub, k)
    # Put a zone centre exactly on each site so "X Site" zones line up with plants.
    for s in sites:
        j = int(np.argmin(((centres - s) ** 2).sum(1)))
        centres[j] = s
    names = [_name_point(c, sites, site_names, atk_spawn, def_spawn) for c in centres]
    names = _dedupe(names, centres, atk_spawn)
    names, site_names = apply_callout_override(names, site_names, callout_override)
    lab = np.argmin(((cells[:, None, :] - centres[None]) ** 2).sum(-1), axis=1)
    grid = np.full((occ.h, occ.w), -1, dtype=np.int16)
    grid[ys, xs] = lab
    return Zones(centres, names, grid, sites, site_names, atk_spawn, def_spawn)


def _name_point(p, sites, site_names, atk_spawn, def_spawn) -> str:
    d = np.sqrt(((sites - p) ** 2).sum(1))
    order = np.argsort(d)
    s1 = order[0]
    da, dd = np.linalg.norm(p - atk_spawn), np.linalg.norm(p - def_spawn)
    frac = da / (da + dd + 1e-9)   # 0 = attacker spawn, 1 = defender spawn
    if d[s1] < SITE_RADIUS_CM:
        return f"{site_names[s1]} Site"
    if frac < 0.18:
        return "Attacker Spawn"
    if frac > 0.85:
        return "Defender Spawn"
    if len(sites) > 1 and d[order[0]] / d[order[1]] > 0.72:
        return "Mid Approach" if frac < 0.5 else "Mid Connector"
    return f"{site_names[s1]} Main" if frac < 0.55 else f"{site_names[s1]} Link"


_COMPASS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"]


def _compass(v) -> str:
    ang = (np.degrees(np.arctan2(v[1], v[0])) + 360 + 22.5) % 360
    return _COMPASS[int(ang // 45)]


def _dedupe(names, centres, atk_spawn):
    """Zones that share a name get a plain-word qualifier: outer/inner for pairs, a compass word otherwise."""
    out = list(names)
    groups: dict[str, list[int]] = {}
    for i, n in enumerate(names):
        groups.setdefault(n, []).append(i)
    for n, idx in groups.items():
        if len(idx) == 1:
            continue
        if len(idx) == 2:
            idx.sort(key=lambda zone_idx: np.linalg.norm(centres[zone_idx] - atk_spawn))
            tags = ["outer", "inner"]
        else:
            g = centres[idx].mean(0)
            tags = [_compass(centres[i] - g) for i in idx]
            seen: dict[str, int] = {}
            for j, t in enumerate(tags):
                seen[t] = seen.get(t, 0) + 1
                if seen[t] > 1:
                    tags[j] = f"{t} {seen[t]}"
        for t, i in zip(tags, idx):
            out[i] = f"{n} ({t})"
    return out
