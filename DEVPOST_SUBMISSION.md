# Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Devpost Submission Pack

Copy-paste-ready Devpost submission text + tight **2:50 YouTube demo video script** for **TELLS** (Category 1 + Bonus: Best AI-Powered Workflow Story).

---

## Metadata

- **Project title:** `TELLS`
- **Tagline:** `See the habit before the round starts — visual VALORANT scouting backed by validated landing models.`
- **Category:** **Category 1 — VALORANT / Game Changers: Tactical Scouting, Utility Placement & Operator Profiler**
- **Bonus category:** **Best AI-Powered Workflow Story** *(link `https://github.com/kabirrajsingh/tells/blob/main/AI_SHOWCASE.md`)*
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
  - *All 9 filters live:* opponent, map, side, utility category, agent, ability, player, patch, team composition, and round-time window — plus smooth map zoom & pan.
- **Ground-truth validation (18,473 held-out damage events):**
  - Trapwire 8 m wall ray (`n=775`, 449 games): **4.60 m** median error (**−36.5%** vs 7.2 m caster baseline; **82.5%** exact zone match).
  - 9 thrown abilities (5-fold CV grouped by `game_id`): **4.51–7.13 m** median error (**−68.4% to −77.9%** vs 19.9–26.1 m baseline; **62.7%–82.0%** exact zone match).
- **Operator Profiler:** Buy share by team buy (eco/half/full), holders, 0–20 s vs 20–40 s first sightings, aggressive/passive split (>75th percentile forwardness), opening duels, and kill map.
- **Tells + Event-Based 2D Round Replay:** Early cast cues (−3 s to 15 s) predicting plant sites, ranked by 90% Wilson lower bound, with an interactive 2D replay modal (strictly behind judge login; locked in `?demo=1`).
- **Chronological Backtest:** Every placeable hotspot and attack tell discovered on an early half of matches is tested on unseen future matches:
  - Placeable hotspots (`887` patterns): **38.1%** held in later matches (`10,397 / 27,312`, ~6.8× lift over uniform 1/18 zones).
  - Attack tells (`980` patterns): **49.3%** held in later matches (`2,979 / 6,048`).
- **Predictability Index & Cloud9 Self-Scout:** Miller–Madow entropy score (0–100) across 1,434 team-map-side profiles (≥20 rounds). Empirical finding: on **attack**, the least predictable quartile wins **55.5%** vs **50.8%** for the most predictable (**+4.7 pp**, `r = −0.091`); on **defence**, structure alone holds until anti-stratted (**50.3%** vs **48.5%**).
- **Anti-Strat Cards & Printable Match Prep Dossier:** Compares attacker win rate hitting vs avoiding heavily trapped sites, surfaces the top clearing/info utility in won rounds, and exports a clean PDF/Print prep packet per opponent.

### How we built it (and JetBrains tools)
- **Pipeline:** Python, DuckDB, NumPy, PyArrow over 856 matches / 42,568 rounds (`ingest → prepare → geometry → landings → analyze`).
- **Frontend:** Next.js 16 static export (React 19, TypeScript, Canvas 2D, SVG) + Cloudflare Pages Functions fail-closed HTTP Basic Auth (`web/functions/_middleware.ts`).
- **JetBrains ecosystem:** IntelliJ IDEA Ultimate (unified Python/TS workspace, `.idea/`, `.run/`), Database tools / DataGrip (`data/tells.duckdb` + saved queries in `pipeline/queries/`), Junie guidelines (`.junie/guidelines.md`), JetBrains Air (agentic workspace), and Qodana CI (`.github/workflows/qodana.yml` + pytest + data-safety gate). Full honest session log: `AI_SHOWCASE.md`.

### Challenges we ran into
1. **Trapwire over-shooting:** Our initial 25 m wall ray overshot corridors (`5.54 m` median, `10.22 m` p75). Ground-truth validation against 775 `trapwire` damage events caught it immediately; tightening to 8 m cut error to `4.60 m` median / `6.97 m` p75.
2. **Unstandardized ridge shrinkage:** Our first throw model (`λ=2.0`) shrank `dz²`/`dz³` terms too hard (caught by a synthetic unit test). Feature-standardized ridge + ray `wall_distance` boosted accuracy by up to **77.9%** vs baseline.
3. **Data licensing discipline:** No raw/derived data in git, `make check-data-safety` in CI, public screenshots/video strictly in `?demo=1`, and per-round 2D replays gated behind HTTP Basic Auth.
4. **1 Hz vs 5 Hz data:** VCT Americas 2025 (Cloud9 main team) is 1 Hz, whereas Game Changers (Cloud9 GC) is 5 Hz. Instead of hiding main-team matches, TELLS badges 1 Hz share openly.

---

## 2:50 Public YouTube Demo Video Script (`?demo=1`, no Riot art/music)

| Time | Visual | Voiceover |
|---|---|---|
| **0:00–0:15** | Open `TELLS` (`?demo=1&tab=utility`) on Haven | "Coaches spend hours scrubbing VODs to find where a Sentinel actually puts their tripwires. TELLS turns 856 pro matches into visual, evidenced scouting — no chatbot." |
| **0:15–0:45** | Open `/method` → scroll `RayDiagram` + `ValidationChart` + `PIWinRateChart` | "GRID tells us where an ability was *cast*, not where it *landed*. So we built maps from 4 million footsteps, marched aim rays to walls, and trained 5-fold game-grouped throw models on 18,473 damage events — cutting error up to 78% with up to 82.5% exact zone match." |
| **0:45–1:30** | Back to Haven `utility` → toggle `Sentinel (8)` / `Thrown (7)`, filter `Agent`, `Patch`, `Composition`, zoom into **A Site** / **C Site** | "Coaches filter by opponent, map, side, agent, composition, patch, player, and round time — and zoom right into chokepoints. Every number shows exact `k/n` evidence and a future-match backtest chip — like `Held 85% later`." |
| **1:30–2:00** | Click `Tells` tab → hover Tell card → briefly show judge-login gate pill (or cut to blurred/authorized local replay clip note) | "Early cast cues predict the plant site, ranked by 90% Wilson lower bound so 13/14 beats 3/3. Behind the judge login, coaches can open event-based 2D replays of each Tell round." |
| **2:00–2:20** | Click `Operator profile` → point out `0–20 s` vs `20–40 s` and aggressive vs passive | "The Operator profiler breaks down buy share by economy, primary holder, 0–20 s vs 20–40 s aggressive angles, and opening duels." |
| **2:20–2:38** | Click `Match Prep` → click `Export Match Prep (PDF / Print)` + quick flash of `Cloud9 GC` Self-Scout | "Switch to Match Prep for a one-click PDF dossier with ATK/DEF win rates, Anti-strat cards, and Cloud9's own Predictability Index — because the most predictable attacking quartile loses 4.7 percentage points of round win rate." |
| **2:38–2:50** | Show IntelliJ IDEA + Database tool DuckDB + JetBrains Air + `AI_SHOWCASE.md` + GitHub MIT repo | "Built with IntelliJ IDEA, DuckDB Database tools, Junie, JetBrains Air, and Qodana CI. MIT-licensed and zero raw data redistributed — check the repo and `AI_SHOWCASE.md`." |
