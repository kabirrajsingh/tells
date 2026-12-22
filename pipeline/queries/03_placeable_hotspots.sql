-- Placeable hotspots: where a team's sentinel utility lands, as rounds with at least one landing per zone.
-- 'landings' is built by tells.analyze (aim-ray estimates). Zone names are in web/public/data/maps/<map>.json.
SELECT map, side, ability, zone,
       count(DISTINCT (game_id, round_no)) AS rounds_with_landing,
       count(*)                            AS landings
FROM landings
WHERE team_id = '3429'
  AND NOT (side = 'attacker' AND t < 0)   -- attack-side buy-phase utility sits in spawn
GROUP BY ALL
ORDER BY rounds_with_landing DESC
LIMIT 30;
