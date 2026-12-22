# Junie guidelines: TELLS

**Start with `HANDOFF.md`** (state, open questions, data facts, next tasks).

TELLS is a visual VALORANT scouting tool (Cloud9 × JetBrains hackathon, Category 1). `PLAN.md` is the source of truth for scope and order of work. `README.md` explains the architecture.

## Hard rules: the data licence

- The GRID data is licensed for the hackathon only. **Never commit, upload or paste data.** That covers `.zst`/`.jsonl` files, `data/`, `web/public/data/`, DuckDB files, and any extract or printout of raw events.
- The data lives outside the repo at `../stl-hackathon-2026-grid-starter` (or `STL_DATA_DIR`). Never copy it into the project.
- When exploring data, print **schema** (key names, types, counts) and **aggregates** only, never raw event values.
- Run `make check-data-safety` before every commit. It must print `OK`.
- Public outputs (README images, the video) use demo mode (`?demo=1`) and aggregates only. Per-round views belong behind the judge login.

## Product rules

- Visual first. No chatbot or Q&A interface.
- Every number shows its evidence: k/n, plus rounds, maps and matches analysed.
- Rank claims by the Wilson lower bound, never by raw percentage.
- No Riot art, icons, sounds or map images. Maps are drawn from player positions.

## Layout and commands

| Part | Path | Run |
|---|---|---|
| Ingest (GRID feeds → DuckDB) | `pipeline/tells/ingest.py` | `make ingest` or the run configuration "1 · Ingest" |
| Derived tables | `pipeline/tells/prepare.py` | `make prepare` |
| Geometry (maps, zones, aim rays) | `pipeline/tells/geometry.py` | |
| Analysis + JSON export | `pipeline/tells/analyze.py` | `make analyze` |
| Tests (synthetic maps only) | `pipeline/tests/` | `make test` |
| Web app (Next.js 16 static export) | `web/` | `make dev`, `make web` |
| Saved SQL for the Database tool window | `pipeline/queries/` | Run against `data/tells.duckdb` |

## Conventions

- Python 3.14, NumPy + DuckDB, no pandas. Keep the pipeline streaming; files decompress to 50–150× their size.
- TypeScript strict. The web app reads only `web/public/data/*.json`. Types are in `web/lib/types.ts` and must match `analyze.py`.
- Next.js 16 differs from older versions: read `web/node_modules/next/dist/docs/` before using a Next API.
- Colours come from `web/lib/style.ts` (validated categorical slots, each paired with a shape).
- After a UI change, build and look at the result in demo mode before calling it done.
- Log each agent session in `AI_SHOWCASE.md`: the prompt, what the agent did, what failed, and what was caught.
