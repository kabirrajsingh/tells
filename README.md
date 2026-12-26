# TELLS: see the habit before the round starts

**Visual VALORANT scouting for Cloud9's VALORANT and Game Changers coaches.** TELLS models where **260,661** placeable and thrown utility casts land, validates **10 abilities** against **18,473** held-out damage events, backtests every habit on unseen future matches, builds a printable **Match Prep Dossier**, and plays back Tell example rounds behind a judge login. Every number shows its sample size. There is no chatbot.

*Cloud9 × JetBrains "Sky's The Limit" 2026 · Category 1: VALORANT / Game Changers scouting.*

[![Qodana CI](https://github.com/kabirrajsingh/tells/actions/workflows/qodana.yml/badge.svg)](https://github.com/kabirrajsingh/tells/actions/workflows/qodana.yml)

**[Live Preview (Judge Login)](https://tells-c9.pages.dev/)** · **[2:37 Demo Video](https://youtu.be/XMIl3wAKX8c)** · **[AI Workflow Bonus (`AI_SHOWCASE.md`)](AI_SHOWCASE.md)** · **[Qodana Report: 0/0/0](docs/img/qodana-report.png)** · **[MIT License](LICENSE)**

![Utility placement view (demo names)](docs/img/utility.png)

![Synthetic 2D demo replay preview (?demo=1)](docs/img/replay-demo.png)
*Synthetic 2D Tell Round Replay preview (`?demo=1`, zero raw GRID data; real match replays stay behind the judge login).*

![Thrown utility trajectories with cast-to-landing aim rays (?demo=1)](docs/img/thrown-rays.png)
*Thrown utility view with cast-to-landing aim rays (`?demo=1`, zero raw GRID data).*

![Match Prep Dossier & 7-Step BO3 Veto Simulator (?demo=1)](docs/img/prep.png)
*Match Prep Dossier with Head-to-Head comparison and the 7-step BO3 Veto Simulator (`?demo=1`, zero raw GRID data).*

## 60-second judge walkthrough

| Step | Where to click / URL | What it proves |
|---|---|---|
| **1. Utility & Thrown Rays + PNG export** | `/?demo=1&cat=thrown&rays=1` | 260,661 modeled landings, cast-to-landing aim rays, `Copy utility brief`, labeled PNG export with footer heatmap strip. |
| **2. Operator & Tells + 2D Replay** | `/?demo=1&tab=operator` → `/?demo=1&tab=tells` | `Opening duels`, `Kill timing`, `Copy Op brief`, Wilson-ranked tells, `Copy IGL callouts`, synthetic 2D replay (`C`/`P`/`R` + `Save frame PNG`; real clips behind judge login). |
| **3. Cloud9 GC & Cloud9 (1 Hz) self-scout** | `Cloud9 GC` / `Cloud9` quick pills → `Self-scout & predictability` | Transparent `1 Hz` precision badge, PI vs WR scatter, `Copy PI brief`. |
| **4. Match Prep & BO3 Veto** | `/?demo=1&tab=prep&veto=auto` | Diverging `H2HEdgeChart`, 7-step BO3 Veto Simulator with ATK/DEF side calls, formula-safe `Export CSV`, Markdown & Print PDF. |
| **5. Validation & JetBrains evidence** | `/method?demo=1` · [`AI_SHOWCASE.md`](AI_SHOWCASE.md) | 18,473 held-out damage events, chronological backtest, Qodana `0/0/0`, 9 `.run/` configs, CI green wall. |

## What a coach gets

| View | What it answers |
|---|---|
| **Utility placement (8 Sentinel + 7 Thrown)** | Landings for 8 Sentinel placeables (Cypher *Trapwire* & *Spycam*, Killjoy *Alarm bot*, *Turret* & *Nanoswarm*, Vyse *Shear* & *Razorvine*, Chamber *Trademark*) and 7 damage-validated thrown/stall abilities (*Snake Bite, Incendiary, Hot Hands, Paint Shells, FRAG/ment, Mosh Pit, Shock Bolt*). Filter by category, agent, ability, side, patch, composition, player, round time, or outcome (`All / Won / Lost`). Includes click-zone cross-filtering with Zone WR impact (`Δ WR with vs without`, shareable via `?zone=<id>`) across `UtilityPanel` and `page.tsx`, a round-time profile (`Buy` / `0–20 s` / `20–40 s` / `40 s+`), `By ability` win rates (`WR (w/r)`), a per-zone win-rate overlay, an aggregate heatmap toggle with a clean below-frame density legend on `MapCanvas` (zero spawn overlap at any width), mouse or keyboard zoom and pan (`+`/`−`/`0`), `UtilityPanel`'s redaction-safe **`Copy utility brief`** button (`?demo=1` safe — completing full **5/5 tab** 1-click brief export parity), and a tactical map PNG export (`PNG` button on `MapCanvas` zoom controls: downloads a labeled dark-banner PNG with title, subtitle, dedicated heatmap footer legend strip, `TELLS` mark, and `?demo=1`-safe filename `tells-<team>-<map>-<tab>-<side>.png`). |
| **Operator profile** | Buy share by team buy (eco/half/full) with `byBuy` Op-round accuracy on double-Op rounds (`summarizeOperatorSide`), primary holders, and 0–20 s vs 20–40 s first sightings with a clickable `0–20 s → 20–40 s` presence and rotation summary. Also shows the aggressive/passive split, an **`Opening duels`** summary tile, a **`Kill timing`** mini-bar profile (`0–20 s`, `20–40 s`, `40 s+`, median kill time), a kill map with toggles for `0–20 s` / `20–40 s`, Aggressive/Passive, Kill, and Sighting heatmaps, and `OperatorPanel`'s redaction-safe **`Copy Op brief`** button (`?demo=1` safe). |
| **Tells & 2D Round Replay** | Early cast cues predicting the plant site, such as *"Cloud9 GC's Omen uses dark cover from C Door in the first 15 s → they plant C 93% of the time (13/14; usually 41%)"* (`Held 88% later · 7/8`). Ranked by Wilson lower bound with backtest chips, a target-site filter (`All / A / B / C`) syncing map arrows and list, base-rate lift markers (`+pp vs usual` on bars, `+pp` in map tooltips), and a **`Copy IGL callouts`** button (plain-text Slack/Discord paste, `?demo=1` redaction-safe, live-region status). One click jumps to the cue or plant in `RoundReplay` (focus trap, `Space`/`←`/`→`/`C`/`P`/`R`/`Esc` shortcuts, **`Save frame PNG`** dark-banner export, `cleanPlantSite` real/synthetic plant-site normalization, and `placeReplayLabels` collision avoidance). Real clips stay behind judge login; `?demo=1` plays a synthetic preview with zero raw GRID data. |
| **Predictability / Self-scout** | Predictability Index (0–100, Miller–Madow entropy) per map and side with percentiles across team-map profiles, a `MapPIChart` SVG (PI vs WR across maps), and `PredictPanel`'s redaction-safe **`Copy PI brief`** button (plain-text Defence/Attack PI, percentiles, and top habits; `?demo=1` safe, live-region status). On attack, the least predictable quartile wins **55.5%** vs **50.8%** for the most predictable (+4.7 pp). |
| **Match Prep Dossier (PDF / Print / Markdown / CSV)** | Sortable opponent map-pool table with Head-to-Head comparison vs. any team via a comparison dropdown (defaulting to Cloud9 GC / Cloud9; shareable via `?cmp=<teamId>` or `?cmp=off`), an interactive diverging **`H2HEdgeChart`** SVG (clickable bars jump straight into scouting that map, dashed `±8 pp` `PICK`/`BAN` thresholds, dimmed `<15 rds` low-sample bars, print-friendly light theme), a BO3 Veto lean summary (`PICK`/`BAN` veto badges and WR edge), an **Interactive BO3 Veto Simulator** (7-step VCT/GC sequence `Ban 1 → Ban 2 → Pick 1 → Pick 2 → Ban 3 → Ban 4 → Decider`, 1-click `Auto-suggest BO3`, start-side guidance from ATK vs DEF WR splits, clickable `Series maps` / veto-slot drill-down, and shareable `?veto=sunset,lotus,...` custom or `?veto=auto` deep-links), Core Agents, ATK/DEF win rates, PI scores, and the top 3 highest-evidence cards per map (including Anti-strat cards). Exports the dossier and veto plan via high-contrast **Export Match Prep (PDF / Print)**, **Copy Markdown Brief**, or formula-safe **Export CSV** (OWASP formula-injection guard, `?demo=1`-safe RFC 4180 CSV download); share the current view with the top-bar `Copy link` button. |
| **Methodology (`/method`)** | Ray and throw diagrams, held-out error IQR chart, error-distribution bins, geometric plausibility across all 15 abilities, chronological backtest, PI vs win-rate quartiles, and 39-tournament coverage. |
| **Callout Labeller (`/label`)** | Dev-only tool to customize the official VALORANT callouts shipped for all 12 maps. Supports JSON import (matching positional, compass, or current site keys), edit reset, and `geometry.py`-compatible positional export to `pipeline/tells/callouts/<map>.json`. |

*Accessibility & shortcuts: Coach keyboard shortcuts (`1`–`5` tabs, `D` demo names toggle, `?` shortcuts dialog with Escape/focus restore), WAI-ARIA keyboard tablist navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), keyboard map zoom (`+`/`−`/`0`), `prefers-reduced-motion` support, skip link, live status region, and `RoundReplay` modal focus trap with `Space`/`←`/`→`/`C`/`P`/`R`/`Esc` shortcuts and `Save frame PNG`.*

## Empirical validation (18,473 held-out ground-truth damage events)

| Ability | Model | n (games) | Median error | IQR (p25–p75) | Baseline | Error cut | Exact zone match |
|---|---|---:|---:|---:|---:|---:|---:|
| Trapwire *(Cypher)* | wall ray (8 m) | 775 (449) | **4.60 m** | 2.4–7.0 m | 7.2 m | **−36.5%** | **82.5%** |
| FRAG/ment *(KAY/O)* | ridge throw CV | 905 (297) | **4.51 m** | 3.0–6.9 m | 19.9 m | **−77.4%** | **82.0%** |
| Hot Hands *(Phoenix)* | ridge throw CV | 721 (198) | **4.52 m** | 2.9–6.3 m | 20.4 m | **−77.9%** | **81.2%** |
| Mosh Pit *(Gekko)* | ridge throw CV | 286 (81) | **5.72 m** | 3.8–8.2 m | 21.4 m | **−73.3%** | **76.2%** |
| Incendiary *(Brimstone)* | ridge throw CV | 720 (197) | **6.16 m** | 3.9–9.2 m | 24.3 m | **−74.6%** | **76.2%** |
| Snake Bite *(Viper)* | ridge throw CV | 4,146 (855) | **6.19 m** | 4.0–9.2 m | 22.0 m | **−71.9%** | **70.3%** |
| Nanoswarm *(Killjoy)* | ridge throw CV | 1,088 (378) | **6.71 m** | 4.2–10.0 m | 24.1 m | **−72.1%** | **72.5%** |
| Shock Bolt *(Sova)* | ridge throw CV | 4,724 (907) | **6.86 m** | 4.0–11.8 m | 21.7 m | **−68.4%** | **69.5%** |
| Paint Shells *(Raze)* | ridge throw CV | 4,114 (630) | **6.93 m** | 4.4–10.1 m | 23.5 m | **−70.5%** | **71.9%** |
| Razorvine *(Vyse)* | ridge throw CV | 994 (403) | **7.13 m** | 4.6–11.9 m | 26.1 m | **−72.6%** | **62.7%** |

*Thrown models use 5-fold cross-validation grouped by `game_id` (zero leakage across rounds in the same match).*

### Chronological backtest (early half → unseen later matches)
- **Placeable hotspots:** 887 patterns discovered on early matches held **10,397 / 27,312 (38.1%)** in future matches (vs ~5.6% uniform across 18 zones ≈ **6.8× lift**).
- **Attack tells:** 980 patterns discovered on early matches held **2,979 / 6,048 (49.3%)** in future matches.

### Predictability Index vs. round win rate (`1,434` team-map-side profiles, ≥20 rounds)
- **Attack (`n=716`, `r = −0.091`):** Q1 least predictable wins **55.5%** vs Q4 most predictable **50.8%** (**+4.7 pp**).
- **Defence (`n=718`, `r = −0.014`):** Q1 **50.3%** vs Q4 **48.5%** (`+1.8 pp` — structure alone holds until anti-stratted).

## Spec coverage (Category 1 "Submission Specifics")

| Spec item | Where in TELLS | Status |
|---|---|---|
| Visual-first, no chatbot | Map-first UI, heatmaps, k/n bars, cards, Match Prep Dossier. Zero chat/Q&A. | ✅ |
| Placeable utility first (Cypher, Killjoy, Vyse, Chamber) | **All 8 Sentinel placeables** + **7 thrown utilities** (260,661 landings modeled) | ✅ |
| Creative inference for missing landing locations | wall ray (Trapwire 8 m, Spycam 15 m), floor ray (Alarm bot/Turret/Shear/Trademark), **5-fold game-grouped CV ridge throw model** (9 abilities) with full error chart on `/method` | ✅ |
| Operator profiler (0–20 s vs 20–40 s, aggressive/passive, buy types) | Operator tab + ownership, setup, and opening-duel cards | ✅ |
| Evidence everywhere (n=, k/n, matches) | Evidence bar on every view (incl. ATK/DEF WR), k/n bars, Wilson lower-bound ranking, chronological backtest chips, 1 Hz badge | ✅ |
| Filters (opponent, map, player, agent, side, ability, patch, composition, time) | **All 9/9 spec filters live (+ utility category & Won/Lost outcome)** — opponent, map, side, agent, ability, player, patch, team composition, and round-time window | ✅ |
| Anti-strat suggestions & Cloud9 self-scouting | **Anti-strat cards** (hit vs avoid WR + top clearing utility), **Self-scout tab & cards** for C9 GC / C9, Predictability Index | ✅ |
| Data-backed tactical insight for Cloud9 | e.g., C9 GC's Omen early smoke from **C Door** predicts a **C Site** plant (**13/14, 93%**) — **held 7/8 (88%) in later matches** | ✅ |
| 2D round playback & judge login | Event-based **2D Tell Round Replay** (`RoundReplay.tsx`), strictly gated behind Cloudflare Pages Basic Auth middleware (`web/functions/_middleware.ts`); `?demo=1` plays a **100%-synthetic demo preview** interpolated from public aggregate map coordinates | ✅ |

## Architecture

```
../stl-hackathon-2026-grid-starter   (GRID feeds + Cloud9 ability supplement; licensed, never committed)
        │  stream .jsonl.zst
        ▼
pipeline/tells/ingest.py     → data/tells.duckdb
pipeline/tells/prepare.py    → buy types, 3.9M position samples, first kills
pipeline/tells/geometry.py   → 50 cm occupancy grids, zones, callout overrides, ray marching
pipeline/tells/landings.py   → standardized ridge throw models (5-fold game-grouped CV) + trapwire GT check
pipeline/tells/analyze.py    → backtest, PI vs WR, anti-strat, 2D replay clips → web/public/data/ (32 MB)
        ▼
web/  Next.js 16 static export (incl. pure web/lib/callouts.ts, web/lib/exportMap.ts, web/lib/prep.ts, web/lib/scouting.ts, web/lib/shortcuts.ts, web/lib/urlState.ts & web/lib/veto.ts helpers) + Cloudflare Pages Functions HTTP Basic Auth (functions/_middleware.ts) & robots.txt (Disallow: /)
```

Stack: Python 3.14, DuckDB, NumPy, PyArrow · Next.js 16, React 19, TypeScript, Canvas 2D, SVG.

## Run it

**Works immediately with zero GRID data** (synthetic tests, static build, data-safety gate):

```bash
make test                                                             # 21 synthetic Python unit tests (no GRID data used)
make check-data-safety                                                # confirms zero licensed data files are tracked in git
cd web && npm ci && npm test && npm run typecheck && npm run build    # 140 web tests (27 suites / 12 files: callouts, data, demoReplay, exportMap, format, heat, middleware, prep, scouting, shortcuts, urlState, veto) + strict TS + static export in web/out
```

**Full data rebuild** (requires local licensed GRID clone *next to* this repo, or `STL_DATA_DIR`):

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
make setup     # Python venv + npm install
make data      # ingest → prepare → analyze (260,661 landings, 160 teams, 12 maps)
make dev       # http://localhost:3000   (add ?demo=1 to hide non-Cloud9 names & use synthetic 2D replay)
make web       # static export in web/out
cd web && npm run smoke   # zero-dep headless Chrome CDP E2E check (requires local web/public/data/ + npm run build: 10 views + 9 interactive/resilience flows, incl. Copy utility brief, Copy Op brief, Copy PI brief, Map PNG export, Replay Save frame PNG, keyboard shortcuts, CSV export & Cloud9 self-scout / 1 Hz badge, with live CSP enforced + ?demo=1 privacy guard)
```

**Judge-login hosting (Cloudflare Pages — live):** `https://tells-c9.pages.dev/` (deployed from `web/out` with `web/functions/_middleware.ts` and encrypted env vars `JUDGE_USER` / `JUDGE_PASS`; fails closed with HTTP `401` if unset, sets 7 hardened security headers — `Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow` — plus `Cache-Control: no-store` on `401` and `Cache-Control: private, no-store` on `200`, and ships defense-in-depth `web/public/robots.txt` with `Disallow: /`). Judge credentials are shared privately via Devpost testing instructions, never committed to git.

## Data and licence

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Data:** GRID series events © GRID eSports GmbH and Riot Games, Inc.; ability supplement, indexes and metadata © 2026 Cloud9 Esports, Inc. Read from a local clone only; `make check-data-safety` enforces zero data files in git.
- Public screenshots/video use `?demo=1` (anonymised names; real match replays behind judge login, synthetic 2D demo preview in `?demo=1`). No Riot art, maps, icons, or sounds are used.

## Built with JetBrains tools and AI agents

| JetBrains tool | What it's used for | Evidence in this repo |
|---|---|---|
| **IntelliJ IDEA Ultimate** | Unified Python + TypeScript workspace & 9 shared `.run/` configs (incl. `Web: unit tests`, `Web: Chrome CDP smoke`, and `Data safety check`) | [`.idea/`](.idea), [`.run/`](.run) |
| **Database tools** (DataGrip engine) | Exploring `data/tells.duckdb` with saved scouting queries | [`pipeline/queries/`](pipeline/queries) |
| **Junie** | Project guidelines enforcing data licence & evidence rules | [`.junie/guidelines.md`](.junie/guidelines.md) |
| **JetBrains Air** | Installed locally (`/Applications/Air.app`); workflow log & optional IDE session capture | [AI_SHOWCASE.md](AI_SHOWCASE.md) |
| **Qodana** | Static analysis in CI + pytest + data-safety gate (**0 Critical, 0 High, 0 Moderate** across 115 inspections) | [`qodana.yaml`](qodana.yaml), [`.github/workflows/qodana.yml`](.github/workflows/qodana.yml), [`docs/img/qodana-report.png`](docs/img/qodana-report.png), [`docs/img/qodana-ci.png`](docs/img/qodana-ci.png) |

See [AI_SHOWCASE.md](AI_SHOWCASE.md) for the honest session-by-session log.
