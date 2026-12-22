# Cloud9 × JetBrains Hackathon 2026: Project Instructions

> **Picking this up? Start with [HANDOFF.md](HANDOFF.md):** the current state, open questions for Kabir, data facts and the next tasks.

## Objective & Timeline
- **Competition:** Cloud9 × JetBrains: Sky's The Limit (https://cloud9.devpost.com/). Kabir is registered.
- **Goal:** One project, **TELLS** (Category 1, VALORANT scouting), plus the **$1k AI-Powered Workflow Story bonus**. **The build plan is [PLAN.md](PLAN.md).** Decided 27 Nov after independent judge and feasibility reviews. Category 2 and CALL IT! are dropped. TELLS v1 was built on 27 Nov. Decision: finish TELLS to feature-complete first, then build a data-free Hold the Angle (Category 3) as a second entry (4 dev-days; latest start 4 Jan, otherwise skipped). Research: [IDEAS.md](IDEAS.md).
- **Full spec:** [COMPETITION.md](COMPETITION.md).
- **Hard deadline:** **12 Jan 2027 11:00 PT = 13 Jan 2027 00:30 IST.** Codegeist (deadline 22 Dec) takes priority until then; Cloud9 gets the 23 Dec to 11 Jan window.

## Rules that shape every decision
- **A JetBrains tool must be used and visibly so:** build in a JetBrains IDE, JetBrains Air or Junie. Judges score "how thoroughly and skillfully it uses JetBrains tools." **Do not gitignore `.idea/`, `.junie/` or `.air/`.** The rules encourage committing them as evidence.
- **Repo must be public with an OSS licence** that GitHub detects (shows in the About section).
- **Video under 3 minutes**, public on YouTube, real working footage. No copyrighted music or third-party trademarks.
- **Riot IP:** never reuse Riot names, art, sounds or assets. Original assets only, and follow Riot developer policies.
- **Testing access must work for judges:** a live URL, itch.io page or download link.
- Prize stacking: 1 category + 1 bonus per project. Several *substantially different* projects are allowed.
- **Category 1 spec:** "Instead of a chat-bot prompt format, design your tool so coaches may derive insights visually." Every stat must show its evidence (n=, rounds analysed). Placeable utility comes first. Full spec: https://cloud9.devpost.com/details/submission-specifics
- **The bonus is judged only on visible use of JetBrains IDEs, Junie or Air.** Run coding agents (Claude, Junie) *inside JetBrains Air* or the JetBrains IDE, not in a bare terminal, and log each session in `AI_SHOWCASE.md` with a few screenshots. Screen recording is optional (the rules don't ask for it); it only matters if the bonus entry is a video.
- Judges may score from the text, images and video alone, possibly with AI-assisted review. Put a spec-coverage table in the README.

## Working conventions
- **GRID data licence:** hackathon-only, no redistribution. Clone `cloud9esports/stl-hackathon-2026-grid-starter` *next to* this repo (`../stl-hackathon-2026-grid-starter`, or set `STL_DATA_DIR`), never inside it. Never commit raw or derived data files; the `.gitignore` blocks the usual formats.
  - Public pages and builds ship **aggregates only**.
  - Anything per-round (2D playback, example rounds) goes behind a **judge login**. The rules allow a private site with credentials.
  - **Turn on "don't train on / don't retain inputs" in every AI tool that sees the data** (Claude, Junie, Air). This is a licence condition.
  - Don't use the data after the hackathon ends.
  - Cloud9's main-team VALORANT data is VCT Americas 2025 only, all 1 Hz. Cloud9 GC data runs to Sep 2026 at 5 Hz, so lead precise features with GC. See IDEAS.md.
- Ideas, research and build plan: [IDEAS.md](IDEAS.md).
- GRID esports data is optional. If used, keep API keys in `.env` (gitignored) and document how judges can run it without our keys (bundled sample data or a hosted demo).
- Keep a running `AI_SHOWCASE.md` while building (prompts, agent sessions, before/after). It **is** the bonus entry. There is no bonus video, and nothing here is tied to the Agent Log YouTube channel. Keep the two separate.
