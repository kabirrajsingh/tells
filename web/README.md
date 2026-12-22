# TELLS web app

Next.js 16 static export. It reads the JSON aggregates in `public/data/` (written by `pipeline/tells/analyze.py`; git-ignored, never committed).

```bash
npm install
npm run dev      # http://localhost:3000  (?demo=1 hides non-Cloud9 names)
npm run build    # static site in out/
```

- `app/page.tsx`: scouting view (filters, tabs, map, cards)
- `app/method/page.tsx`: "How it works" (landing-estimate diagram, plausibility table, metric definitions)
- `components/MapCanvas.tsx`: canvas renderer for the data-drawn map, heatmap, wires, rays and tooltips
- `components/Panels.tsx`: Utility, Operator, Tells, Predictability panels and insight cards
