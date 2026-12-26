# Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Devpost Submission Pack

Copy-paste-ready Devpost submission text + shipped **2:37 YouTube demo video** metadata & timeline for **TELLS** (Category 1 + Bonus: Best AI-Powered Workflow Story).

---

## Metadata

- **Project title:** `TELLS`
- **Tagline:** `See the habit before the round starts — visual VALORANT scouting backed by validated landing models.`
- **Category:** **Category 1 — VALORANT / Game Changers: Tactical Scouting, Utility Placement & Operator Profiler**
- **Bonus category:** **Best AI-Powered Workflow Story** *(link `https://github.com/kabirrajsingh/tells/blob/main/AI_SHOWCASE.md`)*
- **Demo video (YouTube):** **`https://youtu.be/XMIl3wAKX8c`** (`2:37`, English SRT published, currently **Unlisted**) — *Reminder: Flip Unlisted → Public before final Devpost submit.* (Optional v4 re-recording cue sheet, 2:45: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).)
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
- **Maps drawn from footsteps:** About 4 million player positions plotted on a 50 cm grid across all 12 maps, with no Riot art. Official descriptive VALORANT callouts match automatically to site and zone centroids.
- **Modeled utility landings (260,661 casts, 15 abilities):**
  - 8 Sentinel placeables: Cypher Trapwire (8 m wall ray) & Spycam, Killjoy Alarm bot, Turret & Nanoswarm, Vyse Shear & Razorvine, and Chamber Trademark.
  - 7 thrown/stall utilities: Snake Bite, Incendiary, Hot Hands, Paint Shells, FRAG/ment, Mosh Pit, and Shock Bolt.
  - Filters and overlays: All 9/9 spec filters live (plus utility category and Won/Lost round outcome): opponent, map, side, agent, ability, player, patch, team composition, and round-time window. Coaches also get click-zone cross-filtering with Zone WR impact (`Δ WR with vs without`, shareable via `?zone=<id>`), a round-time distribution profile (`Buy` / `0–20 s` / `20–40 s` / `40 s+`), a `By ability` win-rate breakdown (`WR (w/r)`), a per-zone win-rate overlay, an aggregate-only heatmap toggle with a below-frame density legend on `MapCanvas` (zero spawn overlap at any width), mouse or keyboard zoom and pan (`+`/`−`/`0`), `UtilityPanel`'s redaction-safe **`Copy utility brief`** button (`?demo=1` safe — completing full **5/5 tab** 1-click brief export parity), and a tactical map PNG export (`PNG` button on `MapCanvas` zoom controls: downloads a labeled dark-banner PNG with title, subtitle, dedicated heatmap footer legend strip, `TELLS` mark, and `?demo=1`-safe filename `tells-<team>-<map>-<tab>-<side>.png`).
- **Ground-truth validation (18,473 held-out damage events):**
  - Trapwire 8 m wall ray (`n=775`, 449 games): **4.60 m** median error (**−36.5%** vs 7.2 m caster baseline; **82.5%** exact zone match).
  - 9 throw-modelled abilities (7 thrown/stall + Nanoswarm & Razorvine; 5-fold CV grouped by `game_id`): **4.51–7.13 m** median error (**−68.4% to −77.9%** vs 19.9–26.1 m baseline; **62.7%–82.0%** exact zone match).
  - `/method` publishes geometric plausibility across all 15 abilities (`260,661` casts), stacked error-distribution bins, and full 39-tournament coverage.
- **Operator Profiler:** Shows buy share by team buy (eco/half/full), primary holders, 0–20 s vs 20–40 s first sightings, and a clickable `0–20 s → 20–40 s` presence and rotation summary. It also splits aggressive vs passive play (>75th percentile forwardness), surfaces an `Opening duels` summary tile plus a `Kill timing` mini-bar profile (`0–20 s`, `20–40 s`, `40 s+`, median kill time), maps kills with toggles for `0–20 s` / `20–40 s` windows, Aggressive/Passive, Kill, and Sighting heatmaps, and includes `OperatorPanel`'s redaction-safe **`Copy Op brief`** button (`?demo=1` safe).
- **Tells and 2D round replay:** Early cast cues (−3 s to 15 s) predict plant sites and rank by 90% Wilson lower bound. A target-site filter (`All / A / B / C`) syncs map arrows and the list, Tell bars and map tooltips show base-rate lift (`+pp vs usual`, `+pp`), and a `Copy IGL callouts` button copies a plain-text Slack/Discord summary (`?demo=1` redaction-safe, live-region status). One click jumps to the cue or plant in the `RoundReplay` modal (focus trap, `Space`/`←`/`→`/`C`/`P`/`R`/`Esc` shortcuts, **`Save frame PNG`** dark-banner export, and `placeReplayLabels` collision avoidance). Real match replays stay behind the judge login; `?demo=1` plays a synthetic 2D demo preview with zero raw GRID data.
- **Chronological backtest:** Every placeable hotspot and attack tell found on an early half of matches is tested on unseen future matches.
  - Placeable hotspots (`887` patterns): **38.1%** held in later matches (`10,397 / 27,312`, ~6.8× lift over uniform 1/18 zones).
  - Attack tells (`980` patterns): **49.3%** held in later matches (`2,979 / 6,048`).
- **Predictability Index and Cloud9 self-scout:** Scores 1,434 team-map-side profiles (≥20 rounds) from 0 to 100 with Miller–Madow entropy, alongside map/side percentiles, an `Across maps` win-rate (`WR`) column, a `MapPIChart` SVG (PI vs WR across maps), and `PredictPanel`'s redaction-safe **`Copy PI brief`** button (plain-text Defence/Attack PI, percentiles, and top habits; `?demo=1` safe, live-region status). On attack, the least predictable quartile wins **55.5%** vs **50.8%** for the most predictable (+4.7 pp, `r = −0.091`). On defence, structure alone holds until anti-stratted (**50.3%** vs **48.5%**).
- **Anti-strat cards and Match Prep Dossier:** Compares attacker win rate hitting vs avoiding heavily trapped sites and surfaces the top clearing or info utility in won rounds. Includes an any-team Head-to-Head comparison dropdown (defaulting to Cloud9 GC / Cloud9; shareable via `?cmp=<teamId>` or `?cmp=off`), an interactive diverging **`H2HEdgeChart`** SVG inside `PrepDossier` (clickable bars jumping straight into scouting that map, dashed `±8 pp` `PICK`/`BAN` thresholds, dimmed `<15 rds`, print-friendly light theme), a BO3 Veto lean summary (`PICK`/`BAN` veto badges and WR edge), an Interactive BO3 Veto Simulator (7-step VCT/GC sequence `Ban 1 → Ban 2 → Pick 1 → Pick 2 → Ban 3 → Ban 4 → Decider`, 1-click `Auto-suggest BO3`, start-side guidance from ATK vs DEF WR splits, clickable `Series maps` / veto-slot drill-down, shareable `?veto=sunset,lotus,...` custom and `?veto=auto` deep-links), sortable tables, Core Agents per map, high-contrast `Export Match Prep (PDF / Print)` and `Copy Markdown Brief` (both including the veto plan), formula-safe **`Export CSV`** (OWASP formula-injection guard, `?demo=1`-safe RFC 4180 CSV download), and a top-bar `Copy link` button.

### How we built it (and JetBrains tools)
- **Pipeline:** Python, DuckDB, NumPy, and PyArrow over 856 matches and 42,568 rounds (`ingest → prepare → geometry → landings → analyze`).
- **Frontend:** Next.js 16 static export using React 19, TypeScript, Canvas 2D, and SVG, with pure helpers in `web/lib/callouts.ts`, `web/lib/exportMap.ts`, `web/lib/prep.ts`, `web/lib/scouting.ts`, `web/lib/shortcuts.ts`, `web/lib/urlState.ts`, and `web/lib/veto.ts`. Keyboard and accessibility support covers coach keyboard shortcuts (`1`–`5` tabs, `D` demo names toggle, `?` shortcuts dialog with Escape/focus restore), WAI-ARIA tablist navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), map zoom (`+`/`−`/`0`), `prefers-reduced-motion`, a skip link, a live status region, and a focus-trapped `RoundReplay` modal with arrow-key scrubbing.
- **Hosting and auth:** Cloudflare Pages Functions (`web/functions/_middleware.ts`) enforces fail-closed HTTP Basic Auth with 7 hardened security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`) and distinct `Cache-Control` (`no-store` on `401`, `private, no-store` on `200`), paired with `web/public/robots.txt` (`Disallow: /`).
- **JetBrains ecosystem:** IntelliJ IDEA Ultimate (`.idea/`, 9 `.run/` configs including `Web: unit tests`, `Web: Chrome CDP smoke`, and `Data safety check`) holds the unified Python and TypeScript workspace, Database tools / DataGrip runs `pipeline/queries/` against `data/tells.duckdb`, `.junie/guidelines.md` sets Junie guidelines, and JetBrains Air is installed locally (`/Applications/Air.app`) for workflow capture; `AI_SHOWCASE.md` candidly documents every coding session by agent. CI (`.github/workflows/qodana.yml`) runs Qodana, `21` synthetic Python unit tests, `140` automated web tests across `12` files / `27` suites (`callouts.test.mjs`, `data.test.mjs`, `demoReplay.test.mjs`, `exportMap.test.mjs`, `format.test.mjs`, `heat.test.mjs`, fail-closed `middleware.test.mjs`, `prep.test.mjs`, `scouting.test.mjs`, `shortcuts.test.mjs`, `urlState.test.mjs`, `veto.test.mjs`), and the data-safety gate; locally, `cd web && npm run smoke` (`web/scripts/smoke-cdp.mjs`; requires local `web/public/data/` + `npm run build`) runs a zero-dep headless Chrome CDP E2E check across 10 views + 9 interactive/resilience flows, incl. Copy utility brief, Copy Op brief, Copy PI brief, Map PNG export, Replay Save frame PNG, keyboard shortcuts, CSV export & Cloud9 self-scout quick-switch + `1 Hz` badge, with live CSP enforced + `?demo=1` privacy guard (incl. `document.title` privacy check). The local `QDPY-263.9295` report (`docs/img/qodana-report.png`) shows **0 Critical, 0 High, 0 Moderate** across 115 inspections. Full session log: `AI_SHOWCASE.md`.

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
