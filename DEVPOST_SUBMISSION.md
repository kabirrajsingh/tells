# Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Devpost Submission Pack

Copy-paste-ready Devpost submission text + shipped **2:37 YouTube demo video** metadata & timeline for **TELLS** (Category 1 + Bonus: Best AI-Powered Workflow Story).

---

## Metadata

- **Project title:** `TELLS`
- **Tagline:** `See the habit before the round starts — visual VALORANT scouting backed by validated landing models.`
- **Category:** **Category 1 — VALORANT / Game Changers: Tactical Scouting, Utility Placement & Operator Profiler**
- **Bonus category:** **Best AI-Powered Workflow Story** *(link `https://github.com/kabirrajsingh/tells/blob/main/AI_SHOWCASE.md`)*
- **Demo video (YouTube):** **`https://youtu.be/XMIl3wAKX8c`** (`2:37`, English SRT published, currently **Unlisted**) — *Reminder: Flip Unlisted → Public before final Devpost submit.*
- **Public GitHub repo:** `https://github.com/kabirrajsingh/tells` *(MIT License, `.idea/`, `.run/`, `.junie/`, `qodana.yaml` committed; zero GRID data committed)*
- **Testing access (fail-closed HTTP Basic Auth on Cloudflare Pages):**
  - URL: `https://tells-c9.pages.dev/`
  - Username: `<JUDGE_USER>` *(provided privately in Devpost testing instructions — not committed to git)*
  - Password: `<JUDGE_PASS>` *(provided privately in Devpost testing instructions — not committed to git)*
  - *Note: Judge login unlocks full team/player names and event-based 2D Tell Round Replays. Add `?demo=1` to preview public anonymised mode (used in README screenshots and the video).*

---

## Devpost Story Text

### Inspiration
Coaches spend hours scrubbing VODs to answer three simple questions before a match: *where does their Sentinel actually anchor utility, how does their Operator player play 0–20 s vs 20–40 s, and which early cues give away their site hit?* The Category 1 brief explicitly asked us **not** to build another chatbot — coaches need visual, evidenced answers, and GRID's feed tells us *where an ability was cast*, not *where it landed*. We built **TELLS** to solve the missing landing-location problem rigorously and put every insight next to its sample size.

### What it does
- **Maps drawn from footsteps (zero Riot art):** ~4 million player positions on a 50 cm grid across all 12 maps (with official descriptive VALORANT callouts matched automatically to site/zone centroids).
- **Modeled utility landings (260,661 casts, 15 abilities):**
  - *8 Sentinel placeables:* Cypher Trapwire (8 m wall ray) & Spycam, Killjoy Alarm bot, Turret & Nanoswarm, Vyse Shear & Razorvine, Chamber Trademark.
  - *7 thrown/stall utilities:* Snake Bite, Incendiary, Hot Hands, Paint Shells, FRAG/ment, Mosh Pit, Shock Bolt.
  - *All 9 filters live:* opponent, map, side, utility category, agent, ability, player, patch, team composition, and round-time window — plus a **round-time distribution profile (`Buy` / `0–20 s` / `20–40 s` / `40 s+`)**, **`By ability` round win-rate breakdown (`WR (w/r)`)**, **Won/Lost round-outcome filter**, **per-zone win-rate overlay**, aggregate-only heatmap toggle, and smooth map zoom & pan (mouse + keyboard **`+`/`−`/`0`**).
- **Ground-truth validation (18,473 held-out damage events) + all-15 plausibility:**
  - Trapwire 8 m wall ray (`n=775`, 449 games): **4.60 m** median error (**−36.5%** vs 7.2 m caster baseline; **82.5%** exact zone match).
  - 9 thrown abilities (5-fold CV grouped by `game_id`): **4.51–7.13 m** median error (**−68.4% to −77.9%** vs 19.9–26.1 m baseline; **62.7%–82.0%** exact zone match).
  - `/method` also publishes geometric plausibility across all 15 abilities (`260,661` casts), stacked error-distribution bins, and full 39-tournament coverage.
- **Operator Profiler:** Buy share by team buy (eco/half/full), holders, 0–20 s vs 20–40 s first sightings, **presence + clickable `0–20 s → 20–40 s` anchor/rotation summary**, aggressive/passive split (>75th percentile forwardness), opening duels, and kill map — with interactive `0–20 s` / `20–40 s` window, Aggressive/Passive, Kill, and Sighting heatmap layer filters.
- **Tells + Event-Based 2D Round Replay:** Early cast cues (−3 s to 15 s) predicting plant sites, ranked by 90% Wilson lower bound, with a **target-site filter (`All / A / B / C`) syncing map arrows & list**, **visual base-rate lift markers (`+pp vs usual`)** on Tell bars (**`+pp` lift in map tooltips**), 1-click Tell cue/plant replay jumps, and an interactive 2D replay modal (`RoundReplay` focus trap + arrow-key timeline scrubbing; real match replays strictly behind judge login; synthetic 2D demo preview in `?demo=1` with zero raw GRID data).
- **Chronological Backtest:** Every placeable hotspot and attack tell discovered on an early half of matches is tested on unseen future matches:
  - Placeable hotspots (`887` patterns): **38.1%** held in later matches (`10,397 / 27,312`, ~6.8× lift over uniform 1/18 zones).
  - Attack tells (`980` patterns): **49.3%** held in later matches (`2,979 / 6,048`).
- **Predictability Index & Cloud9 Self-Scout:** Miller–Madow entropy score (0–100) across 1,434 team-map-side profiles (≥20 rounds), with a **`MapPIChart` SVG (PI vs WR across maps)** and an `Across maps` win-rate (`WR`) column alongside map/side percentiles. Empirical finding: on **attack**, the least predictable quartile wins **55.5%** vs **50.8%** for the most predictable (**+4.7 pp**, `r = −0.091`); on **defence**, structure alone holds until anti-stratted (**50.3%** vs **48.5%**).
- **Anti-Strat Cards & Interactive Match Prep Dossier:** Compares attacker win rate hitting vs avoiding heavily trapped sites, surfaces the top clearing/info utility in won rounds, adds **Head-to-Head comparison vs. Cloud9 GC / Cloud9** with map veto **Pick/Ban WR edge**, interactive table sorting and Core Agents per map, and exports a high-contrast PDF/Print packet or **Copy Markdown Brief** per opponent.

### How we built it (and JetBrains tools)
- **Pipeline:** Python, DuckDB, NumPy, PyArrow over 856 matches / 42,568 rounds (`ingest → prepare → geometry → landings → analyze`).
- **Frontend:** Next.js 16 static export (React 19, TypeScript, Canvas 2D, SVG; pure `web/lib/prep.ts` & `web/lib/scouting.ts` helpers; WAI-ARIA keyboard tablist navigation via `ArrowLeft`/`ArrowRight`/`Home`/`End`, keyboard map zoom (`+`/`−`/`0`), `prefers-reduced-motion` support, skip link, live status region, and `RoundReplay` modal focus trap + arrow-key timeline scrubbing) + Cloudflare Pages Functions fail-closed HTTP Basic Auth (`web/functions/_middleware.ts`) with security headers (`X-Robots-Tag: noindex, nofollow`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`) and defense-in-depth `web/public/robots.txt` (`Disallow: /`).
- **JetBrains ecosystem:** IntelliJ IDEA Ultimate (unified Python/TS workspace, `.idea/`, `.run/`), Database tools / DataGrip (`data/tells.duckdb` + saved queries in `pipeline/queries/`), Junie guidelines (`.junie/guidelines.md`), JetBrains Air (agentic workspace), and Qodana CI (`.github/workflows/qodana.yml` + `21` synthetic Python unit tests + 6 automated web test suites (`demoReplay.test.mjs`, `format.test.mjs`, `heat.test.mjs`, fail-closed `middleware.test.mjs`, `prep.test.mjs`, `scouting.test.mjs`) + data-safety gate; local `QDPY-263.9295` report: **0 Critical, 0 High, 0 Moderate** across 115 inspections in `docs/img/qodana-report.png`). Full honest session log: `AI_SHOWCASE.md`.

### Challenges we ran into
1. **Trapwire over-shooting:** Our initial 25 m wall ray overshot corridors (`5.54 m` median, `10.22 m` p75). Ground-truth validation against 775 `trapwire` damage events caught it immediately; tightening to 8 m cut error to `4.60 m` median / `6.97 m` p75.
2. **Unstandardized ridge shrinkage:** Our first throw model (`λ=2.0`) shrank `dz²`/`dz³` terms too hard (caught by a synthetic unit test). Feature-standardized ridge + ray `wall_distance` boosted accuracy by up to **77.9%** vs baseline.
3. **Data licensing discipline:** No raw/derived data in git, `make check-data-safety` in CI, public screenshots/video strictly in `?demo=1`, and per-round 2D replays gated behind HTTP Basic Auth.
4. **1 Hz vs 5 Hz data:** VCT Americas 2025 (Cloud9 main team) is 1 Hz, whereas Game Changers (Cloud9 GC) is 5 Hz. Instead of hiding main-team matches, TELLS badges 1 Hz share openly.

---

## Shipped 2:37 YouTube Demo Video (`tells-c9-2026-v3.mp4`, `?demo=1`, no Riot art/music)

**URL:** `https://youtu.be/XMIl3wAKX8c` *(English SRT published · currently **Unlisted** — flip **Unlisted → Public** before final Devpost submit).*

| Time | Visual | Coverage |
|---|---|---|
| **0:00–0:36** | Live Haven cold open + Thrown/Aim Rays on **A Lobby / A Long / A Site** | Visual-first scouting hook, Sentinel placeables + thrown landing rays, filters, exact `k/n` evidence, and future-match backtest chips |
| **0:36–0:57** | **Operator Profiler** tab | Economy buy share (eco/half/full), primary holders, `0–20 s` vs `20–40 s` first sightings, aggressive/passive split, opening duels |
| **0:57–1:30** | **Tells** tab + live **synthetic 2D Demo Replay** | Early cast cues ranked by 90% Wilson lower bound + interactive synthetic 2D execute preview in `?demo=1` (real match replays behind judge login) |
| **1:30–1:52** | **Match Prep PDF** + **Cloud9 GC Self-Scout** | Printable opponent dossier, ATK/DEF win rates, Anti-strat cards, and Predictability Index self-scouting |
| **1:52–2:07** | Live `/method` page | Footstep occupancy grids, ray marching, 5-fold game-grouped CV throw validation chart, and PI vs win-rate quartiles |
| **2:07–2:20** | Terminal stdout capture | DuckDB SQL scouting queries, `pytest` synthetic unit tests, and `make check-data-safety` verification |
| **2:20–2:32** | Real **Qodana HTML report** | Local `jetbrains/qodana-python-community:2026.3` inspection report inside the JetBrains toolchain |
| **2:32–2:37** | Closing lockup | `TELLS`, public MIT repo, live URL, and Cloud9 × JetBrains 2026 attribution |
