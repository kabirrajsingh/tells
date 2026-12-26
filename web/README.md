# TELLS web app

Next.js 16 static export. It reads the JSON aggregates in `public/data/` (written by `pipeline/tells/analyze.py`; git-ignored, never committed).

```bash
npm install
npm run dev        # http://localhost:3000  (?demo=1 hides non-Cloud9 names & plays synthetic 2D demo replay)
npm test           # 11 Node test suites: callouts, data, demoReplay, exportMap, format, heat, middleware, prep, scouting, urlState, veto
npm run typecheck  # strict TypeScript check
npm run build      # static site in out/
npm run smoke      # zero-dep headless Chrome CDP E2E check (requires public/data/ + npm run build: 10 views + 7 interactive/resilience flows, incl. Map PNG export, + ?demo=1 privacy guard)
```

- `app/page.tsx`: scouting view (9/9 filters, click-zone cross-filtering, 5 tabs with WAI-ARIA keyboard tablist navigation via `ArrowLeft`/`ArrowRight`/`Home`/`End`, skip link, live status region, top-bar `Copy link` button, URL state sync including `?cmp=<teamId>` / `?cmp=off`, `?veto=sunset,lotus,...` / `?veto=auto`, and `?zone=<id>`, map, insight cards, replay trigger)
- `app/method/page.tsx`: "How it works" (ray diagram, held-out error IQR & stacked bin charts, all-15 plausibility table, backtest, PI vs WR, tournament coverage)
- `app/icon.svg`: app favicon / mark
- `app/label/page.tsx`: dev-only Callout Labeller with JSON import (positional `0`/`1`/`2`, compass, or current site keys), edit reset, and `geometry.py`-compatible positional export to `pipeline/tells/callouts/<map>.json`
- `components/MapCanvas.tsx`: canvas renderer for data-drawn maps, zoom/pan (non-passive wheel zoom, drag-pan, keyboard `+`/`−`/`0` zoom and arrow-key pan), heatmaps with a bottom-right density legend, wires, aim rays, tooltips (incl. Tell `+pp` lift), and tactical map PNG export (`PNG` button on zoom controls: downloads a labeled dark-banner PNG with title, subtitle, `TELLS` mark, and `?demo=1`-safe filename `tells-<team>-<map>-<tab>-<side>.png`)
- `components/Panels.tsx`: Utility, Operator, Tells, and Predictability panels and insight cards. Utility includes click-zone cross-filtering with Zone WR impact (`Δ WR with vs without`, shareable via `?zone=<id>`), the round-time distribution profile (`Buy` / `0–20 s` / `20–40 s` / `40 s+`), per-zone win-rate overlay, and `By ability` win rates (`WR (w/r)`). Operator uses `summarizeOperatorSide` for `byBuy` Op-round accuracy (incl. double-Op rounds), adds an `Opening duels` summary tile and a `Kill timing` mini-bar profile (`0–20 s`, `20–40 s`, `40 s+`, median kill time), and has a clickable `0–20 s → 20–40 s` presence and rotation summary plus `0–20 s` / `20–40 s`, Aggressive/Passive, Kill, and Sighting heatmap filters. Tells syncs map arrows and list with a target-site filter (`All / A / B / C`), shows `+pp vs usual` lift markers, and includes a `Copy IGL callouts` button (plain-text Slack/Discord paste, `?demo=1` redaction-safe, live-region status). Predictability includes the `MapPIChart` SVG (PI vs WR across maps) and an `Across maps` `WR` column.
- `components/PrepDossier.tsx`: sortable opponent map-pool table, Head-to-Head comparison dropdown (any team, defaulting to Cloud9 GC / Cloud9; synced via `?cmp=<teamId>` or `?cmp=off`), BO3 Veto lean summary (`PICK`/`BAN` veto badges and WR edge), Interactive BO3 Veto Simulator (7-step VCT/GC sequence `Ban 1 → Ban 2 → Pick 1 → Pick 2 → Ban 3 → Ban 4 → Decider`, responsive auto-column `.veto-steps` grid, 1-click `Auto-suggest BO3`, explicit `<Team> starts ATK/DEF` start-side copy from ATK vs DEF WR splits, clickable `Series maps` / veto-slot drill-down, shareable `?veto=sunset,lotus,...` custom and `?veto=auto` deep-links), Core Agents, top 3 cards per map, high-contrast PDF/print & Markdown export including the veto plan (uses extracted pure `lib/prep.ts` and `lib/veto.ts` helpers)
- `components/RoundReplay.tsx`: accessible 2D Tell Round Replay modal with focus trap, arrow-key timeline scrubbing, `cleanPlantSite` real/synthetic plant-site normalization, and `placeReplayLabels` collision avoidance (incl. rectangular site-label obstacles) (live replays behind judge login; synthetic in `?demo=1`)
- `lib/data.ts`: cached JSON + base64 binary map loader (`clearDataCache()` exported for test isolation)
- `lib/demoReplay.ts`: deterministic, zero-GRID-data synthetic tactical execute generator for `?demo=1`
- `lib/prep.ts`: extracted pure helpers for the Match Prep Dossier
- `lib/scouting.ts`: extracted pure scouting panel helpers (incl. `summarizeOperatorSide` with `byBuy` Op-round accuracy for double-Op rounds)
- `lib/urlState.ts`: URL query-state helpers (incl. shareable Head-to-Head `?cmp=<teamId>` / `?cmp=off`, custom `?veto=sunset,lotus,...` / `?veto=auto`, and focused zone `?zone=<id>` sync)
- `lib/veto.ts`: pure BO3 veto simulator helpers (7-step VCT/GC `Ban 1 → Ban 2 → Pick 1 → Pick 2 → Ban 3 → Ban 4 → Decider` flow, `Auto-suggest BO3`, explicit `<Team> starts ATK/DEF` start-side guidance, and export formatting)
- `scripts/smoke-cdp.mjs`: zero-dependency headless Chrome CDP E2E check (`npm run smoke` after `npm run build`) verifying 10 views, 7 interactive/resilience flows (incl. Map PNG export), and a `?demo=1` non-C9 team-name privacy guard
- `tests/`: `callouts.test.mjs`, `data.test.mjs`, `demoReplay.test.mjs`, `exportMap.test.mjs`, `format.test.mjs`, `heat.test.mjs`, `middleware.test.mjs`, `prep.test.mjs`, `scouting.test.mjs`, `urlState.test.mjs`, `veto.test.mjs` (Node built-in test runner)
- `public/robots.txt`: defense-in-depth crawler block (`Disallow: /`)
- `functions/_middleware.ts`: Cloudflare Pages fail-closed HTTP Basic Auth (`JUDGE_USER` / `JUDGE_PASS`) with security headers (`X-Robots-Tag: noindex, nofollow`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`)

*URL parameters: `?demo=1` anonymises non-Cloud9 names and uses synthetic 2D replays; `?cat=thrown&rays=1` deep-links directly to thrown utility with cast-to-landing aim rays; `?cmp=<teamId>` (or `?cmp=off`) shares Head-to-Head comparison state; `?veto=sunset,lotus,...` shares a custom BO3 veto sequence and `?veto=auto` opens the Match Prep Dossier with an auto-suggested BO3 veto sequence; `?zone=<id>` shares a focused zone cross-filter with Zone WR impact.*

*Layout and accessibility: Responsive laptop layout tuned for `1280×800` and `1440×900` viewports. Supports WAI-ARIA keyboard tablist navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), keyboard map zoom (`+`/`−`/`0`) and arrow-key pan, `prefers-reduced-motion`, skip link, live status region, and a focus-trapped `RoundReplay` modal.*
