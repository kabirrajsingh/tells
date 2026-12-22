# Cloud9 × JetBrains 2026: Research & Winning Ideas (updated 27 Nov 2026, round 2)

> **Decision (27 Nov):** build only **TELLS**, with the cut scope in [PLAN.md](PLAN.md). The rest of this file is the research behind that choice. Hold the Angle only comes back, data-free, if TELLS is frozen by 6 Jan.

## TL;DR: the plan for maximum prize money

| # | Project | Category | Bonus | Max payout |
|---|---|---|---|---|
| 1 | **TELLS**: visual VALORANT scouting. It estimates where utility *lands*, profiles Operator players, and finds "if you see X, expect Y" tells, with sample sizes | Cat 1 (VAL/GC) | **AI-Powered Workflow Story** (`AI_SHOWCASE.md`; superseded: no Agent Log video) | $6k + $1k (+ GDC trip) |
| 2 | **Hold the Angle**: booth reaction/flick game built from real pro Operator angles, with an offline second-screen leaderboard | Cat 3 (Event Mini Game) | Same bonus write-up attached | $6k (+ GDC trip) |
| — | Cat 2 (LoL draft): **skip** unless both are done early. It is the most crowded category. | | | |

- Several substantially different projects are allowed, and each can win 1 category prize + 1 bonus. Projects 1 and 2 share the data pipeline but are different products: a coaching tool and a fan game.
- The runner-up in each category gets $2k, so a strong #2 is still worth having.
- GDC trip: if a US visa doesn't work out, only the trip is forfeited. The cash stays.

## What the organisers actually asked for ("Submission Specifics" tab, read 27 Nov; much stricter than the overview)

**Category 1 (VAL/GC):**
- "**Instead of a chat-bot prompt format**, design your tool so coaches may derive the following insights **visually**."
  - Example: "Opponent A most often (60%) uses their Sentinel utility at Point (X, Y) on Map B."
  - Example: "Team C's primary Operator player holds aggressive angles at Location D, 80% between 0–20 s in the round, and only 10% between 20–40 s."
  - **So the old "Ask the Scout" chat is out.** Auto-generate those exact sentences as cards instead.
- **Priority order:** "Placeable" utility first (Cypher trapwires, Killjoy alarm bots, Vyse walls, Chamber trips), then recon, smokes, reactive stall, flashes.
- **Must show evidence:** sample size, rounds and matches analysed, frequency. Heatmaps with density gradients or hard numbers ("75/100 rounds").
- **Filters:** opponent, map, player, agent, composition, patch, side, weapon, ability.
- **Landing locations:** "GRID provides location and time when an ability is cast, but not the landing location. Participants may explore **creative inference or enrichment techniques**." The supplement README even suggests "projecting the aim ray, or a **per-ability throw model fitted to damage events in GRID**." This is the technical edge we aim for.
- **Next level:** anti-strat suggestions for Cloud9 (e.g. a lineup to clear a heavily trapped zone) and **self-scouting** of Cloud9's own predictable habits.
- "Must demonstrate at least one useful, data-backed tactical insight for Cloud9" with evidence.

**Category 3 (Event Mini Game):**
- A session takes under 3 minutes with "high replayability." Controls are simple (mouse only, arrow keys, or one button) and need no tutorial.
- **Booth-ready:** it "resets cleanly between players and remains responsive during sustained use." Judges want **proof** of this.
- **Next level:**
  - "Showcase a useful gamer skill (aim trainer, flick-shot tester, reaction drill)."
  - "A local live leaderboard … displayed on a separate monitor … stored and updated locally **without Wi-Fi** is a massive plus."
- Must show the complete loop: start → play → clear score screen.
- Riot-inspired games must use original names, art, assets and presentation.

**Category 2 (LoL):** must support draft prep. Judges ask "what repeats for this opponent?" and "how does their draft shift in Fearless Games 3–5?" Next level is "how to win" counterfactuals and a live draft win rate.

**Bonus:** judged on "how clearly and completely they show the team's use of **JetBrains IDEs, Junie or JetBrains Air**." So Claude Code in a plain terminal does **not** count. Run Claude, or Junie, as an agent **inside JetBrains Air**, which supports Claude, Codex and Junie, and record those sessions.

**Judging quirks (rules):**
- "Judges are not required to test the Project and may judge solely on the text description, images and video."
- Judging "may utilize … automated AI-driven analysis."
- So the README, the Devpost text and the 3-minute video carry the score. Put a **spec coverage table** in the README that maps each spec bullet above to a feature and a screenshot.

**Judges (13):**
- Cloud9 (8): CEO Jack Etienne, LoL head coach, assistant GM, VP biz-dev & tech, engineering manager, **AI engineer**, partnership manager, **senior events manager**.
- JetBrains (5): ML engineer, YouTrack developer, software architect, **digital marketing lead**, **brand marketing manager**.
- The two marketing judges will value a social-ready video of Air in use. The events manager will judge booth-readiness.

**Registrants:** 1,385 on 27 Nov. Last year 2,260 registrants produced about 222 submissions, so expect roughly 150–200 this year, about 50–70 per category.

## Lessons from past esports hackathons

**Cloud9 × JetBrains 2025** (2,260 registrants, about 222 submissions):

| Prize | Winner | What it was |
|---|---|---|
| Comprehensive Assistant Coach | **C9 StratOS** | Next.js + Python, with a Gemini "AI coaching report" per map. *Won with an unfinished heatmap.* |
| Automated Scouting Report | **Spector** | VAL + LoL heatmaps, veto tendencies, ability usage. **2D round playback** was "the coolest part." |
| AI Drafting Assistant | **Cloud9 Draft Assistant** | XGBoost/PyTorch on pro drafts. Top-5 picks/bans, each with a plain explanation. |
| Event Game | **Junie's Arcade** | 3 games under 2 minutes each, a Champion Points leaderboard, and a downloadable **achievement card via QR** |
| Best Video / Blog / Feedback | Synapse / **VLML** / Ascend | Live win-probability draft sim / a DuckDB semantic layer over **MCP** so Claude answers from real data / an arcade stacker |

**AWS × Riot, VCT Hackathon: Esports Manager Challenge (2024)**
- 3,200+ participants and a $61k pool. All 7 winners were Bedrock chat assistants for building a team.
- **1st, VCT Team Builder:** "aimed to go beyond just creating a simple chat interface." Judges praised its "clean UI and workflow, detailed analyses… and fast response generation." It had one ML-derived signature metric (the *Team Builder Score*) and interactive visuals.
- 2nd, VCT Scout: React UI styled like the game, player cards, an admin view for adding RAG data.
- 3rd, VCT Manager Assistant: an SQL tool agent plus visualisations.
- AWS judge: "end-to-end user experiences with well-justified reasoning and **accurate data recall**."
- It also had extra special prizes (Mixed-Gender Team, Cross-Regional Team, Rising Star).

**AWS × Riot, Rift Rewind (2025):** 7 winners, all personal year-recap or coach agents. The standouts were **personalised and shareable**, such as Wrapped-style cards and Heimer Academy, which teaches new champions by comparing them with ones you already play.

**AWS × Riot, LoL Global Power Rankings (2023):** 11 winners, mostly ML or Elo ranking models with clean portals. The top ones simulated whole tournaments with trained models.

**Takeaways for us:**
1. **Visual beats chat.** Both the 2024 winner and this year's spec say so outright.
2. **One signature metric** gives judges something to remember (Team Builder Score). Ours: **Predictability Index**.
3. **Accurate, evidenced numbers** (n=, rounds analysed) build coach trust. Never show a stat without its sample size.
4. **Replays and maps impress.** Spector's 2D playback won.
5. **Shareable artefacts at booths** (Junie's Arcade's QR achievement card).
6. The bar is moderate (StratOS won unfinished), so finish and polish beat breadth.

## The data (verified against the starter README, 27 Nov)

- `github.com/cloud9esports/stl-hackathon-2026-grid-starter`: **857 VALORANT + 745 LoL series** from 2025–26 (VCT Americas, Masters, Game Changers, LCK, LEC, LTA, LCS), as GRID event feeds (`.jsonl.zst`).
- Event types read like sentences, e.g. `player-used-ability` or `player-killed-player`. A `!` reverses an earlier event, so undo it when replaying.
- Full `seriesState` snapshots arrive at round start and end and at plants. They carry each player's inventory, abilities, position, health and money.
- Positions are in cm.
- **VALORANT ability supplement** (856 series): for each cast, the caster's 3D `position`, unit `view` (aim) vector and `velocity`, interpolated from about 5 Hz movement samples.
  - Joins to GRID on `grid_event_id`.
  - Has a `quality` flag; use only `ok`.
  - **VCT Americas 2025 has only 1 Hz movement data.** Weight those series lower or filter them out for precise work.
  - **Trap: that is *all* of Cloud9's main-team data.** The VALORANT set has VCT Americas only for 2025 (Kickoff, Stage 1, Stage 2), plus Masters Toronto. Everything from 2026 is Game Changers. Game Changers runs to Sep 2026 at 5 Hz and includes **Cloud9 GC**. So "filter out 1 Hz" would silently drop every main-team C9 match. Lead the precise features (landing estimates, self-scouting, Predictability Index) with **Cloud9 GC and its Game Changers opponents**. The category is literally "VAL/GC", and most entrants will default to the main team. Show VCT Americas results with a "1 Hz, lower precision" badge, not hidden.
- **Licence** (starter README, "License in plain words"): hackathon use only, no redistribution, and **no use after the hackathon ends**.
  - **Never commit raw or derived data.** Keep the data repo next to the project.
  - Code, charts, screenshots and **aggregate** results are fine to publish. Per-round data is not, and that includes the 2D round playback and example rounds.
  - **Any AI tool that sees the data must have "don't train on / don't retain my inputs" turned on.** That covers Claude, Junie and Air. It's a licence condition, so check the settings before the first data spike.
- Data copyright belongs to GRID/Riot (feeds) and Cloud9 (supplement). VALORANT and LoL are Riot trademarks.

---

## Project 1 (Cat 1): **TELLS**: "if you see this, expect that", rebuilt visual-first

**Features, mapped to the spec:**
1. **A map drawn from data, not Riot art.** Build an occupancy grid from millions of player-position samples per map. The walkable area becomes the map outline, and density clusters get our own callout zones. This avoids Riot-asset issues and makes a striking visual ("this map was drawn by 50M footsteps").
2. **Estimating where utility lands** (the stated gap):
   - *Placeables* (trapwire, alarm bot, Vyse wall, Chamber trip): march the aim ray across the occupancy grid until it leaves walkable space. That point is the anchor.
   - *Thrown utility* (mollies, nades): fit a **per-ability throw model**, mapping cast position, aim and velocity to landing point, using GRID damage events from that ability as ground truth.
   - **Publish the validation:** median error in metres on held-out casts, as a small chart in the app and the video. Nobody else will show their error bars.
3. **Utility heatmaps + filters:** team, map, side, player, agent, ability and round-time window, plus economy (eco, force or full buy). Density colours *and* hard counts ("18/30 rounds").
4. **Operator profiler:**
   - How often the team owns an Op, by buy type, and who holds it (or whether it passes between players or agents).
   - Setup spots split by round-time window (0–20 s vs 20–40 s, the exact framing judges used).
   - Aggressive vs passive angle classification.
5. **Tells:** conditional patterns with sample sizes, e.g. *"Viper wall from A-main before 0:15 → B execute 78% (18/23)."* Each card links to a **2D round playback** of example rounds.
6. **Insight cards** written in the judges' sentence format, generated from templates and ranked by strength of evidence. No chatbot.
7. **Predictability Index (signature metric):** the entropy of a team's setups per map and side. Use it on opponents (who is easiest to read) and on **Cloud9 itself (self-scouting)**: "C9 defence on map X is in the top 10% most predictable."
8. **Anti-strat card for C9:** for a heavily trapped zone, it shows the opponent's usual setup with evidence, the rounds where teams beat it, and a suggested clear (utility and timing).

**Tech:**
- Python data pipeline with DuckDB, scikit-learn and HDBSCAN, built in PyCharm, with DataGrip for exploring the DuckDB data.
- Next.js front end in WebStorm. Static aggregates are precomputed, so the hosted demo needs no GRID access or keys.
- **Put the hosted demo behind a login** and give judges the credentials in the testing instructions. The rules allow a private site with credentials. Playback and example rounds are per-round data, so they can't sit on a public URL. The video and screenshots are fine.
- Build **inside JetBrains Air** (Claude/Junie agents) from day one. Commit `.idea/`, `.junie/` and `.air/`.

**3-minute video:**
- 0:00–0:20: a coach's real pain (hours of VOD scrubbing for trapwires).
- 0:20–2:20: pick an opponent → placeable heatmap → tell card → playback → Operator profile → C9 self-scout and anti-strat.
- 2:20–2:50: how landing estimation works, with the error chart.
- 2:50–3:00: built with Air, Junie and the JetBrains IDEs.

## Project 2 (Cat 3): **Hold the Angle**: booth game from real pro Operator angles

**Loop (about 60 s):** You hold an angle. Ten duels follow. The enemy peeks from positions and distances taken from **real pro Operator setups** (from TELLS's profiler), and you click to shoot. The score combines reaction time, flick distance and how close your crosshair was before the peek. The end screen says something like *"You won 7/10 duels that pros won 62% of the time."* A QR code gives you a shareable score card.

**Licence check before building (decide by 3 Jan):** this game ships publicly (itch.io, a public repo, and a booth build meant for *future* events). The GRID licence bans redistributing derived data and using it after the hackathon. Pick one:
- **(a) Aggregates only.** Ship distributions (engagement distances, peek angles, round-time windows, duel win rates), never setup coordinates or per-round data. **Ask on the Cloud9 Discord** that this is OK, and keep the answer as a screenshot.
- **(b) Data-free.** Hand-author the duels. This loses the "pros won 62%" line but carries no licence risk, and Cloud9 could actually run it at a booth later.

**Booth features (scored by the events manager, and most hobby entries skip them):**
- **Offline local leaderboard on a second monitor.** A second browser window synced by `BroadcastChannel`, or a Tauri desktop build with SQLite. No Wi-Fi needed.
- Attract mode while idle, auto-reset after 10 s of no input, and a hidden operator panel (reset the day, export scores).
- A name-entry profanity filter, a daily top score with a midnight reset, and full-screen kiosk mode.
- **Soak-test proof:** an automated bot plays 1,000 sessions while memory and FPS are logged, and the chart goes in the README. This directly answers "remains responsive during sustained use."
- Original neon-geometry art and our own sound. No Riot names, maps or sounds.

**Tech and testing access:**
- TypeScript + PixiJS in WebStorm, built with Air.
- A web build on itch.io for judges, plus the Tauri booth build.
- Rider plus Godot C# is the "recommended" route, but a web build is quicker for judges to open.

**Alternative concept, "CALL IT!":** fans watch the first 15–20 s of a real pro round as dots and predict the site or the winner. It is a game-sense skill, but more passive at a loud booth.

## Category 2: skip by default

- Draft tools won 2 of 7 prizes in 2025, and a Fearless Draft organiser is a listed blueprint, so expect the most entries here.
- Only do it if Projects 1 and 2 are done by about 6 Jan. Even then, reuse the TELLS map and heatmap stack for a **jungle-path → draft** angle: "when they draft jungler X they path bot-side 80% (n=…)".

## Bonus ($1k, one winner): Best AI-Powered Workflow Story

- *Superseded 27 Nov: no Agent Log video. The bonus entry is `AI_SHOWCASE.md`, kept separate from the channel.* Original idea: an Agent Log episode plus a short social cut: *"I built a pro VALORANT scouting tool and a booth game in 3 weeks with JetBrains Air."*
- Show real Air sessions (agents working side by side, reviewing their diffs, running tests) and the before/after.
- Keep `AI_SHOWCASE.md` updated daily with prompts, agent sessions, what failed and what Air caught. Attach the same URL to both projects.

## Build plan (window 23 Dec – 11 Jan; Codegeist has priority until 22 Dec)

| Dates | Milestone |
|---|---|
| Before 22 Dec (2 light evenings, can run on the Linux PC) | Clone the data next to the repo. Parse into DuckDB. Build occupancy-grid maps. Test whether damage events can calibrate a throw model. **Work in Air from the first session.** |
| 23–30 Dec | TELLS pipeline: placeable landing estimation plus validation, utility heatmaps, Operator profiler, tells with n= |
| 31 Dec – 4 Jan | TELLS UI: insight cards, filters, 2D playback, Predictability Index, C9 self-scout and anti-strat. Hosted demo. |
| 3–7 Jan | Hold the Angle: game loop from Op-setup data, offline second-screen leaderboard, kiosk features, soak test |
| 8–9 Jan | Polish, README spec-coverage tables, OSS licence (GitHub-detectable), itch.io page |
| 10–11 Jan | Two videos (under 3 min each), methodology write-ups, AI_SHOWCASE and the Agent Log video. **Submit by 11 Jan.** The hard deadline is 12 Jan 00:30 IST. |

## Sources

- https://cloud9.devpost.com/ , /details/submission-specifics , /rules , /updates (read 27 Nov 2026)
- https://cloud9-25.devpost.com/project-gallery and winner pages (c9-stratos, spector-…, cloud9-draft-assistant, junie-s-arcade, synapse-jok1ec, vlml)
- https://vcthackathon.devpost.com/project-gallery , https://press.aboutamazon.com/2024/12/aws-and-riot-games-announce-the-winner-of-the-valorant-champions-tour-hackathon-esports-manager-challenge , winner pages (vct-hackathon-5bx0nj, vct-scout, vct-manager-chatbot)
- https://riftrewind.devpost.com/project-gallery , https://lolglobalpowerrankings.devpost.com/project-gallery
- https://github.com/cloud9esports/stl-hackathon-2026-grid-starter (README + val-ability-supplements/README.md)
