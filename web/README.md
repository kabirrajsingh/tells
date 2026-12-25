# TELLS web app

Next.js 16 static export. It reads the JSON aggregates in `public/data/` (written by `pipeline/tells/analyze.py`; git-ignored, never committed).

```bash
npm install
npm run dev        # http://localhost:3000  (?demo=1 hides non-Cloud9 names & plays synthetic 2D demo replay)
npm test           # demoReplay, fail-closed middleware, and demo anonymisation checks
npm run typecheck  # strict TypeScript check
npm run build      # static site in out/
```

- `app/page.tsx`: scouting view (9/9 filters, 5 tabs, map, insight cards, replay trigger)
- `app/method/page.tsx`: "How it works" (ray diagram, held-out error IQR & stacked bin charts, all-15 plausibility table, backtest, PI vs WR, tournament coverage)
- `app/label/page.tsx`: dev-only Callout Labeller exporting `pipeline/tells/callouts/<map>.json`
- `components/MapCanvas.tsx`: canvas renderer for data-drawn maps, zoom/pan, heatmaps, win-rate overlay, wires, aim rays, tooltips
- `components/Panels.tsx`: Utility, Operator, Tells, Predictability panels and insight cards
- `components/PrepDossier.tsx`: sortable opponent map-pool table, Core Agents, top 3 cards per map, PDF/print & Markdown export
- `components/RoundReplay.tsx`: accessible 2D Tell Round Replay modal (live replays behind judge login; synthetic in `?demo=1`)
- `lib/demoReplay.ts`: deterministic, zero-GRID-data synthetic tactical execute generator for `?demo=1`
- `tests/`: `demoReplay.test.mjs`, `middleware.test.mjs`, `format.test.mjs` (Node built-in test runner)
- `functions/_middleware.ts`: Cloudflare Pages fail-closed HTTP Basic Auth (`JUDGE_USER` / `JUDGE_PASS`)
