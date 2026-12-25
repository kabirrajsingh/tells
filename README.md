# TELLS: see the habit before the round starts

**Visual VALORANT scouting for Cloud9's VALORANT and Game Changers coaches.** TELLS models where **260,661** placeable and thrown utility casts land, validates **10 abilities** against **18,473** held-out damage events, backtests every habit on unseen future matches, builds a printable **Match Prep Dossier**, and plays back Tell example rounds behind a judge login. Every number shows its sample size. There is no chatbot.

*Cloud9 × JetBrains "Sky's The Limit" 2026 · Category 1: VALORANT / Game Changers scouting.*

![Utility placement view (demo names)](docs/img/utility.png)

## What a coach gets

| View | What it answers |
|---|---|
| **Utility placement (8 Sentinel + 7 Thrown)** | Where do Cypher *Trapwire* & *Spycam*, Killjoy *Alarm bot*, *Turret* & *Nanoswarm*, Vyse *Shear* & *Razorvine*, and Chamber *Trademark* land — plus 7 damage-validated thrown/stall abilities (*Snake Bite, Incendiary, Hot Hands, Paint Shells, FRAG/ment, Mosh Pit, Shock Bolt*)? Filter by **category, agent, ability, side, patch, composition, player, and round time**, with smooth **map zoom & pan**. |
| **Operator profile** | Buy share by team buy (eco/half/full), holders, 0–20 s vs 20–40 s first sightings, aggressive vs passive split, opening duels, and kill map. |
| **Tells & 2D Round Replay** | Early cues that predict the plant site (*"Cloud9 GC's Omen uses dark cover from C Door in the first 15 s → C Site 93% (13/14; usually 41%) — Held 88% later (7/8)"*), with Wilson lower-bound ranking, chronological backtest chips, **event-based 2D replay clips** behind the judge login, and a **synthetic 2D demo preview** in `?demo=1` (zero raw GRID data). |
| **Predictability / Self-scout** | The **Predictability Index** (0–100, Miller–Madow entropy) per map and side with percentiles across all team-map profiles. Empirical check: least-predictable attacking quartiles win **55.5%** vs **50.8%** for the most predictable (**+4.7 pp**). |
| **Match Prep Dossier (PDF / Print)** | Full opponent map-pool table (rounds, ATK/DEF win rates, PI scores) + top 3 highest-evidence cards per map (including **Anti-strat** cards showing attacker win rate hitting vs avoiding a trapped site + top clearing utility), with 1-click **Export Match Prep (PDF / Print)**. |
| **Callout Labeller (`/label`)** | Dev-only tool to rename auto-generated compass zones on all 12 maps to real VALORANT callouts and export `pipeline/tells/callouts/<map>.json`. |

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
| Creative inference for missing landing locations | 8 m wall ray (Trapwire), floor ray (Alarm bot/Turret/Shear/Trademark), **5-fold game-grouped CV ridge throw model** (9 abilities) with full error chart on `/method` | ✅ |
| Operator profiler (0–20 s vs 20–40 s, aggressive/passive, buy types) | Operator tab + ownership, setup, and opening-duel cards | ✅ |
| Evidence everywhere (n=, k/n, matches) | Evidence bar on every view (incl. ATK/DEF WR), k/n bars, Wilson lower-bound ranking, chronological backtest chips, 1 Hz badge | ✅ |
| Filters (opponent, map, player, agent, side, ability, patch, composition, time) | **All 9/9 filters live** — opponent, map, side, category, agent, ability, player, patch, team composition, and round-time window | ✅ |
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
web/  Next.js 16 static export + Cloudflare Pages Functions HTTP Basic Auth (functions/_middleware.ts)
```

Stack: Python 3.14, DuckDB, NumPy, PyArrow · Next.js 16, React 19, TypeScript, Canvas 2D, SVG.

## Run it

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
make setup     # Python venv + npm install
make data      # ingest → prepare → analyze (260,661 landings, 160 teams, 12 maps)
make test      # 21 synthetic unit tests (no GRID data used)
node web/tests/demoReplay.test.mjs  # synthetic 2D demo replay checks (bounds, keys, determinism)
make dev       # http://localhost:3000   (add ?demo=1 to hide non-Cloud9 names & replays)
make web       # static export in web/out
```

**Judge-login hosting (Cloudflare Pages — live):** `https://tells-c9.pages.dev/` (deployed from `web/out` with `web/functions/_middleware.ts` and encrypted env vars `JUDGE_USER` / `JUDGE_PASS`; fails closed with HTTP `401` if unset and sets `Cache-Control: private, no-store` on authenticated responses). Judge credentials are shared privately via Devpost testing instructions, never committed to git.

## Data and licence

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Data:** GRID series events © GRID eSports GmbH and Riot Games, Inc.; ability supplement, indexes and metadata © 2026 Cloud9 Esports, Inc. Read from a local clone only; `make check-data-safety` enforces zero data files in git.
- Public screenshots/video use `?demo=1` (anonymised names, 2D replays locked behind judge login). No Riot art, maps, icons, or sounds are used.

## Built with JetBrains tools and AI agents

| JetBrains tool | What it's used for | Evidence in this repo |
|---|---|---|
| **IntelliJ IDEA Ultimate** | Unified Python + TypeScript workspace & shared run configs | [`.idea/`](.idea), [`.run/`](.run) |
| **Database tools** (DataGrip engine) | Exploring `data/tells.duckdb` with saved scouting queries | [`pipeline/queries/`](pipeline/queries) |
| **Junie** | Project guidelines enforcing data licence & evidence rules | [`.junie/guidelines.md`](.junie/guidelines.md) |
| **JetBrains Air** | Installed locally (`/Applications/Air.app`); workflow log & optional IDE session capture | [AI_SHOWCASE.md](AI_SHOWCASE.md) |
| **Qodana** | Static analysis in CI + pytest + data-safety gate (**0 Critical, 0 High, 0 Moderate** across 115 inspections) | [`qodana.yaml`](qodana.yaml), [`.github/workflows/qodana.yml`](.github/workflows/qodana.yml), [`docs/img/qodana-report.png`](docs/img/qodana-report.png) |

See [AI_SHOWCASE.md](AI_SHOWCASE.md) for the honest session-by-session log.
