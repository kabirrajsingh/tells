"""Derived tables on top of the raw ingest: rounds per event, buy types, position samples.

Usage: python -m tells.prepare
"""
from __future__ import annotations

import duckdb

from .config import DB_PATH

SQL = r"""
-- Games we trust: two teams, a known map, and at least 10 rounds with sides.
CREATE OR REPLACE TABLE g AS
SELECT gm.*, s.event, s.is_gc, s.low_rate, s.scheduled_start
FROM games gm JOIN series s USING (series_id)
WHERE gm.map IS NOT NULL
  AND (SELECT count(*) FROM rounds r WHERE r.game_id = gm.game_id AND r.atk_team_id IS NOT NULL) >= 10;

CREATE OR REPLACE TABLE r AS
SELECT r.*, g.map, g.series_id AS sid, g.low_rate, g.is_gc,
       lead(r.start_ts) OVER (PARTITION BY r.game_id ORDER BY r.round_no) AS next_start_ts
FROM rounds r JOIN g USING (game_id)
WHERE r.atk_team_id IS NOT NULL AND r.def_team_id IS NOT NULL AND r.freeze_end_ts IS NOT NULL;

-- Team buy type per round from the freeze-end snapshot (average loadout value per player).
CREATE OR REPLACE TABLE team_round AS
SELECT game_id, round_no, team_id, any_value(side) AS side,
       avg(loadout_value) AS avg_loadout,
       CASE WHEN avg(loadout_value) < 1500 THEN 'eco'
            WHEN avg(loadout_value) < 3900 THEN 'half'
            ELSE 'full' END AS buy,
       bool_or(has_op) AS has_op,
       count(*) AS players
FROM round_players GROUP BY ALL;

-- Assign every event to a round (buy phase belongs to its round), with round time t (s since barrier drop).
CREATE OR REPLACE TABLE casts_r AS
SELECT c.*, r.round_no, r.map, r.low_rate, r.is_gc,
       (c.ts - r.freeze_end_ts) / 1000.0 AS t,
       rp.team_id, rp.side, rp.agent, rp.player_name, rp.has_op
FROM casts c
ASOF JOIN r ON c.game_id = r.game_id AND c.ts >= r.start_ts
JOIN round_players rp ON rp.game_id = c.game_id AND rp.round_no = r.round_no AND rp.player_id = c.player_id
WHERE c.ts < coalesce(r.end_ts, r.next_start_ts, c.ts + 1);

CREATE OR REPLACE TABLE damage_r AS
SELECT d.*, r.round_no, r.map, (d.ts - r.freeze_end_ts) / 1000.0 AS t
FROM damage d ASOF JOIN r ON d.game_id = r.game_id AND d.ts >= r.start_ts
WHERE d.ts <= coalesce(r.end_ts, r.next_start_ts, d.ts);

CREATE OR REPLACE TABLE kills_r AS
SELECT k.*, r.round_no, r.map, (k.ts - r.freeze_end_ts) / 1000.0 AS t
FROM kills k ASOF JOIN r ON k.game_id = r.game_id AND k.ts >= r.start_ts
WHERE k.ts <= coalesce(r.end_ts, r.next_start_ts, k.ts);

-- Where was each player at time t? Every event that carries a position becomes a sample.
CREATE OR REPLACE TABLE samples AS
SELECT game_id, round_no, map, player_id, t, px AS x, py AS y, 'cast' AS src FROM casts_r WHERE t >= 0
UNION ALL SELECT game_id, round_no, map, attacker_id, t, ax, ay, 'shot' FROM damage_r WHERE t >= 0 AND ax IS NOT NULL
UNION ALL SELECT game_id, round_no, map, victim_id, t, vx, vy, 'hit' FROM damage_r WHERE t >= 0 AND vx IS NOT NULL
UNION ALL SELECT game_id, round_no, map, killer_id, t, kx, ky, 'kill' FROM kills_r WHERE t >= 0 AND kx IS NOT NULL
UNION ALL SELECT game_id, round_no, map, victim_id, t, vx, vy, 'death' FROM kills_r WHERE t >= 0 AND vx IS NOT NULL;

-- First blood of each round
CREATE OR REPLACE TABLE first_kill AS
SELECT * FROM kills_r WHERE t >= 0
QUALIFY row_number() OVER (PARTITION BY game_id, round_no ORDER BY ts) = 1;
"""


def main():
    con = duckdb.connect(str(DB_PATH))
    con.execute(SQL)
    for t in ["g", "r", "team_round", "casts_r", "damage_r", "kills_r", "samples", "first_kill"]:
        print(t, con.execute(f"SELECT count(*) FROM {t}").fetchone()[0])
    con.close()


if __name__ == "__main__":
    main()
