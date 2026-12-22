-- Operator profiler: how often a team carries an Operator at barrier drop, by side and team buy.
-- Change the team id ('3429' = Cloud9 GC) and the map to scout someone else.
SELECT r.map, tr.side, tr.buy,
       count(*)                                    AS rounds,
       sum(tr.has_op::INT)                         AS op_rounds,
       round(100.0 * sum(tr.has_op::INT) / count(*)) AS op_pct
FROM team_round tr
JOIN r USING (game_id, round_no)
WHERE tr.team_id = '3429'
GROUP BY ALL
ORDER BY r.map, tr.side, tr.buy;
