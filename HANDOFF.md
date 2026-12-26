# Handoff: TELLS, session 1 → session 2 (written 27 Nov 2026)

> **Shipped status (Dec 2026):** TELLS is feature-complete, live behind fail-closed judge login (with 7 hardened security headers) at https://tells-c9.pages.dev/, CI-green with Qodana 0/0/0 (21 Python tests + 128 web tests across 26 suites / 12 files, 9 `.run/` JetBrains run configs including `Data safety check`, and live-CSP `npm run smoke`), featuring full 5/5 tab brief export parity (`Copy utility brief`, `Copy Op brief`, `Copy IGL callouts`, `Copy PI brief`, Match Prep PDF/MD/CSV + PNG map export with footer heatmap legend strip + replay `Save frame PNG`), coach & replay keyboard shortcuts, and `H2HEdgeChart`, paired with a 2:37 demo video (https://youtu.be/XMIl3wAKX8c). See README.md, DEVPOST_SUBMISSION.md, and AI_SHOWCASE.md for current details. Historical 27 Nov notes are preserved below.

You're picking up **TELLS**, a visual VALORANT scouting tool for the Cloud9 × JetBrains hackathon (Category 1). Session 1 built v1 end to end, in a terminal. **From session 2 on, all work runs inside JetBrains Air or IntelliJ IDEA**, because the judges score "how thoroughly and skillfully it uses JetBrains tools". Read in this order: this file → `AGENTS.md` (rules) → `PLAN.md` (roadmap) → `README.md` (architecture).

## 1. State right now

- **Working:**
  - Pipeline: 857 series → `data/tells.duckdb` → `web/public/data/*.json`.
  - Next.js 16 static app with four tabs (Utility placement, Operator profile, Tells, Predictability/Self-scout), insight cards, demo mode (`?demo=1`) and a "How it works" page.
  - 7 unit tests passing. `make check-data-safety` prints OK. The static build passes.
- **Set-up done for JetBrains:**
  - `.run/`: run configurations for ingest, prepare, analyze, tests, web dev and web build.
  - `.junie/guidelines.md`.
  - `qodana.yaml` plus `.github/workflows/qodana.yml` (also runs the tests and the data-safety check).
  - `pipeline/queries/*.sql`: saved queries for the Database tool window.
- **Not done:** nothing is committed (the repo has no commits yet) and there's no GitHub remote. `.idea/` doesn't exist yet; IntelliJ creates it when the folder is first opened.
- **Decisions already made (don't re-open):**
  - TELLS goes to feature-complete first. Then a data-free *Hold the Angle* for Category 3: 4 dev-days, latest start 4 Jan, otherwise skipped.
  - The bonus entry is `AI_SHOWCASE.md`. **No bonus video and no Agent Log episode.** Keep the hackathon separate from the YouTube channel.
  - Screen recording is optional; the rules don't ask for it. Log each session in `AI_SHOWCASE.md` with a few screenshots.
  - The only video is the **mandatory 3-min demo video**, at the end (9–10 Jan).

## 2. Kabir's open actions (ask about these; don't assume them)

1. **No-training / no-retention on** in Claude, Air and Junie. Data licence §4(c) requires it, and it's still unconfirmed. Until confirmed, print only schema and aggregates (see §4).
2. **Install JetBrains Air.** Only IntelliJ IDEA 2026.2 is on this Mac. IDEA Ultimate covers what PyCharm, WebStorm and DataGrip do.
3. **Hosting account** for the judge-login site (Cloudflare suggested). Needed for roadmap #5.
4. Whether the README screenshots in `docs/img/` can be public. They use demo names, but the Utility image shows individual landing dots, and the plan says public material is aggregates only.
5. When to create the public GitHub repo and make the first commit. Run `make check-data-safety` first.

## 3. Where things live

| What | Where |
|---|---|
| GRID data (licensed, never commit) | `../stl-hackathon-2026-grid-starter` (`val/`, `val-ability-supplements/`, `meta/`), downloaded per file because the git sparse clone kept failing |
| Derived DB (git-ignored) | `data/tells.duckdb` (612 MB, copied back from the Linux PC) |
| Web data (git-ignored) | `web/public/data/` (`index.json`, `maps/*.json`, `teams/*.json`) |
| Linux PC copy (for fast runs) | `ssh linux`: data `~/stl-data`, code `~/tells-pipeline` (Python 3.12 venv with the `zstandard` fallback), outputs `~/tells-work/{tells.duckdb, web-data/}` |
| Screenshots | `docs/img/*.png` (demo mode) |
| Local preview | `python3 -m http.server 8765` serving `web/out`. It may still be running; stop it with `pkill -f "http.server 8765"`. |

**Run on the Linux PC when the Mac is busy.** It hit load average ~300 from other competitions' jobs. Linux timings: ingest 112 s, prepare ~1 min, analyze ~75 s.

```bash
cd pipeline && rsync -a tells linux:~/tells-pipeline/
ssh linux 'cd ~/tells-pipeline && export STL_DATA_DIR=$HOME/stl-data TELLS_WORK_DIR=$HOME/tells-work TELLS_WEB_DATA_DIR=$HOME/tells-work/web-data && .venv/bin/python -m tells.ingest --workers 22 && .venv/bin/python -m tells.prepare && .venv/bin/python -u -m tells.analyze'
rsync -a --delete linux:~/tells-work/web-data/ ../web/public/data/
rsync -a linux:~/tells-work/tells.duckdb ../data/tells.duckdb      # only if you need the DB locally
```

Locally: `make data` (slow on a loaded Mac), `make test`, `make dev`, `make web`.

## 4. Data rules you must follow

- Never commit or upload anything under `data/`, `web/public/data/`, or any `.zst`, `.jsonl` or `.duckdb` file. Run `make check-data-safety` before every commit.
- When exploring, print **key paths, types, counts and aggregates only**. Never print raw events. Session 1 used tiny profilers for this.
- Public material (README images, demo video) uses `?demo=1` and aggregates. Per-round views go behind the judge login.
- No Riot art. Maps are drawn from player positions. Agent, ability and map names are used descriptively.

## 5. What the data looks like (learned the hard way)

- **Events:** `{actor}-{action}-{target}`. Positions (2D, cm) are on the actor and target state for `player-used-ability`, `player-damaged-player`, `player-killed-player` and `player-completed-plantBomb`. **There are no movement events**, so position samples exist only at events (casts, shots, hits, kills) and in full-state snapshots.
- **Full states** arrive at `game-started-round`, `round-started-freezetime`, `round-ended-freezetime` (barrier drop = round time 0), `game-ended-round` and plants.
  - Players carry `inventory.items[].name` (e.g. `"Operator"`), `character.name`, `loadoutValue` and `position`.
  - Rounds are `segments[]` with `sequenceNumber`; the round's winner is in `segments[].teams[].won`.
- **Game id:** `seriesStateDelta.games[0].id`. **Segment id → round number** comes from full states.
- **Damage source:** `actor.stateDelta.round.damageDealtSources[].source.name` gives the weapon *or ability ID* (e.g. `snake-bite`, `hot-hands`, `nanoswarm`). The kill weapon is the key in the `seriesStateDelta...teams[].weaponKills` delta.
- **Agent names are lowercase** (`cypher`, `kay/o`). Session 1 had a bug from comparing against `"Cypher"`.
- **Spawns:** use `start_pos` (round start). Defenders walk onto site during the buy phase, so freeze-end positions are wrong for spawns.
- **Placeable ability IDs:** `trapwire`, `alarmbot`, `shear` (Vyse wall), `trademark` (Chamber trip). Most are placed during the buy phase (t < 0). Attack-side buy-phase placements sit in spawn and are excluded from cards and habits.
- **Supplement:** 1.51M casts, 98.8% `ok`. For `gap_exceeded`, use the frame closest to the cast. VCT Americas 2025 is 1 Hz (`series.low_rate`).
- **Reversal events** (`-!` types) are skipped but **not undone**: about 1.2k kills, 4.5k damage events and 5.8k casts. 87 rolled-back games are dropped.
- **Cloud9 team ids:** `79` = Cloud9 (VCT Americas 2025, 1 Hz), `3429` = Cloud9 GC (9 series, GC NA Split 2 2026).
- **Maps** with ≥25 games: haven, lotus, split, ascent, pearl, bind, sunset, icebox, fracture, corrode, breeze, abyss. `summit` (3 games) is skipped.

## 6. Tooling gotchas

- **Next.js 16:** read `web/node_modules/next/dist/docs/` before using any Next API (see `web/AGENTS.md`). Static export is configured with `output: "export"`.
- **npm** failed twice with `ECONNRESET` while another project was installing. Retry with `--fetch-retries=8`. ESLint was removed to shrink the install.
- **DuckDB:** `by` is reserved, so alias it. `QUALIFY` doesn't work with `GROUP BY ALL`, so list the columns.
- **TypeScript:** buffers need `Float32Array<ArrayBuffer>` typing.
- **Visual check:** after a UI change, build and screenshot. Type checks and tests missed both session-1 UI bugs.

  ```bash
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1680,1050 --virtual-time-budget=15000 --screenshot=/tmp/x.png "http://127.0.0.1:8765/?demo=1&tab=operator"
  ```

  URL params: `team`, `map`, `tab` (`utility|operator|tells|predict`), `side`, `demo`.

## 7. Next tasks, in order (from `PLAN.md`)

| # | Task | Done when |
|---|---|---|
| 1 | Finish the JetBrains set-up: open in IntelliJ (creates `.idea/`), connect the Database tool to `data/tells.duckdb`, run the saved queries, start the Air agent. | `.idea/` exists and is committed (without workspace.xml), `AI_SHOWCASE.md` session 2 entry with screenshots |
| 5 | Hosting behind a judge login: Cloudflare Pages + a basic-auth Pages Function serving `web/out` with its data. Credentials from env vars, never in the repo. | Login works and data URLs are blocked without credentials; the README testing section is filled in |
| 3 | Callouts: a dev-only labelling page to name sites (A/B/C) and key zones per map, saved as a committed `pipeline/tells/callouts/<map>.json` that `analyze.py` reads to override the generated names. Kabir labels. | No "West Site" or "Mid Approach (east 2)" left on the 12 maps |
| 2 | Throw model: link each damage event whose source is an ability to the attacker's latest cast of it (within ~10 s); fit landing distance from pitch and speed per ability; test on held-out casts; add an error chart to the Method page. Then revisit the 8 m cap on floor placeables. | A published median error (m) with n per ability; the Method page updated |
| 7 | Backtest: find habits and tells in earlier events and test them on later ones (split by date per team). | "Held X% of the time later (n=…)" on cards and in the README |
| 8 | Predictability vs winning: correlate the index with round win rate. Claim it only if it holds. | A finding written into `PLAN.md` either way |
| 4 | Opponent prep flow: pick an opponent → map pool → top 3 cards per map → export as PNG or PDF. | Export works in demo mode |
| 9 | Anti-strat cards: for heavily trapped zones, what attackers did in won vs lost rounds through them, with n. | Cards with k/n |
| 10 | Dot replay of tell example rounds (judge login only; positions are event-based and sparse). | Replay plays for a tell's example rounds |
| — | Polish: agent, composition and patch filters; undo reversal events; zoom and pan. | |
| — | Then **Hold the Angle** (Category 3, data-free, 4 dev-days, start by 4 Jan). | |

## 8. Every session

1. Work inside Air or IntelliJ IDEA.
2. `make test` and `make check-data-safety` must pass. After UI changes, build and look at it in demo mode.
3. Add an `AI_SHOWCASE.md` entry: prompt, what the agent did, what failed, what was caught, 1–3 screenshots.
4. Commit only when Kabir asks. Never stage data.
