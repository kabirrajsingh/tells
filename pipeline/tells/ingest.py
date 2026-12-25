"""Stream every GRID VALORANT feed + ability supplement into one DuckDB file.

Usage:  python -m tells.ingest [--limit N] [--series ID ...]

Tables written (all derived data, git-ignored, never published):
  games          one row per map played
  rounds         one row per round: timings, sides, winner, plant
  round_players  one row per player per round, from the freeze-end snapshot
  casts          every ability cast from the supplement (3D position + aim)
  damage         player-damaged-player events (2D positions, damage source)
  kills          player-killed-player events (2D positions, weapon)
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
from collections import Counter
from datetime import datetime
from multiprocessing import Pool

import duckdb
import orjson
import pyarrow as pa
try:
    from compression import zstd  # Python 3.14+
except ImportError:  # pragma: no cover - older Pythons
    import io

    import zstandard

    zstd = None


def open_zst(path):
    if zstd is not None:
        return zstd.open(path, "rb")
    return io.BufferedReader(zstandard.ZstdDecompressor().stream_reader(open(path, "rb")), buffer_size=1 << 20)

from .config import DATA_DIR, DB_PATH, WORK_DIR


def ts_ms(iso: str) -> int:
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)


def _delta_game_id(e: dict) -> str | None:
    d = e.get("seriesStateDelta") or {}
    games = d.get("games") or []
    if games:
        return games[0].get("id")
    st = e.get("seriesState") or {}
    games = st.get("games") or []
    return games[-1].get("id") if games else None


def _game_by_id(state: dict, gid: str | None) -> dict | None:
    for g in state.get("games") or []:
        if g.get("id") == gid:
            return g
    return None


SCHEMAS = {
    "games": ["series_id", "game_id", "game_no", "session", "map", "patch", "started_ts",
              "team1_id", "team1_name", "team2_id", "team2_name"],
    "rounds": ["series_id", "game_id", "round_no", "segment_id", "start_ts", "freeze_end_ts", "end_ts",
               "atk_team_id", "def_team_id", "winner_team_id", "win_type",
               "plant_ts", "plant_x", "plant_y", "planter_id"],
    "round_players": ["series_id", "game_id", "round_no", "player_id", "player_name", "team_id", "side",
                      "agent", "has_op", "primary", "loadout_value", "money", "x", "y"],
    "damage": ["series_id", "game_id", "ts", "attacker_id", "victim_id", "attacker_team", "victim_team",
               "attacker_side", "ax", "ay", "vx", "vy", "source", "amount"],
    "kills": ["series_id", "game_id", "ts", "killer_id", "victim_id", "killer_team", "victim_team",
              "killer_side", "kx", "ky", "vx", "vy", "weapon"],
    "start_pos": ["series_id", "game_id", "round_no", "player_id", "team_id", "side", "x", "y"],
    "casts": ["series_id", "game_id", "ts", "player_id", "ability", "slot", "in_grid", "quality",
              "px", "py", "pz", "dx", "dy", "dz", "velx", "vely", "velz", "frame_gap_ms"],
}

PRIMARY_WEAPONS = ["Operator", "Vandal", "Phantom", "Guardian", "Bulldog", "Marshal", "Outlaw", "Odin", "Ares",
                   "Judge", "Bucky", "Spectre", "Stinger"]


def parse_series(row: dict) -> tuple[dict[str, list], Counter]:
    sid = row["series_id"]
    out: dict[str, list] = {k: [] for k in SCHEMAS}
    stats: Counter = Counter()
    rolled_back: set[str] = set()
    games: dict[str, dict] = {}          # game_id -> games row (dict)
    seg_no: dict[str, int] = {}          # segment id -> round number
    rounds: dict[tuple[str, int], dict] = {}
    cur_round: dict[str, int] = {}       # game_id -> current round number
    session = 0

    feed = DATA_DIR / row["file"]
    with open_zst(feed) as f:
        for line in f:
            env = orjson.loads(line)
            ts = ts_ms(env["occurredAt"])
            for e in env["events"]:
                t = e["type"]
                if t == "grid-started-feed":
                    session += 1
                    continue
                if "-!" in t:
                    stats["reversal:" + t] += 1
                    if t == "series-!started-game":
                        rolled_back.add(e["target"]["id"])
                    continue
                state = e.get("seriesState") or {}
                full = bool(e.get("includesFullState")) and bool(state)
                gid = _delta_game_id(e)

                if full:
                    for g in state.get("games") or []:
                        for s in g.get("segments") or []:
                            seg_no[s["id"]] = s["sequenceNumber"]
                        if g.get("id") and g["id"] not in games and g.get("started"):
                            teams = g.get("teams") or []
                            if len(teams) == 2:
                                games[g["id"]] = {
                                    "series_id": sid, "game_id": g["id"], "game_no": g.get("sequenceNumber"),
                                    "session": session, "map": (g.get("map") or {}).get("name"),
                                    "patch": (g.get("titleVersion") or {}).get("name"),
                                    "started_ts": ts_ms(g["startedAt"]) if g.get("startedAt") else ts,
                                    "team1_id": teams[0]["id"], "team1_name": teams[0].get("name"),
                                    "team2_id": teams[1]["id"], "team2_name": teams[1].get("name"),
                                }

                if t == "game-started-round":
                    rn = seg_no.get(e["target"]["id"])
                    if rn is None or gid is None:
                        stats["round_without_segment"] += 1
                        continue
                    cur_round[gid] = rn
                    rounds[(gid, rn)] = {"series_id": sid, "game_id": gid, "round_no": rn,
                                         "segment_id": e["target"]["id"], "start_ts": ts}
                    g = _game_by_id(state, gid) if full else None
                    for team in (g or {}).get("teams") or []:
                        for p in team.get("players") or []:
                            pos = p.get("position") or {}
                            if pos.get("x") is not None:
                                out["start_pos"].append({
                                    "series_id": sid, "game_id": gid, "round_no": rn, "player_id": p["id"],
                                    "team_id": team["id"], "side": team.get("side"), "x": pos["x"], "y": pos["y"]})
                elif t == "round-ended-freezetime" and full and gid in cur_round:
                    rn = cur_round[gid]
                    r = rounds.get((gid, rn))
                    g = _game_by_id(state, gid)
                    if r is None or g is None:
                        continue
                    r["freeze_end_ts"] = ts
                    for team in g.get("teams") or []:
                        side = team.get("side")
                        if side == "attacker":
                            r["atk_team_id"] = team["id"]
                        elif side == "defender":
                            r["def_team_id"] = team["id"]
                        for p in team.get("players") or []:
                            items = [it.get("name") for it in ((p.get("inventory") or {}).get("items") or [])]
                            primary = next((w for w in PRIMARY_WEAPONS if w in items), None)
                            pos = p.get("position") or {}
                            out["round_players"].append({
                                "series_id": sid, "game_id": gid, "round_no": rn, "player_id": p["id"],
                                "player_name": p.get("name"), "team_id": team["id"], "side": side,
                                "agent": (p.get("character") or {}).get("name"),
                                "has_op": "Operator" in items, "primary": primary,
                                "loadout_value": p.get("loadoutValue"), "money": p.get("money"),
                                "x": pos.get("x"), "y": pos.get("y"),
                            })
                elif t == "game-ended-round" and full and gid in cur_round:
                    rn = cur_round[gid]
                    r = rounds.get((gid, rn))
                    g = _game_by_id(state, gid)
                    if r is None or g is None:
                        continue
                    r["end_ts"] = ts
                    seg = next((s for s in g.get("segments") or [] if s.get("id") == r["segment_id"]), None)
                    if seg:
                        for team in seg.get("teams") or []:
                            if team.get("won"):
                                r["winner_team_id"] = team["id"]
                                r["win_type"] = team.get("winType")
                elif t == "player-completed-plantBomb" and gid in cur_round:
                    r = rounds.get((gid, cur_round[gid]))
                    pos = ((e["actor"].get("state") or {}).get("game") or {}).get("position") or {}
                    if r is not None and "plant_ts" not in r:
                        r.update(plant_ts=ts, plant_x=pos.get("x"), plant_y=pos.get("y"), planter_id=e["actor"]["id"])
                elif t == "player-damaged-player":
                    a, v = e["actor"]["state"], e["target"]["state"]
                    srcs = ((e["actor"].get("stateDelta") or {}).get("round") or {}).get("damageDealtSources") or []
                    src = srcs[0]["source"]["name"] if srcs else None
                    amt = srcs[0].get("damageAmount") if srcs else None
                    ap, vp = (a.get("game") or {}).get("position") or {}, (v.get("game") or {}).get("position") or {}
                    out["damage"].append({
                        "series_id": sid, "game_id": gid, "ts": ts, "attacker_id": a["id"], "victim_id": v["id"],
                        "attacker_team": a.get("teamId"), "victim_team": v.get("teamId"), "attacker_side": a.get("side"),
                        "ax": ap.get("x"), "ay": ap.get("y"), "vx": vp.get("x"), "vy": vp.get("y"),
                        "source": src, "amount": amt,
                    })
                elif t == "player-killed-player":
                    a, v = e["actor"]["state"], e["target"]["state"]
                    weapon = None
                    for g in (e.get("seriesStateDelta") or {}).get("games") or []:
                        for team in g.get("teams") or []:
                            if team.get("weaponKills"):
                                weapon = next(iter(team["weaponKills"]))
                    ap, vp = (a.get("game") or {}).get("position") or {}, (v.get("game") or {}).get("position") or {}
                    out["kills"].append({
                        "series_id": sid, "game_id": gid, "ts": ts, "killer_id": a["id"], "victim_id": v["id"],
                        "killer_team": a.get("teamId"), "victim_team": v.get("teamId"), "killer_side": a.get("side"),
                        "kx": ap.get("x"), "ky": ap.get("y"), "vx": vp.get("x"), "vy": vp.get("y"), "weapon": weapon,
                    })

    out["games"] = [g for gid, g in games.items() if gid not in rolled_back]
    out["rounds"] = [r for (gid, _), r in rounds.items() if gid not in rolled_back]
    for k in ("round_players", "damage", "kills", "start_pos"):
        out[k] = [r for r in out[k] if r["game_id"] not in rolled_back]
    stats["rolled_back_games"] += len(rolled_back)

    if row.get("ability_supplement"):
        with open_zst(DATA_DIR / row["ability_supplement"]) as f:
            for line in f:
                c = orjson.loads(line)
                ip = c.get("interpolated")
                q = c["quality"]
                fb, fa = c.get("frame_before"), c.get("frame_after")
                if q == "gap_exceeded":  # README: use whichever frame is closest instead of interpolated
                    cands = [fr for fr in (fb, fa) if fr]
                    ip = min(cands, key=lambda fr: abs(fr["offset_ms"])) if cands else None
                if not ip or c["game_id"] in rolled_back:
                    stats["cast_no_position"] += 1
                    continue
                p, d, vel = ip["position"], ip["view"], ip.get("velocity") or {}
                out["casts"].append({
                    "series_id": sid, "game_id": c["game_id"], "ts": ts_ms(c["occurred_at"]),
                    "player_id": c["player_id"], "ability": c["ability"], "slot": c["slot"],
                    "in_grid": c["in_grid"], "quality": q,
                    "px": p["x"], "py": p["y"], "pz": p["z"], "dx": d["x"], "dy": d["y"], "dz": d["z"],
                    "velx": vel.get("x"), "vely": vel.get("y"), "velz": vel.get("z"),
                    "frame_gap_ms": (fa["offset_ms"] - fb["offset_ms"]) if (fa and fb) else None,
                })
    for k, v in out.items():
        stats["rows:" + k] += len(v)
    return out, stats


def _safe_parse(row):
    try:
        return parse_series(row)
    except Exception as exc:  # keep going; report at the end
        return {k: [] for k in SCHEMAS}, Counter({f"error:{type(exc).__name__}:{exc}"[:160]: 1})


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int)
    ap.add_argument("--series", nargs="*")
    ap.add_argument("--workers", type=int, default=9)
    args = ap.parse_args(argv)

    with open(DATA_DIR / "val" / "series.csv", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if args.series:
        rows = [r for r in rows if r["series_id"] in set(args.series)]
    if args.limit:
        rows = rows[: args.limit]

    WORK_DIR.mkdir(parents=True, exist_ok=True)
    acc: dict[str, dict[str, list]] = {k: {c: [] for c in cols} for k, cols in SCHEMAS.items()}
    stats: Counter = Counter()
    t0 = time.time()
    with Pool(args.workers) as pool:
        for i, (out, st) in enumerate(pool.imap_unordered(_safe_parse, rows, chunksize=1), 1):
            stats.update(st)
            for k, recs in out.items():
                cols = acc[k]
                for r in recs:
                    for c in SCHEMAS[k]:
                        cols[c].append(r.get(c))
            if i % 50 == 0:
                print(f"  {i}/{len(rows)} series, {time.time() - t0:.0f}s", file=sys.stderr)

    meta = {r["series_id"]: r for r in rows}
    con = duckdb.connect(str(DB_PATH))
    for k in SCHEMAS:
        tbl = pa.table(acc[k])
        con.register("tmp_tbl", tbl)
        con.execute(f"CREATE OR REPLACE TABLE {k} AS SELECT * FROM tmp_tbl")
        con.unregister("tmp_tbl")
    series_tbl = pa.table({
        "series_id": [r["series_id"] for r in rows], "event": [r["event"] for r in rows],
        "stage": [r["stage"] for r in rows], "scheduled_start": [r["scheduled_start"] for r in rows],
        "is_gc": ["Game Changers" in r["event"] for r in rows],
        "low_rate": [r["event"].startswith("VCT Americas") and "2025" in r["event"] for r in rows],
    })
    con.register("tmp_tbl", series_tbl)
    con.execute("CREATE OR REPLACE TABLE series AS SELECT * FROM tmp_tbl")
    con.close()
    print(f"done in {time.time() - t0:.0f}s -> {DB_PATH}")
    for k, v in sorted(stats.items()):
        print(f"  {k}: {v}")
    _ = meta


if __name__ == "__main__":
    main()
