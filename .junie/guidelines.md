# Junie guidelines: TELLS

**Start with `HANDOFF.md`** (state, open questions, data facts, next tasks).

TELLS is a visual VALORANT scouting tool (Cloud9 × JetBrains hackathon, Category 1). `PLAN.md` is the source of truth for scope and order of work. `README.md` explains the architecture.

## Hard rules: the data licence

- The GRID data is licensed for the hackathon only. **Never commit, upload or paste data.** That covers `.zst`/`.jsonl` files, `data/`, `web/public/data/`, DuckDB files, and any extract or printout of raw events.
- The data lives outside the repo at `../stl-hackathon-2026-grid-starter` (or `STL_DATA_DIR`). Never copy it into the project.
- When exploring data, print **schema** (key names, types, counts) and **aggregates** only, never raw event values.
- Run `make check-data-safety` before every commit. It must print `OK`.
- Public outputs (README images, the video) use demo mode (`?demo=1`) and aggregates only. Per-round views belong behind the judge login.

## Product rules

- Visual first. No chatbot or Q&A interface.
- Every number shows its evidence: k/n, plus rounds, maps and matches analysed.
- Rank claims by the Wilson lower bound, never by raw percentage.
- No Riot art, icons, sounds or map images. Maps are drawn from player positions.

## Layout and commands

| Part | Path | Run |
|---|---|---|
| Ingest (GRID feeds → DuckDB) | `pipeline/tells/ingest.py` | `make ingest` or the run configuration "1 · Ingest" |
| Derived tables | `pipeline/tells/prepare.py` | `make prepare` |
| Geometry (maps, zones, aim rays) | `pipeline/tells/geometry.py` | |
| Analysis + JSON export | `pipeline/tells/analyze.py` | `make analyze` |
| Tests (synthetic maps only) | `pipeline/tests/` | `make test` |
| Web app (Next.js 16 static export) | `web/` | `make dev`, `make web` (`npm run typecheck`, `npm run build`) |
| Web unit tests (`140` tests / `27` suites / `12` files) | `web/tests/` | `cd web && npm test` or "Web: unit tests" |
| Headless Chrome CDP E2E smoke | `web/scripts/smoke-cdp.mjs` | `cd web && npm run smoke` (requires local `web/public/data/` + `npm run build`; 10 views + 9 interactive/resilience flows, incl. Copy utility brief, Copy Op brief, Copy PI brief, Map PNG export, Replay Save frame PNG, keyboard shortcuts, CSV export & Cloud9 self-scout quick-switch + `1 Hz` badge, with live CSP enforced + `?demo=1` privacy guard (incl. `document.title` privacy check)) |
| Judge auth middleware (fail-closed) | `web/functions/_middleware.ts` | Tested in `web/tests/middleware.test.mjs` |
| Shared IDE run configs (`9` total) | `.run/` | Incl. "Web: unit tests", "Web: Chrome CDP smoke", and "Data safety check" |
| Saved SQL for the Database tool window | `pipeline/queries/` | Run against `data/tells.duckdb` |

## Conventions

- Python 3.14, NumPy + DuckDB, no pandas. Keep the pipeline streaming; files decompress to 50–150× their size.
- TypeScript strict (`cd web && npm run typecheck`). The web app reads only `web/public/data/*.json`. Types are in `web/lib/types.ts` and must match `analyze.py`.
- Keep Qodana at **0/0/0** (0 Critical, 0 High, 0 Moderate) with **zero `# noqa` suppressions**.
- Next.js 16 differs from older versions: read `web/node_modules/next/dist/docs/` before using a Next API.
- `web/functions/_middleware.ts` enforces fail-closed HTTP Basic Auth (`JUDGE_USER` / `JUDGE_PASS`) for Cloudflare Pages judge access with 7 hardened security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`) and distinct `Cache-Control` (`no-store` on `401`, `private, no-store` on `200`). Never bypass or weaken it.
- Colours come from `web/lib/style.ts` (validated categorical slots, each paired with a shape).
- Before pushing: run `make test`, `make check-data-safety`, and `cd web && npm test && npm run typecheck && npm run build`.
- Coach keyboard shortcuts (`web/lib/shortcuts.ts`): `1`–`5` switch tabs, `D` toggles demo names, and `?` opens the shortcuts dialog (with Escape and focus restore).
- Utility includes a redaction-safe **`Copy utility brief`** button (`?demo=1` safe); Operator summary includes an `Opening duels` tile, a `Kill timing` mini-bar profile (`0–20 s`, `20–40 s`, `40 s+`, median kill time), and `OperatorPanel`'s redaction-safe **`Copy Op brief`** button (`?demo=1` safe); Tells includes a `Copy IGL callouts` button (plain-text Slack/Discord paste, `?demo=1` redaction-safe, live-region status); Predictability (`PredictPanel`) ranks Defence and Attack habits globally by repeat rate and includes a redaction-safe **`Copy PI brief`** button (plain-text Defence/Attack PI, percentiles, and top habits; `?demo=1` safe, live-region status) — completing full **5/5 tab** 1-click brief export parity (Utility, Operator, Tells, Predictability, and Match Prep PDF/MD/CSV).
- `MapCanvas` zoom controls include a tactical map PNG export (`PNG` button) that downloads a labeled dark-banner PNG with title, subtitle, dedicated heatmap footer legend strip, `TELLS` mark, and a `?demo=1`-safe filename (`tells-<team>-<map>-<tab>-<side>.png`). `RoundReplay` includes `Space`/`←`/`→`/`C`/`P`/`R`/`Esc` shortcuts and **`Save frame PNG`**.
- `PrepDossier` includes an interactive diverging **`H2HEdgeChart`** SVG when comparing teams (clickable bars jumping straight into scouting that map, dashed `±8 pp` `PICK`/`BAN` thresholds, dimmed `<15 rds`, print-friendly light theme), plus `Export Match Prep (PDF / Print)`, `Copy Markdown Brief`, and formula-safe **`Export CSV`** (OWASP formula-injection guard, `?demo=1`-safe RFC 4180 CSV download).
- After a UI change, build, run `cd web && npm run smoke` (`web/scripts/smoke-cdp.mjs`, requires local `web/public/data/` + `npm run build`), and look at the result in demo mode before calling it done.
- Log each agent session in `AI_SHOWCASE.md`: the prompt, what the agent did, what failed, and what was caught.
