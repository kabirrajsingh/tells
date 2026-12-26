# Cloud9 × JetBrains 2026 Plan: **TELLS** (decided 27 Nov 2026 · v1 built 27 Nov)

> **Shipped status (Dec 2026):** TELLS is feature-complete, live behind fail-closed judge login (with 7 hardened security headers) at https://tells-c9.pages.dev/, CI-green with Qodana 0/0/0 (21 Python tests + 139 web tests across 27 suites / 12 files, 9 `.run/` JetBrains run configs including `Data safety check`, and live-CSP `npm run smoke`), featuring full 5/5 tab brief export parity (`Copy utility brief`, `Copy Op brief`, `Copy IGL callouts`, `Copy PI brief`, Match Prep PDF/MD/CSV + PNG map export with footer heatmap legend strip + replay `Save frame PNG`), coach & replay keyboard shortcuts, and `H2HEdgeChart`, paired with a 2:37 demo video (https://youtu.be/XMIl3wAKX8c). See README.md, DEVPOST_SUBMISSION.md, and AI_SHOWCASE.md for current details. Historical 27 Nov notes are preserved below.

> A visual VALORANT scouting tool for Cloud9's VALORANT and Game Changers coaches. It shows where opponents put their placeable utility, how their Operator player sets up, and which early cues predict what they do next. It turns the same lens on Cloud9 itself. Every number shows its sample size. There is no chatbot.

## Status (27 Nov): v1 works end to end

- **Pipeline:** all 857 series → DuckDB → JSON aggregates. Ingest takes 112 s on the Linux PC.
- **App:** a Next.js static app with four tabs (Utility placement, Operator profile, Tells, Predictability/Self-scout), ranked insight cards, demo mode and a "How it works" page.
- **Scale:** 90,675 placeable landings estimated, 160 teams profiled. 91% of trapwire aim rays reach a wall.
- **Quality:** 7 unit tests on synthetic maps. README with a spec-coverage table, MIT `LICENSE`, and `AI_SHOWCASE.md` session 1.
- **Pre-Codegeist spikes:**
  - 2–5 are done.
  - **Spike 5 passed:** damage events carry the ability ID and both players' positions, so the throw model is back in scope.
  - **Spike 1 is still open (Kabir):** confirm no-training/no-retention in Claude, Air and Junie.
  - Still to do: an eyeball check of 20 trapwire landings.
- **Gap:** v1 was built in a terminal (Claude Code), **not in JetBrains Air**. That counts against both the Technology criterion and the bonus. Every session from now on runs in Air (or the JetBrains IDE) and is logged in `AI_SHOWCASE.md`.

## Why this idea

- **Judging panel review (27 Nov):** TELLS 40/50 vs Hold the Angle 35/50. Top-2 odds about 30% in Category 1 vs about 18% in Category 3. Expected value about $1.45k vs $0.75k.
- It tackles the hardest open question in the brief: where utility actually lands.
- Category 2 is dropped (most crowded, and the LoL head coach judges it). CALL IT! is dropped (the data licence bans per-round data in a public game).

## Prizes and submissions

**Rules (COMPETITION.md, captured from /rules on 27 Nov; Devpost blocks automated re-checks):**
- Several unique, **substantially different** submissions are allowed.
- Each project can win **one category prize + up to one bonus prize**.
- The AI-Powered Workflow bonus has **one winner overall**, so attaching it to two projects doesn't double the odds.
- **Before entering two projects, re-read /rules in a browser** to confirm one entrant can win two category prizes.

| | Prize | Plan |
|---|---|---|
| ✅ **Target** | **Category 1 (VAL/GC):** $6k + GDC trip / runner-up $2k | TELLS |
| ✅ **Target** | **Best AI-Powered Workflow Story**, $1k (1 winner) | `AI_SHOWCASE.md` in the repo (written log + screenshots of the Air/IDE sessions), attached to TELLS. No bonus video, and nothing tied to the Agent Log channel. |
| ✅ **Target, after TELLS** | **Category 3 (Event Mini Game):** $6k + GDC trip / runner-up $2k | **Hold the Angle, data-free.** Second entry, started once TELLS is feature-complete (decided 27 Nov). |
| ❌ Skip | Category 2 (LoL draft) | Most crowded |

### Category 3: why it was dropped, and what changed

- **Why it was dropped (27 Nov reviews):**
  - Lower odds: about 18% vs 30% for a top-2 finish.
  - The most obvious game (an aim/reaction trainer) is the brief's own example, so about half of Category 3 will look like it.
  - A game built on pro positions would ship derived data publicly, which the licence bans. So it has to be data-free.
  - About 12 dev-days were available, and TELLS alone needed about 11.
- **What changed:** TELLS v1 was finished four weeks early, so a time-boxed second entry is now affordable. It isn't free, though: it costs the TELLS replay and anti-strat items (see the roadmap below).
- **Decision (Kabir, 27 Nov): TELLS first, then Category 3.**
  - Finish TELLS to feature-complete: roadmap items 1–5 and 7–10 plus polish. Videos come at the end, for both projects.
  - Then start Hold the Angle, time-boxed to **4 dev-days**: data-free, hand-authored duels, booth features first (offline second-screen leaderboard, attract mode, auto-reset, soak-test chart).
  - **Backstop:** the latest Category 3 start is **4 Jan**, so it freezes by 8 Jan and 9–10 Jan stay free for the videos. If TELLS isn't feature-complete by 4 Jan, Category 3 is skipped; the TELLS submission comes first.
  - The v1 build took one day against an 11-day estimate, so the TELLS roadmap will probably finish well before 4 Jan.

## Roadmap to win (ordered by judge impact per dev-day)

The five criteria are equally weighted: Technology (including **how thoroughly JetBrains tools are used**), Design, Impact, Idea, Presentation. Judges may score from the text, images and video alone.

### Must-haves (about 7 dev-days)

| # | Item | Moves | Effort |
|---|---|---|---|
| 1 | **Visible JetBrains use.** Every session in Air, logged with screenshots (recording optional). Commit PyCharm/WebStorm run configs, a DataGrip DuckDB connection with saved queries, `.junie/guidelines.md`, and Qodana in CI with a README badge. Add a "which JetBrains tool did what" table to the README. | Technology, bonus | 0.5 d + ongoing |
| 2 | **Validated landing model.** A per-ability throw model fitted to damage events for damaging thrown utility, tested on held-out casts, with a published error chart ("median error X m on n casts"). Use it to calibrate the floor-placed model too. | Idea, Technology | 1.5 d |
| 3 | **Real callouts.** An in-app labelling page. Kabir names sites A/B/C and the key areas on the 12 drawn maps, replacing "West Site" and "Mid Approach (east 2)". | Design, credibility | 0.5 d + 1 h labelling |
| 4 | **Opponent-prep flow.** Pick the next opponent → their map pool → the top three cards per map → a one-page scouting report export (PNG/PDF). This turns the explorer into a product. | Design, Impact | 1.5 d |
| 5 | **Hosting behind a judge login.** Cloudflare Pages + a basic-auth Pages Function (free). Credentials go in the testing instructions. | Required | 0.5 d |
| 6 | **Demo video and Devpost text.** The mandatory 3-min TELLS demo video (script below) and the Devpost description. | Presentation | 2 d |

### Differentiators (about 3.5 dev-days)

| # | Item | Moves | Effort |
|---|---|---|---|
| 7 | **Backtest.** Find tells and habits in earlier matches and test them on later ones ("held X% of the time in the next split"). | Impact, trust | 0.75 d |
| 8 | **Predictability vs winning spike.** Do more predictable teams lose more rounds? Claim it only if it holds. | Idea (signature metric) | 0.5 d |
| 9 | **Anti-strat cards.** For heavily trapped zones, what attackers did in the rounds they won through them, with n. | Spec "next level" | 1 d |
| 10 | **Dot replay of tell example rounds** (judge login only). Last year's Spector won with 2D playback. | Design, video | 1.25 d |

### Polish (about 1 dev-day)

- Add the missing spec filters: agent, composition, patch, weapon.
- Undo GRID reversal events (about 0.4% of kills).
- Map zoom and pan.
- A quote from a real Game Changers coach (Cloud9 Discord).

**Budget:** about 12 dev-days are available. The whole TELLS roadmap is estimated at about 12 d, but estimates have been very conservative (v1: 1 day against 11). Category 3 (4 d + 0.5 d video) uses whatever is left after TELLS is feature-complete, subject to the 4 Jan backstop.

## Scope

### Shipped in v1

| Part | State |
|---|---|
| Map drawn from data | ✅ 50 cm occupancy grids, largest-blob crop, sites from plant clusters, spawns from round-start positions, 18 generated zones per map |
| Where placeables land | ✅ Trapwire (wall ray + wire span), alarm bot / Shear / trip (floor ray, 8 m cap) with plausibility stats. Throw model: roadmap #2 |
| Heatmaps | ✅ Density heatmap plus every landing, and a zone table as k/n rounds. Evidence bar on every view. |
| Operator profiler | ✅ Buy share by buy type, holders, 0–20 s vs 20–40 s first sightings, aggressive vs passive, opening duels, Operator kills |
| Insight cards | ✅ Placeable hotspot, Operator set-up / ownership / duels, tell, predictability, self-scout. Wilson-ranked. |
| Predictability Index | ✅ Miller–Madow entropy over habits, percentile among 968 profiles |
| Cloud9 self-scout | ✅ Cloud9 GC and Cloud9 (1 Hz badge) |
| Filters | 🟡 Opponent, map, side, player, ability, round time. Agent, composition and patch: polish |
| Dot replay | ❌ Roadmap #10 |
| Hosting | ❌ Roadmap #5 |

### Cut

- Any chat or Q&A interface.
- A full replay scrubber (the dot replay of tell examples stays in the roadmap).

## Data rules (licence + quality; see AGENTS.md)

- **Licence:**
  - Never commit raw or derived data. The data repo lives at `../stl-hackathon-2026-grid-starter`. `make check-data-safety` runs before every push.
  - Public = aggregates only. Per-round = behind the judge login.
  - Turn on **no-retention / no-training** in Claude, Air and Junie before they see any data.
  - Don't use the data after the hackathon. That includes the Linux PC copy at `~/stl-data` and `~/tells-work`.
- **Quality:**
  - Lead the precise features with **Cloud9 Game Changers** (5 Hz). Cloud9 GC has only 9 series (GC NA Split 2 2026), so every view shows its n.
  - Cloud9's main-team data is VCT Americas 2025 only, at **1 Hz**. Show it with the badge; don't hide it.
- **Video:** use demo mode (`?demo=1`), which anonymises non-C9 teams and all players. No third-party trademarks in the video.

## Timeline

| Dates | Milestone |
|---|---|
| Before 22 Dec (Codegeist has priority) | Spike 1 (privacy settings). Optional: TELLS roadmap items in spare evenings, inside Air. |
| 23 Dec → done | TELLS roadmap in this order: #1 JetBrains set-up → #5 hosting → #3 callouts → #2 throw model → #7 backtest → #8 predictability spike → #4 opponent-prep flow → #9 anti-strat → #10 dot replay → polish. **TELLS feature freeze when done.** |
| After the TELLS freeze (start by 4 Jan at the latest) | Hold the Angle, data-free, 4 dev-days |
| 7–8 Jan | README refresh, screenshots, methodology, Devpost text(s) |
| **8 Jan** | **Hold the Angle freeze** (TELLS is already frozen) |
| 9–10 Jan | Mandatory demo videos: TELLS (3 min), Hold the Angle if built. `AI_SHOWCASE.md` final. |
| **11 Jan** | **Submit.** Hard deadline: 13 Jan 2027 00:30 IST (12 Jan 11:00 PT). |

## Video (3 min max, public YouTube)

| Time | Scene |
|---|---|
| 0:00–0:15 | The pain: hours of scrubbing VODs to find trapwires |
| 0:15–0:45 | **Landing estimates in one picture:** the cast point, the aim ray, the wall, the anchor, **plus the error chart**. Judges without a VALORANT background must get it in under 60 s. |
| 0:45–1:45 | Prep for an opponent: map pool → placeable heatmap → insight card with n= → tell (with backtest hit rate) → dot replay |
| 1:45–2:15 | Operator profiler: 0–20 s vs 20–40 s, aggressive vs passive |
| 2:15–2:40 | C9 GC self-scout and the Predictability Index |
| 2:40–3:00 | Built in JetBrains Air with agents and IntelliJ IDEA (Python, TypeScript, Database tools) |

## Bonus: Best AI-Powered Workflow Story

- Judged **only** on how clearly it shows the use of JetBrains IDEs, Junie or Air. Run Claude and Junie **inside Air**, not in a bare terminal.
- Update `AI_SHOWCASE.md` every session: prompts, agent sessions, what failed and what Air caught.
- Deliverable: **`AI_SHOWCASE.md` in the repo**, which the rules list as an accepted format. Put its URL on the TELLS submission (one winner overall, so attach it to TELLS).
- **No bonus video and no Agent Log episode.** The hackathon stays separate from the Agent Log channel (Kabir, 27 Nov).

## Submission checklist

- [ ] Public repo with an OSS `LICENSE` that GitHub detects. `.idea/`, `.junie/` and `.air/` committed. **No data files** (`make check-data-safety`).
- [ ] Working URL plus judge credentials in the testing instructions
- [ ] Text description, including which JetBrains tool did what
- [ ] Methodology write-up and a spec-coverage table in the README
- [ ] Demo video under 3 min, public on YouTube, with no Riot art and no third-party trademarks or music
- [ ] Category 1 (VAL/GC) selected, with the bonus URL attached
- [ ] *If built:* Hold the Angle as a separate submission in Category 3, with its own repo or folder, video, itch.io/web link and booth-readiness proof (soak-test chart)
