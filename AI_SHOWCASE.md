# AI Showcase: building TELLS with AI agents

A running log of how TELLS is built with AI coding agents and JetBrains tools: prompts, agent sessions, what failed, and what got caught. This file **is** the **Best AI-Powered Workflow Story** bonus entry. There is no bonus video.

> **Rule for every session from here on:** run the agents (Claude, Junie) **inside JetBrains Air** or IntelliJ IDEA, and log each session here with a few screenshots. Screen recording is optional; the rules don't require it. The bonus is judged only on visible use of JetBrains IDEs, Junie or Air.

---

## Session 1 · 27 Nov 2026 · "work till the first version is ready"

**Agent:** Claude Code (Opus 5.5), running as an autonomous goal (`/goal work till i have the first version ready`).
**Where:** a terminal session, *not* yet inside JetBrains Air. Session 2 onwards runs inside Air.
**Starting point:** `PLAN.md` / `IDEAS.md` and no code at all.
**End state:** a working end-to-end v1: pipeline, map view, four tabs, insight cards, a Method page and unit tests.

### What the agent did, in order

1. **Read the plan and the data licence before touching data.** It downloaded only the starter repo's README, LICENSE and AGENTS.md first. Licence §4(c) requires the "don't train / don't retain" option in any AI tool that sees the data. The agent can't verify account settings, so it set itself a rule: **only print schema (key names, types, counts) and aggregates, never raw event values.** All schema discovery went through two small profilers that print key paths and value types only.
2. **Got the data next to the repo, never inside it.** The sparse git clone failed twice (`fetch-pack: invalid index-pack output`, early EOF on a 1.4 GB pack). The agent switched to a resumable per-file `curl` download (857 feeds + 856 supplements) and verified every file with `zstd -t`.
3. **Mapped the schema without reading data.** Key finding: damage and kill events carry *both* players' 2D positions plus the damage source (weapon or ability ID). Spike 5 of the plan ("do damage events carry the ability ID and victim position?") answered **yes**, so the throw model can come back later.
4. **Wrote the ingest** (`pipeline/tells/ingest.py`). It streams every feed, tracks rounds and freeze-end snapshots, drops rolled-back games, and joins the 1.5M supplement casts.
5. **Hit a resource wall and rerouted.** The Mac was at load average ~300 from other jobs, and ingest crawled (~1.5 h ETA). The agent checked the Linux PC (load 1, 24 threads) and copied the data there over LAN. It also fixed a Python 3.12 incompatibility on the way (`zstandard.open(...,"rb")` can't iterate lines; wrapped it in `io.BufferedReader`). **Full ingest: 112 s.** Results: 2,081 maps, 42.6k rounds, 1.51M casts, 1.14M damage events, 298k kills.
6. **Drew the maps from footsteps.** Occupancy grids at 50 cm. The first render showed Haven as 586 m wide, because a stray cluster of off-map samples stretched the bounds. Fix: a flood fill keeps only the largest connected blob. The maps now read clearly; Lotus shows its three sites.
7. **Estimated placeable landings** (aim-ray marching), then checked them with aggregate statistics rather than trust. Trapwires are placed standing still (median speed ≈ 0.1 m/s) with a level aim, which supports the 2D wall-ray model. After raising the range to 25 m, 91% of trapwire rays reach a wall. Floor-placed utility is aimed almost level, so its 8 m cap often decides the distance. That limit is **stated on the Method page** rather than hidden.
8. **Built the analysis layer.** Operator profiler (0–20 s vs 20–40 s, aggressive vs passive, buy type, opening duels), attack tells (early cue → plant site, Wilson-ranked), the Predictability Index (Miller–Madow entropy, percentile against 968 team-map profiles), self-scout cards, and placeable hotspot cards.
9. **Built the Next.js 16 static app.** The agent read the bundled Next 16 docs (`node_modules/next/dist/docs`) before configuring `output: "export"`. npm failed once with `ECONNRESET` while a parallel session was also installing, so it retried with backoff and dropped ESLint from the tree.
10. **Looked at its own output.** Headless-Chrome screenshots of every tab (in demo mode, so only anonymised names) caught two real bugs that type checks and tests could not:
    - **Spawns were wrong.** Defenders walk onto site during the buy phase, so freeze-end positions put "Defender spawn" next to a site. Fix: record positions at round start and take the densest 4 m block.
    - **Placeable hotspot cards were missing.** GRID agent names are lowercase (`cypher`), so the agent filter matched nothing. Fix: case-insensitive matching.
11. **Unit tests on synthetic maps** (no data in tests): ray marching, the trapwire span, floor pitch and cap, the outlier-blob filter, Wilson ranking, entropy and Predictability. 7/7 pass.

### Numbers from the session

| Step | Result |
|---|---|
| Data downloaded | 1,713 files, ~1 GB compressed |
| Full ingest (Linux PC, 22 workers) | 112 s |
| Analysis + export | ~75 s |
| Placeable landings estimated | 90,675 |
| Teams profiled | 160 |
| Bugs caught by looking at screenshots | 2 (spawn placement, agent-name case) |

### Follow-up in the same session: JetBrains project set-up (roadmap item 1)

- Planning: the agent reviewed v1 against the five judging criteria and proposed a ranked roadmap (now in `PLAN.md`). Kabir decided: TELLS to feature-complete first, then a data-free Category 3 game.
- Added shared run configurations (`.run/`: ingest, prepare, analyze, tests, web dev, web build) and Junie project guidelines (`.junie/guidelines.md`).
- Added Qodana for the pipeline (`qodana.yaml`) plus a CI workflow. It also runs the unit tests and the data-safety check.
- Added four saved SQL queries for the IDE's Database tool window (`pipeline/queries/`). All four were checked against the local DuckDB.
- The machine has IntelliJ IDEA 2026.2 installed (no separate PyCharm, WebStorm or DataGrip). IDEA Ultimate covers all three, so the README names IDEA. **JetBrains Air still needs installing.**

### Next sessions (inside Air)

- An Air agent adding real callout JSONs from `/label`, composition filter, and Cloudflare Pages live deploy verification.
- DataGrip on `data/tells.duckdb`: live SQL scouting screenshots (Operator buy type, trapwire 8 m validation).

---

## Session 2a · 23 Dec 2026 · Empirical validation, Match Prep Dossier & 2D replay sprint

**Agent:** Antigravity (terminal/editor session, *not* inside JetBrains Air — recorded candidly so only Air/IDEA sessions are credited as JetBrains use).
**Goal:** Turn TELLS v1 from a strong prototype into an empirically validated, match-day scouting product informed by pro VALORANT coaching priorities.

### Empirical catches & upgrades

1. **Trapwire range bug caught against damage ground truth:** Matching 775 real `trapwire` damage events (`damage_r`) against ray-marched segments revealed the initial 25 m ray over-shot corridors (`5.54 m` median, `10.22 m` p75). Tightening `trapwire` `max_range` to **8 m** dropped error to **4.60 m median / 6.97 m p75 (−36.5% vs caster-pos baseline, 82.5% exact zone match)**.
2. **Standardized ridge throw model across 9 thrown abilities (`17,698` matched casts, 5-fold CV grouped by `game_id`):** An unstandardized ridge penalty (`λ=2.0`) under-weighted `dz²` and `dz³` (caught by a synthetic ballistic unit test: `1.47 m` → `<1.2 m`). Switching to feature-standardized ridge regression with `wall_distance` achieved **4.51–7.13 m median error (−68.4% to −77.9% vs baseline)** and **62.7%–82.0% exact zone match** (best: `FRAG/ment` 4.51 m / 82.0% zone, `Hot Hands` 4.52 m / 81.2% zone). Total modeled landings jumped **90,675 → 260,661** across **15 abilities** (all 8 Sentinel placeables + 7 thrown utilities).
3. **Predictability Index vs. round win rate tested honestly (`1,434` profiles, ≥20 rounds):**
   - **Attack (`n=716`, `r = −0.091`):** Q1 least predictable wins **55.5%** vs Q4 most predictable **50.8%** (**+4.7 pp**).
   - **Defence (`n=718`, `r = −0.014`):** Q1 **50.3%** vs Q4 **48.5%** (`+1.8 pp` — structure alone holds until anti-stratted).
4. **Chronological backtest (early half → unseen later matches):** Placeable hotspots (`887` patterns) held **10,397/27,312 (38.1%)** in future matches (~6.8× lift over uniform 1/18 zones); attack tells (`980` patterns) held **2,979/6,048 (49.3%)**.
5. **Product features added:** Anti-strat cards (hit vs avoid WR + top clearing utility), event-based **2D Tell Round Replay** modal (strictly locked behind judge login; disabled in `?demo=1`), printable **Match Prep Dossier** (`tab=prep` + `@media print`), **Agent & Patch filters**, dev-only **Callout Labeller** (`/label`), and fail-closed Cloudflare Pages **HTTP Basic Auth middleware** (`web/functions/_middleware.ts`).
6. **Tests & runtime fix:** Added 5 synthetic unit tests (`12/12` passing in `make test`). Fixed a `numpy.int64` DuckDB bind error in `build_round_replay` discovered on the Linux PC run (`133 s` total, `32 MB` JSON across 160 teams and 12 maps).
7. **Deadline typo fixed:** Official deadline `12 Jan 2027 11:00 AM PT` is **`13 Jan 2027 00:30 AM IST`** (not 12 Jan).

### Next session (Session 2b — real callouts, composition filter, zoom/pan & JetBrains setup)

**Session 2b · 23 Dec 2026**
- **Built (`Antigravity` session — recorded candidly):**
  - Added [`build_callouts.py`](pipeline/tells/build_callouts.py) matching all **12/12 maps** to official descriptive VALORANT callout names (no Riot art/icons) — turning `"Mid Approach (south)"` → **`C Door`**, `"West Site"` → **`C Site`**, etc. C9 GC's signature tell now reads: *"Omen uses dark cover from C Door in the first 15 s → C 93% (13/14; usually 41%) — **Held 88% later (7/8)**."*
  - Added **Composition filter** (completing 9/9 spec filters) and smooth **MapCanvas zoom (`1×–3.5×`) & drag-pan**.
  - Verified `13/13` unit tests, `make web`, `make check-data-safety`, and fresh `?demo=1` QA screenshots.
  - Wrote [`DEVPOST_SUBMISSION.md`](DEVPOST_SUBMISSION.md) (complete Devpost story + 2:50 YouTube demo script).
- **JetBrains tooling installed & launched:**
  - Installed **JetBrains Air (`262.834.70`)** at `/Applications/Air.app` via `brew install --cask jetbrains-air`.
  - Added committable [`.idea/dataSources.xml`](.idea/dataSources.xml) pointing IntelliJ Database tools to `$PROJECT_DIR$/data/tells.duckdb` (ephemeral IDE state excluded in `.gitignore`).
  - Opened `cloud9-jetbrains/` in both **IntelliJ IDEA** and **JetBrains Air** so live SQL exploration and IDE workflows run directly inside JetBrains.

---

## Session 3 · 23 Dec 2026 · Cloudflare Pages judge-login deploy, SQL check & CI verification

**Agent:** Antigravity (CLI verification session — recorded candidly; not credited as an Air/IDEA agent run).
- **Cloudflare Pages fail-closed deployment:** Deployed `web/out` + `web/functions/_middleware.ts` to **`https://tells-c9.pages.dev/`** with encrypted `JUDGE_USER` / `JUDGE_PASS` secrets (zero credentials in git). Verified:
  - Unauthenticated `/` and `/data/index.json` and `/data/teams/3429.json` → **HTTP `401`** (`WWW-Authenticate: Basic realm="TELLS Judge Login", charset="UTF-8"`).
  - Authenticated `/?demo=1`, `/data/index.json`, and `/data/teams/3429.json` → **HTTP `200`** with `Cache-Control: private, no-store`.
- **Database queries verified:** All 4 saved DuckDB queries in `pipeline/queries/` ran cleanly against local `data/tells.duckdb` (`01_coverage.sql`: 39 rows, `02_operator_by_buy.sql`: 48 rows, `03_placeable_hotspots.sql`: 30 rows, `04_trapwire_plausibility.sql`: 4 rows).
- **GitHub Actions Qodana CI:** Workflow passing (`✓`) on `https://github.com/kabirrajsingh/tells/actions` (`docs/img/qodana-ci.png`).
- **Desktop screenshots note:** macOS Screen Recording TCC blocked automated `sck_record`/`screencapture` of the open IntelliJ IDEA and JetBrains Air windows (`-3801`), so no IDE screenshots were faked; manual `Cmd+Shift+4` captures can be dropped into `docs/img/` anytime.

---

## Session 4 · 25 Dec 2026 · Synthetic 2D demo replay, local Qodana Docker report & CI hardening

**Agent:** Antigravity (CLI session — recorded candidly; not credited as a JetBrains Air run).
- **Synthetic, licence-safe 2D demo replay (`?demo=1`):** Added [`web/lib/demoReplay.ts`](web/lib/demoReplay.ts) generating a deterministic Haven/map-agnostic tactical execute (`pos`, `cue`, `cast`, `kill`, `plant`) interpolated strictly between public aggregate map coordinates (`spawns`, `zones`, `sites`) with **zero raw GRID data**. Updated [`RoundReplay.tsx`](web/components/RoundReplay.tsx), [`Panels.tsx`](web/components/Panels.tsx), and [`page.tsx`](web/app/page.tsx) so `?demo=1` offers an active `Watch 2D demo replay` button with a clear `"Synthetic demo preview · judge login unlocks real match replays"` badge while keeping real per-round replays strictly behind the judge login.
- **Local Qodana Docker inspection report (real output):** Ran `jetbrains/qodana-python-community:2026.3 --save-report` (`QDPY-263.9295`, `qodana.recommended`) locally against `pipeline/`. Results: **115 inspections, 34 problems detected** (**2 High**: unused imports; **32 Moderate**: 14 PEP 8 naming convention violations, 7 unused parameters, 4 protected-member accesses, 4 outer-scope shadows, 3 classes without `__init__`). Screenshot captured from the live generated HTML report: [`docs/img/qodana-report.png`](docs/img/qodana-report.png).
- **CI TypeScript strict check (`web-checks`):** Confirmed `jetbrains/qodana-js` requires a paid Ultimate / Ultimate Plus license (not available in Community mode), so `.github/workflows/qodana.yml` keeps `qodana-python-community:2026.3` for Python and adds a `web-checks` job running `npm ci && npx tsc --noEmit && npm run build`. Updated [`qodana.yaml`](qodana.yaml) comment honestly and gitignored `web/.wrangler/` and `.qodana-report/`.
- **Live DuckDB SQL & test verification:** All 4 saved scouting queries in `pipeline/queries/` ran cleanly against local `data/tells.duckdb` (`01_coverage.sql`: 39 rows, `02_operator_by_buy.sql`: 48 rows, `03_placeable_hotspots.sql`: 30 rows, `04_trapwire_plausibility.sql`: 4 rows). Unit tests: `13/13` passing (`make test`). `npx tsc --noEmit`, `npm run build`, and `make check-data-safety` all passed.
- **Optional manual JetBrains Air step (before 12 Jan 2027):**
  - Open `cloud9-jetbrains/` in `/Applications/Air.app`, run one short real Air agent task, and save 1–2 manual `Cmd+Shift+4` screenshots into `docs/img/`.
  - Append that session candidly here as Session 5 (never fabricate IDE/Air screenshots or sessions).
- **Qodana High fixes verified (`2 High → 0 High`, 25 Dec 2026):** Fixed both `PyUnusedImportsInspection` High findings (`pipeline/tells/ingest.py`: unified `open_zst()` with `zstd = None` fallback; `pipeline/tests/test_landings.py`: removed unused `CELL_CM`). Re-ran `make test` (`13 passed`), `make check-data-safety` (`OK: no data files tracked`), and local Docker `jetbrains/qodana-python-community:2026.3 --save-report`: **`0` Critical, `0` High, `32` Moderate** (32 total, down from 34). Updated [`docs/img/qodana-report.png`](docs/img/qodana-report.png).
- **Qodana Moderate cleanup & expanded tests (`32 Moderate → 0`, 25 Dec 2026):** Cleaned all 32 Moderate findings (`PyPep8NamingInspection`: 14, `PyUnusedParameterInspection`: 7, `PyShadowingNamesInspection`: 4, `PyProtectedMemberInspection`: 4, `PyClassHasNoInitInspection`: 3) across `pipeline/tells/{analyze,build_callouts,geometry,landings}.py` and `pipeline/tests/{test_geometry,test_landings}.py` with zero `# noqa` suppressions (explicit `__init__` on `Occupancy`, `Zones`, `ThrowModel`; lowercase variable names; dropped unused parameters; renamed shadowed lambda args; made tested helpers `distance_to_wall`, `fit_ridge`, `error_bins`, and `dedupe_zone_names` public). Re-ran local Docker `jetbrains/qodana-python-community:2026.3 --save-report` (`QDPY-263.9295`, 115 inspections): **`0` Critical, `0` High, `0` Moderate (`0` total, down from `34` → `32` → `0`)**; refreshed [`docs/img/qodana-report.png`](docs/img/qodana-report.png). Added 8 synthetic unit tests in [`pipeline/tests/test_callouts_and_landings.py`](pipeline/tests/test_callouts_and_landings.py) (`21` passed in `make test`, zero GRID data) and zero-dependency [`web/tests/demoReplay.test.mjs`](web/tests/demoReplay.test.mjs) verifying `buildSyntheticDemoReplay` (113 bounded walkable events, 1 `cue`, 1 `plant`, `"Synthetic Demo"` label, deterministic, zero raw GRID keys). Verified `npx tsc --noEmit`, `npm run build`, and `make check-data-safety` (`OK: no data files tracked`).

### Session 4b · 25 Dec 2026 · Adversarial UX, analytics, web tests & visual QA polish

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Bugs caught & fixed:**
  - **Duplicate-agent collision in synthetic replay (`web/lib/demoReplay.ts`):** When a tell's `cueAgent` was already in the hardcoded attacker lineup (e.g. Jett/Sova), two players shared the same `(side, agent)` key in `RoundReplay`'s `lastPosByAgent` map. Fixed by normalizing `cueAgent` and drawing 4 distinct supporting agents from a 6-agent pool, locked in with `assertNoDuplicateTracks` in `web/tests/demoReplay.test.mjs`.
  - **Sticky rejected-promise caching (`web/lib/data.ts`):** Evicts rejected promises from `cache` and `decoded` so transient fetch errors are retryable.
  - **Mobile CSS grid overflow (`web/app/globals.css`):** Headless Chrome QA caught `.stage { grid-template-columns: 1fr; }` refusing to shrink below the canvas width on narrow viewports (clipping Haven's `A Site`). Fixed with `minmax(0, 1fr)` plus `max-width: 100%` on `.map-wrap` / `.map-stage` / canvas and re-verified clean.
  - **Tab ↔ side sync & stale copy:** Fixed default `side` when jumping to Tells (`attack`) vs Operator (`defence`, `"Both"` disabled), added `URLSearchParams` sync (`history.replaceState`) preserving `?demo=1`, and updated `/method` and `DEVPOST_SUBMISSION.md` to match the live synthetic 2D demo preview.
- **Judge UX & analytics depth:**
  - **MapCanvas & Utility:** Directional Tell arrows with dimmed non-focused trajectories, aim-ray origin dots, `Heatmap`/`Landings` layer toggles, dark text halos, pan clamping + dblclick zoom reset, `Won`/`Lost` round outcome filter, `Filtered sample` + per-zone win-rate overlays, `Cloud9 GC` / `Top Opponent` 1-click switcher, `Reset filters`, `Clear focus`, and Insight Card category filter pills.
  - **Match Prep Dossier:** Sortable Map Pool table with color-coded WR highlights, Core Agents pick-rate chips per map, and 1-click `Copy Markdown Brief` (respecting `?demo=1`).
  - **2D Replay (`RoundReplay.tsx`):** Responsive mobile canvas sizing, flipped haloed labels, 1-click `Jump to Cue` / `Jump to Plant` controls, timeline cue/plant markers, optional `?rt=<sec>` deep-link frame, and refreshed [`docs/img/replay-demo.png`](docs/img/replay-demo.png) showing Cloud9 GC's Lotus Omen tell execute (`t = +31s`, `?demo=1`).
  - **Method page (`/method`):** Added stacked `ErrorBinsChart` SVG (`0–3 m` through `10 m+`), **Geometric Plausibility Summary** for all 15 abilities (`260,661` casts), and **Dataset & Tournament Coverage** (3-box summary + expandable 39-event table).
- **Automated web test suite & CI:** Added zero-dependency [`web/tests/middleware.test.mjs`](web/tests/middleware.test.mjs) (fail-closed HTTP Basic Auth, `Cache-Control: private, no-store`) and [`web/tests/format.test.mjs`](web/tests/format.test.mjs) (`?demo=1` anonymisation), wired `npm test` + `npm run typecheck` into `web/package.json`, `.github/workflows/qodana.yml`, and [`.run/web_tests.run.xml`](.run/web_tests.run.xml).
- **Screenshots refreshed (`?demo=1`):** Updated `utility.png`, `operator.png`, `tells.png`, `self-scout.png`, `prep.png`, `method.png`, and added `replay-demo.png` under `docs/img/`.
- **Verification:** `make test` (`21 passed`), `make check-data-safety` (`OK: no data files tracked`), `cd web && npm test` (`7/7 passed`), `npm run typecheck` (exit 0), `npm run build` (`5/5` static routes).

### Session 4c · 25 Dec 2026 · Head-to-Head Match Prep, Operator layers, security headers & print PDF QA

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Security hardening & metadata:** Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow` to both `401` and authenticated `200` responses in [`web/functions/_middleware.ts`](web/functions/_middleware.ts) (verified in `middleware.test.mjs`), added `robots: { index: false, follow: false }` in [`web/app/layout.tsx`](web/app/layout.tsx), and created an original geometric favicon [`web/app/icon.svg`](web/app/icon.svg).
- **Head-to-Head Match Prep & print PDF polish:** Added lazy-loaded `Compare vs:` comparison (`Cloud9 GC`, `Cloud9`, or top C9 GC opponents when self-scouting) in [`PrepDossier.tsx`](web/components/PrepDossier.tsx) with a Pick/Ban veto strip (`Shared maps`, `Best edge`, `Toughest`), sortable `Δ` column (`+pp`/`−pp`, exact `k/n` for both teams), Markdown export support, print date metadata, and high-contrast `@media print` ink-on-white styles (verified via headless Chrome `--print-to-pdf`, 4 crisp pages).
- **Operator layer filters & Predictability WR:** Added `0–20 s` / `20–40 s` sighting window chips, `All`/`Aggressive`/`Passive` positioning filter, `Operator kills (×)` and `Sighting heatmap` layer toggles, and `n = X sightings · Y kills` evidence pill in [`page.tsx`](web/app/page.tsx). Added `WR` column and active habit focus in [`Panels.tsx`](web/components/Panels.tsx) `PredictPanel`.
- **Callout Labeller & tests:** Added `?demo=1` link preservation, dark text halos (offsetting zone labels below site circles to avoid overlap), responsive canvas sizing, `Reset (N edits)`, and validated `Import JSON` in [`web/app/label/page.tsx`](web/app/label/page.tsx). Added [`web/tests/heat.test.mjs`](web/tests/heat.test.mjs) (`11/11` web tests passing across 4 suites).
- **Screenshots refreshed (`?demo=1`):** Updated `prep.png`, `operator.png`, `self-scout.png`, and `qodana-ci.png` (showing 6/6 consecutive green GitHub Actions runs).

### Session 4d · 25 Dec 2026 · Tactical lift visuals, WAI-ARIA a11y, pure prep helpers & repo metadata

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Visual tactical depth (`web/components/Panels.tsx`, `web/app/globals.css`):**
  - Added gold vertical base-rate tick markers on Tell `KBar` tracks + `+pp vs usual` lift pills (`TellsPanel`).
  - Added 4-phase **Timing profile** mini-bars (`Buy`, `0–20 s`, `20–40 s`, `40 s+`) to `UtilityPanel`.
  - Added interactive inline SVG **`MapPIChart`** scatter plot above `Across maps` in `PredictPanel` (clickable dots plotting PI vs WR with active/extreme map labels and `<title>` tooltips).
- **WAI-ARIA keyboard & focus polish (`page.tsx`, `RoundReplay.tsx`):** Added skip link (`#main-workspace`), roving `tabIndex` arrow-key tablist navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), polite live status region (safe under `?demo=1`), `Tab`/`Shift+Tab` focus trap inside `RoundReplay`, and `ArrowLeft`/`ArrowRight` timeline scrubbing (`±2 s`).
- **Pure helpers & test coverage (`web/lib/prep.ts`, `web/tests/prep.test.mjs`):** Extracted Match Prep WR/delta/sort/H2H/Markdown logic into pure `web/lib/prep.ts` with 6 unit tests covering `edgePp`, `computeH2HSummary`, `sortMetric`, and `?demo=1` Markdown redaction (`17/17` web tests passing across 5 suites).
- **Historical doc & GitHub metadata polish:** Added current Dec 2026 shipped-status banners to `PLAN.md` and `HANDOFF.md` (preserving 27 Nov history below), configured GitHub repo About homepage (`https://tells-c9.pages.dev/`) + topics, visually re-verified Callout Labeller zone-label offsets (`desktop-label-v3.png`), and refreshed `docs/img/{utility,tells,self-scout}.png`.

### Session 4e · 26 Dec 2026 · Scouting helpers, Operator rotation strip, Tell site filters & crawl defense

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Pure scouting analytics & tests (`web/lib/scouting.ts`, `web/tests/scouting.test.mjs`):** Extracted `summarizeUtilityByAbility` (per-round deduped win rates), `summarizeUtilityTiming`, `summarizeOperatorSide` (presence, duel WR, anchor/rotate zone shift), `tellLiftPp`, and `filterTellsBySite`, adding 13 new unit tests (`17 + 13 = 30` web tests passing across 6 suites).
- **UX & tactical depth:** Added per-ability `WR (w/r)` tags in `UtilityPanel`, `OP PRESENCE` + clickable `0–20 → 20–40 s` anchor/rotation summary strip in `OperatorPanel`, and `All / A / B / C` target-site filter chips syncing `TellsPanel` and map arrows (plus `+pp vs usual` lift inside map hover tooltips and resetting `tellSiteFilter` when picking Tell cards).
- **Defense-in-depth & accessibility:** Added `web/public/robots.txt` (`Disallow: /`), keyboard map zoom (`+`/`−`/`0`, preserving browser Ctrl/Cmd/Alt shortcuts) on `MapCanvas`, and `@media (prefers-reduced-motion: reduce)` support.
- **Screenshots refreshed (`?demo=1`):** Updated `utility.png`, `operator.png`, `tells.png`, and `qodana-ci.png` (showing 8/8 consecutive green GitHub Actions runs).

### Session 4f · 26 Dec 2026 · Laptop layout tiers, `?cat=thrown&rays=1`, callout integrity tests & docs polish

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Responsive laptop tiers (`web/app/globals.css`):** Replaced the single `1250px` breakpoint with `1460px`, `1340px` (2-column + multi-column card grid below), and `1040px` tiers so `1280×800` laptops give the map full breathing room instead of squeezing it into a narrow center column. Visually verified on `1280×800` and `1680×1050`.
- **Thrown/rays deep-link & showcase (`web/app/page.tsx`, `docs/img/thrown-rays.png`):** Added `?cat=thrown|placeable` and `?rays=1` URL parsing and history sync. Visually verified `Thrown (7)` + cast-to-landing aim rays (`Snake Bite` & `Shock Bolt`), plus Cloud9 main team `1 Hz` self-scout badge (`?team=79`), and added `docs/img/thrown-rays.png` to `README.md`.
- **Callout integrity suite (`web/tests/callouts.test.mjs`):** Automated validation across all 12 committed callout JSONs (exact map stems, 2/3 sites, exact zone keys `0–17`, zero stale compass placeholders, zero forbidden GRID keys). Total: **`34/34` web tests passing across 7 suites**.
- **Prose polish (`DEVPOST_SUBMISSION.md`, `README.md`, `web/README.md`):** Tightened run-on bullets into short, scannable human-readable sentences while preserving all 39 exact metrics, direct quotes, commands, and URLs.

### Session 4g · 26 Dec 2026 · Zero-contradiction audit fixes, BO3 veto badges, replay/canvas polish & print QA

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Replay & Match Prep BO3 veto pack (`web/lib/demoReplay.ts`, `web/components/RoundReplay.tsx`, `web/lib/prep.ts`, `web/components/PrepDossier.tsx`, `Makefile`):** Scaled synthetic attacker spread by `map.cell * 1.6` (keeping outer attackers ≥ 80 cm apart and walkable), normalized `"kay/o"` and hyphenated ability labels, removed duplicated agent/`Plant` prefixes, guarded canvas backing-store resizes, fixed row-boundary wall checks, reset playback from `MIN_T` when restarting at clip end, locked body scroll, and respected `prefers-reduced-motion`. Added `vetoTag` (`PICK` / `BAN` at ±8 pp when qualified, suppressed for low-sample maps), deterministic H2H tie-breaking, Markdown veto tags, `no-print` sort indicator, `"Loading comparison…"`, and `|^web/out/` in `Makefile` `check-data-safety`. Total: **`37/37` web tests passing across 7 suites**.
- **Map, panel, labeller & a11y fixes (`MapCanvas.tsx`, `Panels.tsx`, `page.tsx`, `label/page.tsx`, `globals.css`):** Excluded `hover` from canvas draw deps, guarded backing-store resizes, fixed wall row-boundary wrapping, attached non-passive wheel zoom, added Arrow-key panning (`±48 px`), hid Trapwire segments when points are off, fixed `KBar` zero-width and `predictability` card bar scaling, added Won/Lost denominators, toggleable Operator shift button, non-clickable `"No plant"`, side-filtered Predictability habits, forced Attack side on Tells, stale-map guards, preserved focus once on Match Prep map jump, full Player dropdown, `playerName()` tooltip redaction, ARIA `tabpanel`/`aria-controls`, Callout Labeller site-circle hit-testing + deferred `URL.revokeObjectURL`, and hid `.skip-link` and `.modal-backdrop` in `@media print` (caught during headless Chrome PDF inspection).
- **Doc alignment (`method/page.tsx`, `PLAN.md`, `HANDOFF.md`, `README.md`, `DEVPOST_SUBMISSION.md`, `web/README.md`, `AI_SHOWCASE.md`):** Fixed test-suite counts (`5 → 7`), Session 4e count (`11 → 13`), `X-Robots-Tag: noindex, nofollow`, Trapwire/Spycam ray ranges (`8 m` / `15 m`), verbatim C9 GC Lotus Omen quote, official callout status in `/method` §1, and `MapCanvas`/`Panels` notes.
- **Screenshots refreshed (`?demo=1`):** Updated `replay-demo.png`, `self-scout.png`, `prep.png`, `operator.png`, `tells.png`, and `qodana-ci.png` (showing 10/10 consecutive green GitHub Actions runs through `d50a765`), and verified the 4-page Match Prep print PDF has zero fixed-position UI leaks.

### Session 4h · 26 Dec 2026 · BO3 veto lean, any-team H2H, replay label placement, heatmap legend & IDE config sync

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **BO3 veto lean & any-team comparison (`web/lib/prep.ts`, `web/components/PrepDossier.tsx`, `web/app/page.tsx`, `web/tests/prep.test.mjs`):** Added `picks` (`pp ≥ 8`) and `bans` (`pp ≤ −8`) to `computeH2HSummary`, appended a `BO3 Veto lean (±8 pp, ≥15 rds)` bullet to Markdown briefs, added a 4th `BO3 Veto lean` summary card to `.prep-h2h-strip` (single 4-column row in `@media print`), and added an inline `Compare against any team` dropdown in Match Prep (preserving `?demo=1` redaction).
- **Replay label collision avoidance & heatmap legend (`web/lib/demoReplay.ts`, `web/components/RoundReplay.tsx`, `web/components/MapCanvas.tsx`, `web/app/globals.css`, `web/tests/demoReplay.test.mjs`):** Exported pure `placeReplayLabels` to push floating labels off player tokens and higher-priority labels (fixing `Jett tailwind` clipping at `t=+24 s`), painted labels on top of player tokens, honored `prefers-reduced-motion` when switching replay clips, and added a bottom-right `Low → High density` `.map-heat-legend` overlay (`no-print`).
- **Data loader tests & JetBrains config sync (`web/lib/data.ts`, `web/tests/data.test.mjs`, `.run/check_data_safety.run.xml`, `.junie/guidelines.md`):** Exported `clearDataCache()` and added the **8th** web test suite (`data.test.mjs`: in-flight dedup, HTTP 503/network retry eviction, and signed LE `Int16Array` `zoneGrid` decoding). Total: **`42/42` web tests passing across 8 suites**. Added the **8th** JetBrains run config (`Data safety check`), refreshed `.junie/guidelines.md`, and synced `PLAN.md`, `HANDOFF.md`, `README.md`, `web/README.md`, and `DEVPOST_SUBMISSION.md`.
- **Multi-viewport QA & screenshots refreshed (`?demo=1`):** Checked desktop (`1680×1050`), laptop (`1280×800`), mobile (`500×900`), `/method`, `/label`, and 4-page Match Prep print PDF (4 H2H cards fit cleanly on page 1). Updated `prep.png`, `utility.png`, `replay-demo.png`, `method.png`, and `qodana-ci.png` (showing 11/11 consecutive green GitHub Actions runs through `5345704`).

### Session 4i · 26 Dec 2026 · Shareable `?cmp=` deep-links, `urlState` test suite, `Copy link` & replay site-label obstacles

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Shareable Head-to-Head URL state (`web/lib/urlState.ts`, `web/tests/urlState.test.mjs`, `web/components/PrepDossier.tsx`, `web/app/page.tsx`, `web/app/globals.css`):** Extracted `parseUrlState` and `buildUrlSearch` (zero runtime relative imports) supporting `?cmp=<teamId>` and `?cmp=off` on Match Prep, controlled comparison state in `PrepDossier`, reset-on-manual-team-switch `selectTeam()`, and a compact top-bar `Copy link` button. Added the **9th** web test suite (`urlState.test.mjs`, 6 tests; **`48/48` web tests passing across 9 suites**).
- **Replay site-label obstacles & micro-polish (`web/lib/demoReplay.ts`, `web/components/RoundReplay.tsx`, `web/tests/demoReplay.test.mjs`, `web/app/label/page.tsx`, `web/app/method/page.tsx`):** Extended `ReplayObstacle` with optional rectangular half-extents (`hw`/`hh`) and passed static site circles plus `${s.name} Site` caption boxes into `placeReplayLabels` so `C Plant` clears `C Site` cleanly at `t=+31 s`. Updated `/label`'s subtitle to reflect the 12 shipped official callout JSONs, guarded canvas backing-store resizes, and aligned `wall ray (8 m)` spacing on `/method`.
- **Docs sync (`.junie/guidelines.md`, `PLAN.md`, `HANDOFF.md`, `README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`):** Updated `8 → 9` web test suites (keeping `8` `.run/` JetBrains configs intact) and documented `?cmp=`, `Copy link`, and `web/lib/urlState.ts`.
- **Visual QA & screenshots refreshed (`?demo=1`):** Verified `t=+31 s` (`C Plant` above `C Site`), `t=+24 s` (`Jett tailwind`), `?demo=1&tab=prep&team=3429&cmp=79` (Cloud9 GC vs Cloud9 auto-loaded), top-bar `Copy link`, and `/label`. Updated `replay-demo.png`, `prep.png`, and `qodana-ci.png` (showing 12/12 consecutive green GitHub Actions runs through `ad5b08d`).

### Session 4j · 26 Dec 2026 · Round-2 adversarial audit fixes (3 P0 bugs), Zone WR impact cross-filter & full screenshot refresh

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Round-2 read-only adversarial audit findings fixed (all 3 P0 bugs):**
  1. **Real judge-login 2D replays (`web/lib/demoReplay.ts`, `web/components/RoundReplay.tsx`):** Added `cleanPlantSite()` stripping both leading `"Plant "` (real `analyze.py` clips) and trailing `" Site"` / `" Plant"` suffixes (eliminating `"Plant C Plant"` / `"PLANT Plant C"` behind HTTP Basic Auth), removed the StrictMode-breaking `didMountClipRef` effect in favor of `selectClip()`, and tracked the *first* cue for the dashed cue→plant connector to match `Jump to Cue`.
  2. **Operator double-Op round math (`web/lib/scouting.ts`, `web/components/Panels.tsx`):** Summed `byBuy[b].op` for `OP PRESENCE` (`48/153`, `31%` matching `47 + 1 + 0 = 48` instead of `49/153`, `32%` player holds), while keeping `op.opRounds` for `Who holds it` player shares with a clear `"49 Op holds across 48 Op rounds"` caption.
  3. **Callout Labeller site-key compatibility (`web/app/label/page.tsx`):** Keyed exported `sites` by positional indices (`"0"`, `"1"`, `"2"`) compatible with `pipeline/tells/geometry.py`, and added `compassSiteNames()` so importing any of the 12 shipped `pipeline/tells/callouts/*.json` files resolves positional, compass, or current site keys.
- **Click-Zone cross-filtering, WR impact & P1 fixes (`web/lib/scouting.ts`, `web/lib/prep.ts`, `web/components/{Panels,PrepDossier}.tsx`, `web/app/page.tsx`, `web/app/globals.css`):** Dimmed out-of-zone utility landings/aim rays on zone focus, added `summarizeZoneImpact()` (`Δ WR with vs without`), fixed Utility outcome pill denominators (`of won rounds` / `of lost rounds`), validated `?map=` against `ix.maps`, added `Need ≥15 rds` veto-lean handling when `qualifiedCount === 0`, added silent-truncation notice above 16 insight cards, added `role="alert"` / `role="status"` announcements for clipboard/errors, and aligned `DEVPOST_SUBMISSION.md` JetBrains Air wording with `README.md`. Total: **`54/54` web tests passing across 9 suites**.
- **QA & screenshots refreshed (`?demo=1`):** Visually verified `operator.png` (`31% · 48/153` matching `47 + 1 + 0`), `utility.png`, `thrown-rays.png`, `tells.png`, `self-scout.png`, `/label` (`#0/#1/#2` sites), and `qodana-ci.png` (13/13 consecutive green GitHub Actions runs through `465540d`). All screenshots now show the consistent Iteration 8–9 top bar with `Copy link`.

### Session 4k · 26 Dec 2026 · Interactive 7-step BO3 Map Veto Simulator, side-choice guidance & `veto` suite #10

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Pure BO3 veto engine & 10th suite (`web/lib/veto.ts`, `web/tests/veto.test.mjs`, `web/lib/prep.ts`, `web/tests/prep.test.mjs`):** Built `buildVetoPool` (7-map cap by combined rounds), `vetoSequenceForPoolSize` (sequences for 3–7 shared maps, standard 7-step VCT/GC BO3 order), `recommendStartSide` (chooser inversion on compare pick, ≥10 rounds/side guard, exact `k/n` ATK vs DEF rationale), `suggestBo3Veto` (qualified-first greedy order), `resolveVetoSteps` (auto-fills final decider), and `formatVetoMarkdown`, wired into `buildPrepMarkdown`. Added **6** tests in `veto.test.mjs` + `prep.test.mjs` integration test. Total: **`62/62` web tests passing across 10 suites**.
- **Interactive UI, URL sync & print layout (`web/lib/urlState.ts`, `web/tests/urlState.test.mjs`, `web/components/PrepDossier.tsx`, `web/app/page.tsx`, `web/app/globals.css`):** Added `.veto-board` with `Auto-suggest BO3`, `Undo`, `Reset`, clickable remaining-map chips, `?veto=auto` deep-link sync, full `?demo=1` name redaction, and crisp `@media print` styling (hidden when empty, single 7-column row when populated).
- **Docs sync (`.junie/guidelines.md`, `PLAN.md`, `HANDOFF.md`, `README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`):** Updated `9 → 10` web test suites (keeping `8` `.run/` JetBrains configs intact) and documented the BO3 Veto Simulator.
- **Visual QA & screenshots refreshed (`?demo=1`):** Verified desktop (`1680×1050`) empty and auto-suggested boards, laptop (`1280×800`) 7-slot row, `prep-veto-v10.pdf` (all 7 slots cleanly on page 1), and `prep-default-v10.pdf` (empty board hidden). Updated `docs/img/prep.png` and `docs/img/qodana-ci.png` (showing 14/14 consecutive green GitHub Actions runs through `0edf00c`).

### Session 4l · 26 Dec 2026 · Custom `?veto=` & `?zone=` deep-links, clickable `Series maps`, `tie → DEF` & Node 24 CI actions

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Custom `?veto=` & `?zone=` URL state (`web/lib/urlState.ts`, `web/tests/urlState.test.mjs`, `web/lib/veto.ts`, `web/tests/veto.test.mjs`):** Generalized `veto` to `VetoParam = "auto" | string[] | null` (comma-separated lowercase map stems, deduped, capped at 7) and added validated integer `zone` (`0–99`) on Utility. Updated `recommendStartSide` tie rationale to `Even X% (w/r DEF, w/r ATK) · tie → DEF`. Total: **`63/63` web tests passing across 10 suites**.
- **Clickable series drill-down & zone hydration (`web/components/PrepDossier.tsx`, `web/app/page.tsx`, `web/app/globals.css`):** Wired controlled `vetoParam` hydration without loops, made populated veto-slot map names clickable (`Scout <Map>`), added a `.veto-series-row` (`Map 1`, `Map 2`, `Decider`) with light high-contrast print pills, and hydrated `?zone=<id>` safely after both `team` and `activeMap` load.
- **Zero-warning Node 24 CI & docs sync (`.github/workflows/qodana.yml`, `README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`):** Upgraded `actions/checkout@v4 → @v7` and `actions/setup-node@v4 → @v7` (keeping `JetBrains/qodana-action@v2026.3.1`), and documented `?veto=`, `Series maps`, and `?zone=`. `astral-sh/setup-uv@v10` lacked a floating tag and was reverted to `@v6` in `09b1b6c` (before pinning exact `@v10.4.2` in the follow-up).
- **Visual QA & screenshots refreshed (`?demo=1`):** Verified `?demo=1&tab=utility&zone=8` (`C Cubby WR impact · +7 pp · 55% vs 48%` + dimmed out-of-zone landings), `?demo=1&tab=prep&veto=auto` (`tie → DEF` + `Series maps` pills), partial custom `?veto=ascent,lotus,haven,split`, `prep-veto-v11.pdf` page 1, and refreshed `docs/img/prep.png` and `docs/img/qodana-ci.png` (showing 15/15 consecutive green GitHub Actions runs through `6e5a2c0`).

### Session 4m · 26 Dec 2026 · Round-3 adversarial audit fixes, README Prep hero & pinned `setup-uv@v10.4.2`

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Round-3 read-only audit fixes (`web/lib/{veto,urlState}.ts`, `web/components/{PrepDossier,Panels}.tsx`, `web/app/{page.tsx,globals.css}`):**
  1. **Single-click `Undo` (`PrepDossier.tsx`, `veto.test.mjs`):** Capped `vetoPicks` to `maxEditable = vetoSeq.length - 1` so the auto-filled decider is never stored — one `Undo` immediately clears both `Ban 2` and `Decider`.
  2. **Explicit start-side chooser (`veto.ts`, `PrepDossier.tsx`):** Rendered `<Team> starts ATK/DEF` explicitly so Cloud9 self-scouting never inverts side ownership or frames Cloud9 as the opponent.
  3. **Focus/URL/error hygiene (`page.tsx`, `urlState.ts`, `PrepDossier.tsx`):** Cleared `focus` across tab switches and card-less Match Prep jumps, kept `?zone=` synced on `antistrat` cards and during initial load, gated `wantZoneRef`/`wantReplayRef` to their owning tabs and cleared on team/map fallback, parsed `?veto=AUTO` case-insensitively, omitted `veto` when `cmp` is off/same-team, pruned invalid `?veto=` tokens back to the URL, and split `teamError`/`mapError`.
  4. **Edge-case caption & 6-map grid (`Panels.tsx`, `globals.css`):** Guarded `OperatorPanel` when `op.opRounds < opSum.opRounds` (`<n> Op holds`) and switched desktop `.veto-steps` to `grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr)` so 3–6 map pools stretch evenly with zero blank columns. Total: **`64/64` web tests passing across 10 suites**.
- **CI & README hero (`.github/workflows/qodana.yml`, `README.md`, `web/README.md`):** Pinned exact `astral-sh/setup-uv@v10.4.2` alongside `actions/checkout@v7` and `actions/setup-node@v7` (targeting zero Node 20 deprecation warnings), embedded `docs/img/prep.png` directly in `README.md`, and refreshed `README.md` callout wording.
- **Visual QA & screenshots refreshed (`?demo=1`):** Verified 7-map (`Opponent A starts DEF`, `Cloud9 GC starts DEF`), 6-map (`Cloud9 GC vs Cloud9` stretched evenly with zero blank 7th column), and `prep-veto-v12.pdf` page 1. Updated `docs/img/prep.png` and `docs/img/qodana-ci.png`.

### Session 4n · 26 Dec 2026 · Interactive Chrome CDP end-to-end smoke suite & zero-warning CI #18 evidence

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` and `web/` source files untouched — zero runtime defects found).
- **Live headless Chrome CDP smoke suite (`smoke_cdp.mjs`, scratch dir outside repo, zero external deps):** Served `web/out` locally and connected over Node 26 native `WebSocket` CDP across **10 views** (`/?demo=1`, `?tab=utility&zone=8`, `?cat=thrown&rays=1`, `?tab=operator`, `?tab=tells&team=3429&map=lotus&replay=1&rt=31`, `?tab=predict&team=3429&map=lotus`, `?tab=prep`, `?tab=prep&veto=auto`, `/method?demo=1`, `/label?demo=1`) plus **6 interactive/resilience flows**:
  1. Single-click `Undo` on `Auto-suggest BO3` clears both `Ban 2` and `Decider` (`7 → 5` filled).
  2. `Series maps` drill-down (`Map 1 Abyss`) jumps to `utility`, `map=abyss`, with no stale focus.
  3. Click-Zone `C Cubby` renders `C Cubby WR impact` + `?zone=8`; switching to `Operator profile` clears both.
  4. `Watch 2D demo replay` locks `document.body.style.overflow = "hidden"`; `Escape` closes and restores `""`.
  5. Invalid `?veto=bogus,lotus,lotus` reconciles cleanly to `veto=lotus`.
  6. Invalid `?map=nonexistent` falls back cleanly with `0` HTTP 404s.
- **Result:** `TOTAL_FAILURES=0` — **0** console errors, **0** React warnings/hydration issues, **0** HTTP 4xx/404s, **0** `?demo=1` opponent-name leaks across all 10 views.
- **CI evidence refreshed:** Updated `docs/img/qodana-ci.png` capturing green **Qodana #18 (`3cccca9`, `1m 13s`)** — **0** Node 20 deprecation warnings across `actions/checkout@v7`, `actions/setup-node@v7`, `astral-sh/setup-uv@v10.4.2`, and `JetBrains/qodana-action@v2026.3.1`.

### Session 4o · 26 Dec 2026 · Operator Opening Duels/Kill Timing, Tells `Copy IGL callouts` & repo-level `npm run smoke` CDP suite

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Scouting helpers & tests (`web/lib/scouting.ts`, `web/tests/scouting.test.mjs`):** Added pure `summarizeOperatorKills(kills)` (buckets `[x, y, t]` Operator kills into `0–20 s`, `20–40 s`, and `40 s+`, ignoring non-finite timestamps, with rounded median kill time) and `buildTellCallouts(tells, headerLabel, renderLine)` (plain-text Slack/Discord callout block with `+pp`/`0 pp`/`-pp` vs usual and redaction-safe line rendering). Added 7 unit tests (`25/25` in `scouting.test.mjs`; **`71/71` total web tests across 10 suites**).
- **UI upgrades (`web/components/Panels.tsx`, `web/app/globals.css`):** Upgraded `OperatorPanel`'s `.op-summary` into a 2-row layout (`OP PRESENCE` + `OPENING DUELS` with `.wr-good`/`.wr-bad` thresholds at `n ≥ 5`, plus full-width clickable `0–20 → 20–40 s` shift tile) and added the `Kill timing` mini-bar section above `Opening duels`. Added a redaction-safe `Copy IGL callouts` button in `TellsPanel` (using `teamName`/`fillText`, live-region status announcement, 2 s reset with unmount cleanup, and stale-state reset on slice change).
- **Repo-level E2E smoke script (`web/scripts/smoke-cdp.mjs`, `web/package.json`):** Promoted the zero-dependency Node 22+ native-`WebSocket` Chrome CDP smoke check into the repository under `npm run smoke`, with portable Chrome/output resolution, dynamic `?demo=1` privacy checking across 151 non-C9 team names, and clean teardown. Result: **`TOTAL_FAILURES=0`** across **10/10 views + 6/6 interactive/resilience flows** (including `Copy IGL callouts` copying 9 lines with 0 leaks).
- **Docs & screenshots refreshed (`README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`, `.junie/guidelines.md`, `docs/img/{operator,tells,qodana-ci}.png`):** Visually verified `1680×1050` Operator/Tells captures plus a tall `1680×1500` Operator capture confirming `Kill timing` (`34 kills · median 26 s` — `13/34`, `11/34`, `10/34`) renders cleanly with zero clipping or `?demo=1` leaks. Refreshed `docs/img/qodana-ci.png` capturing green **Qodana #19 (`b9c1cd2`, `1m 24s`)**.

### Session 4p · 26 Dec 2026 · Tactical map PNG export, 9th JetBrains `.run/` config & Round-4 adversarial audit fixes

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Map PNG export (`web/lib/exportMap.ts`, `web/tests/exportMap.test.mjs`, `web/components/MapCanvas.tsx`, `web/app/page.tsx`, `web/app/globals.css`):** Added zero-import pure helpers (`exportSlug`, `buildMapExportFilename`, `composeExportBanner`) and an **11th web test suite** (`exportMap.test.mjs`, `10/10` passing; **`81/81` total web tests across 19 suites / 11 files**). Added a compact `PNG` button inside `.map-zoom` that renders a labeled dark-banner PNG (title, subtitle, `TELLS` mark, `?demo=1`-safe filename `tells-<team>-<map>-<tab>-<side>.png`) with live-region status feedback.
- **9th JetBrains run config (`.run/smoke_cdp.run.xml`):** Added `Web: Chrome CDP smoke` matching `.run/web_tests.run.xml` (`xmllint --noout` clean), running `npm run smoke` from IntelliJ IDEA Ultimate.
- **Round-4 Adversarial Judge Audit fixes (`Panels.tsx`, `smoke-cdp.mjs`, `README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`, `.junie/guidelines.md`):**
  - `Panels.tsx`: Dropped redundant `k/n/%` suffix inside `Copy IGL callouts` (already embedded in `tl.text`), appended active site filter to the copied header, added monotonic `copyReqRef` race protection across slice switches/unmounts, fixed singular `"1 IGL callout"` live-region grammar, and clarified `Kill timing` (`Op-weapon kills`) vs `Opening duels` (`Op holder in first duel · any weapon`).
  - Docs: Moved `cd web && npm run smoke` out of the zero-GRID-data quickstart (`README.md`, `web/README.md`) to mark its `web/public/data/` + `npm run build` prerequisite, clarified `"9 throw-modelled abilities (7 thrown/stall + Nanoswarm & Razorvine)"` in `DEVPOST_SUBMISSION.md`, and synced `11` web suites + `9` `.run/` configs across docs.
  - `web/scripts/smoke-cdp.mjs`: Replaced duplicate invalid-tab `tab=pi` check with real `/?demo=1&tab=predict` (`.pi-scatter` + `Across maps`), added `Flow 6/7: Map PNG export` (`tells-opponent-a-haven-utility-defence.png`, `237,498`-char PNG data URL), tightened replay body-overflow lock/restore and `"Copied!"` checks, loosened `thrown (\d+)`, expanded `?demo=1` privacy guard to non-C9 player handles + `<option>`/`aria-label`/`title` attributes (`0` leaks across `18` checks covering `151` non-C9 teams + `19` player handles), guarded `CdpClient.send()` synchronous throws, added `server.closeAllConnections?.()`, and added `SIGINT`/`SIGTERM` cleanup.
- **Verification & screenshots:** `pytest` `21/21`, `check-data-safety` OK, `npm test` `81/81`, `tsc --noEmit` exit `0`, `next build` `6/6` static routes, `npm run smoke` **`TOTAL_FAILURES=0`**. Refreshed `docs/img/utility.png` (`PNG` button aligned below `+`/`−`, zero leaks) and `docs/img/qodana-ci.png` (green **Qodana #20 `6645b61`, `1m 12s`**).

### Session 4q · 26 Dec 2026 · Judge hosting CSP/HSTS/Permissions-Policy hardening, live CSP smoke & coach keyboard shortcuts

**Agent:** Antigravity CLI session (recorded candidly — *not* credited as a JetBrains Air run; `pipeline/` Python files left untouched so Qodana `QDPY-263.9295` `0/0/0` stays intact).
- **Judge hosting security hardening (`web/functions/_middleware.ts`, `web/tests/middleware.test.mjs`):** Added `Strict-Transport-Security`, `Permissions-Policy`, and `Content-Security-Policy` to `SECURITY_HEADERS` (7 total security headers alongside `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `X-Robots-Tag`, with `Cache-Control: no-store` on `401` and `private, no-store` on `200`). Upgraded Basic Auth scheme matching to RFC 7617 case-insensitive `/^Basic\s+(.+)$/i` (`4/4` passing in `middleware.test.mjs`).
- **Coach keyboard shortcuts & modal (`web/lib/shortcuts.ts`, `web/tests/shortcuts.test.mjs`, `web/app/page.tsx`, `web/app/globals.css`):** Added zero-import pure helpers (`isTypingTarget`, `resolveGlobalShortcut`) and a **12th web test suite** (`shortcuts.test.mjs`, `8/8` passing; **`90/90` total web tests across 21 suites / 12 files**). Wired `1`–`5` tab switching, `D` demo-name toggle, and a top-bar `?` button opening a focus-trapped, scroll-locked shortcuts dialog (`Escape`/backdrop close, focus restoration, never stacking over `RoundReplay`).
- **Live CSP smoke enforcement & docs sync (`web/scripts/smoke-cdp.mjs`, `README.md`, `web/README.md`, `DEVPOST_SUBMISSION.md`, `.junie/guidelines.md`):** Attached the exact `Content-Security-Policy` header from `_middleware.ts` to all HTTP `200` responses in `smoke-cdp.mjs`, added `Flow 7/8: Keyboard shortcuts (? modal + number-key tab switch)`, and synced docs for 7 security headers, keyboard shortcuts, `12` web suites, and `8` smoke flows.
- **Verification & screenshots:** `pytest` `21/21`, `check-data-safety` OK, `npm test` `90/90`, `tsc --noEmit` exit `0`, `next build` `6/6` static routes, and `npm run smoke` **`TOTAL_FAILURES=0`** with live CSP enforced (`0` CSP/console/network errors, `0` leaks across `19` `?demo=1` checks covering `151` non-C9 teams + `19` player handles). Refreshed `docs/img/utility.png` (compact `?` button next to `Copy link`) and `docs/img/qodana-ci.png` (green **Qodana #21 `dd7f7b3`, `1m 17s`**).
