-- Data coverage: matches, maps and rounds per event, and how many of them are low-rate (1 Hz) VCT Americas 2025.
SELECT s.event,
       count(DISTINCT g.series_id) AS matches,
       count(DISTINCT g.game_id)   AS maps,
       count(*)                    AS rounds,
       bool_or(s.low_rate)         AS one_hz
FROM r
JOIN g USING (game_id)
JOIN series s ON s.series_id = g.series_id
GROUP BY s.event
ORDER BY min(s.scheduled_start);
