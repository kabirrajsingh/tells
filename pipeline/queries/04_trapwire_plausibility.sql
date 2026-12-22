-- Landing-model sanity check: distance the aim ray travelled before it hit a wall, per ability.
SELECT ability,
       count(*)                                       AS casts,
       round(avg(ok::INT), 3)                          AS share_ok,
       quantile_cont(range, [0.1, 0.5, 0.9])           AS range_cm_p10_p50_p90
FROM landings
GROUP BY ability
ORDER BY casts DESC;
