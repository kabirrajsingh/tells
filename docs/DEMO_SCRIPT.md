# TELLS — 2:45 Demo Video Cue Sheet (v4 Re-record)

> **Status note:** The current YouTube upload **`https://youtu.be/XMIl3wAKX8c`** (2:37 v3) is currently **Unlisted** and predates the BO3 Veto Simulator, `H2HEdgeChart`, `Kill timing`, 5/5 tab brief export parity (`Copy utility brief`, `Copy Op brief`, `Copy IGL callouts`, `Copy PI brief`), tactical map PNG export, replay `Save frame PNG` & `C`/`P`/`R` shortcuts, formula-safe CSV export, and keyboard shortcuts. Use this cue sheet if re-recording v4 before **12 Jan 2027 11:00 PT** — and remember to flip the final submission video to **Public**.

Target runtime: **2:45** (leaves a 15-second cushion under the 3:00 cap). Read at a calm, conversational pace (~145 wpm). Every view uses **`?demo=1`** so zero non-Cloud9 team or player names appear on screen.

---

## Pre-record Checklist

- [ ] **`?demo=1` is ON** in every browser tab (confirm aliases read `Opponent A`, `Opponent B`, `Player 1`, etc.; only Cloud9 / Cloud9 GC stay real).
- [ ] **Display & capture:** `1680×1050` or `1920×1080` HiDPI, browser zoom at 100%, bookmarks bar hidden, Do Not Disturb on.
- [ ] **Zero licensed raw data on screen:** no `.jsonl.zst`, no raw DuckDB event rows, no real per-round match clips (keep those behind judge login), and no judge credentials.
- [ ] **No copyrighted music or Riot assets:** dry voiceover (or cleared royalty-free bed tucked low under speech), maps drawn strictly from footsteps.
- [ ] **English SRT captions:** export/edit the transcript and upload an `.srt` track before publishing.
- [ ] **YouTube visibility:** set the final submission upload to **Public** (not Unlisted) before pasting it into Devpost.
- [ ] **Quick warm-up off camera:** load every URL below in pre-opened tabs in order so cuts stay tight and nothing waits on loading.

---

## Shot-by-Shot Cue Sheet

### `0:00–0:15` (15 s) · Hook & missing-landing problem
- **URL:** `/?demo=1`
- **Screen action:** Start on the Utility overview with the data-drawn map already rendered. Slowly pan cursor across Sentinel landing dots and the evidence bar (`rounds`, `matches`, `1 Hz` badge if shown).
- **VO:**
  > Before a match, coaches want to know where utility actually lands, not just where it was cast. GRID's feed doesn't give you the landing spot. So we built TELLS — no chatbot, just maps and sample sizes.

### `0:15–0:45` (30 s) · How landings are modeled + validation chart
- **URL:** `/method?demo=1`
- **Screen action:** Switch to the Method tab. Scroll smoothly past the ray/throw diagrams, pause 6 seconds on the **held-out error IQR chart** and validation table, then briefly flash the **Geometric Plausibility Summary** and **chronological backtest**.
- **VO:**
  > Every map is drawn from player footsteps on a 50-centimetre grid, zero Riot art. For Cypher's Trapwire, we march an 8-metre wall ray — 4.6 metres median error across 775 real damage events. For nine thrown and stall abilities, a 5-fold cross-validated ridge model cuts median error by 68 to 78 percent. Across 260,661 modeled casts, every habit is also backtested on unseen future matches.

### `0:45–1:15` (30 s) · Utility placement, Zone WR impact, Thrown rays & PNG export
- **URLs:** `/?demo=1&tab=utility&zone=8` → `/?demo=1&cat=thrown&rays=1`
- **Screen action:**
  - `0:45–0:57`: Start on `/?demo=1&tab=utility&zone=8`. Point out the focused zone cross-filter, **Zone WR impact** (`Δ WR with vs without`), and the round-time distribution bar (`Buy / 0–20 s / 20–40 s / 40 s+`).
  - `0:57–1:09`: Switch to `/?demo=1&cat=thrown&rays=1`. Hover a thrown cluster to show cast-to-landing aim rays and exact `k/n` tooltip.
  - `1:09–1:15`: Click the **`PNG`** button on `MapCanvas` zoom controls and briefly flash the downloaded labeled dark-banner PNG filename (`tells-opponent-…-utility-defence.png`).
- **VO:**
  > Click any zone and the cards, win-rate delta, and timing profile all filter together. Flip to Thrown and aim rays connect each cast to its predicted landing, with exact k-over-n counts on hover. When you want to drop a visual into prep slides, hit PNG — you get a labeled map straight out of the canvas, anonymised automatically in demo mode.

### `1:15–1:38` (23 s) · Operator profiler
- **URL:** `/?demo=1&tab=operator`
- **Screen action:** Land on the Operator tab. Point cursor at **Opening duels**, the **`Kill timing`** mini-bar (`0–20 s`, `20–40 s`, `40 s+`, median kill time), then click the **`0–20 s → 20–40 s`** shift summary button to highlight the rotation on the map.
- **VO:**
  > On the Operator tab, coaches see buy share by economy, primary holders, Opening duels, and a Kill timing breakdown. Click the 0-to-20 versus 20-to-40-second shift button and the map highlights where the Op moves as the round opens up, alongside aggressive, passive, and sighting heatmaps.

### `1:38–2:05` (27 s) · Tells, Copy IGL callouts & synthetic 2D demo replay
- **URL:** `/?demo=1&tab=tells`
- **Screen action:**
  - `1:38–1:46`: Show the early-cue list ranked by 90% Wilson lower bound, base-rate lift (`+pp vs usual`), and the future-match backtest chip. Toggle a target-site filter (`A / B / C`) once so arrows sync.
  - `1:46–1:51`: Click **`Copy IGL callouts`** so the button flips to **`Copied!`**.
  - `1:51–2:05`: Click **`Watch 2D demo replay`**, let the synthetic execute play ~10 seconds (use `C` cue / `P` plant / `R` restart or arrow keys to scrub, and optionally click **`Save frame PNG`**), then press `Escape` to close.
- **VO:**
  > Tells surfaces early cast cues that predict the plant site, ranked conservatively by Wilson lower bound and checked against future matches. Filter by site, hit Copy IGL callouts for a Slack or Discord paste, or click straight into a replay. Public demo mode plays a 100-percent synthetic execute — real event-based clips stay behind the judge login.

### `2:05–2:30` (25 s) · Match Prep Dossier, H2HEdgeChart, BO3 Veto & CSV
- **URL:** `/?demo=1&tab=prep&veto=auto`
- **Screen action:**
  - `2:05–2:13`: Pause on the diverging **`H2HEdgeChart`** SVG showing the dashed `±8 pp` `PICK`/`BAN` thresholds; hover one bar (don't leave the tab unless cutting right back).
  - `2:13–2:23`: Walk cursor across the **7-step BO3 Veto Simulator** (`Ban 1 → Ban 2 → Pick 1 → Pick 2 → Ban 3 → Ban 4 → Decider`) and point out the `starts ATK/DEF` side call and `Undo` / `Reset` controls.
  - `2:23–2:30`: Point at **`Export CSV`** (briefly note formula-safe RFC 4180 export) and **`Export Match Prep (PDF / Print)`** (flash print preview for ~2 seconds if clean).
- **VO:**
  > Match Prep turns all of it into a series plan. Compare against Cloud9 or any team on the Head-to-Head Edge chart, step through the seven-slot BO3 Veto Simulator with ATK and DEF start-side guidance, or hit auto-suggest. From there you can export a formula-safe CSV, copy Markdown, or print the full dossier to PDF.

### `2:30–2:45` (15 s) · Self-scout, JetBrains tooling & CI green wall
- **URL / Asset:** `/?demo=1&tab=predict` (`2:30–2:36`) → `docs/img/qodana-ci.png` (`2:36–2:45`)
- **Screen action:**
  - `2:30–2:36`: Flash the Predictability Index scatter (`MapPIChart`) — highlight the +4.7 pp attack win-rate gap between Q1 least predictable and Q4 most predictable. Press `?` briefly for 1 second if you want a nod to keyboard shortcuts.
  - `2:36–2:45`: Cut to **`docs/img/qodana-ci.png`** with a subtle text overlay: `tells-c9.pages.dev · github.com/kabirrajsingh/tells (MIT) · Cloud9 × JetBrains 2026`.
- **VO:**
  > We turn the same lens back on Cloud9 with the Predictability Index — on attack, less predictable teams win 4.7 points more. Built with IntelliJ IDEA, Qodana at zero issues, 21 Python tests, and 139 web tests across 12 files — all green in CI. Links are below.

---

## Upload Metadata Reminder

- **Title:** `TELLS — Visual VALORANT Scouting & BO3 Prep (Cloud9 × JetBrains 2026)`
- **Visibility:** **Public** before final Devpost submit
- **Captions:** English `.srt` uploaded
- **Links in description:** Live preview `https://tells-c9.pages.dev/` (judge login), public MIT repo `https://github.com/kabirrajsingh/tells`, workflow log `AI_SHOWCASE.md`
