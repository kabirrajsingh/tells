# TELLS: one command per step. The GRID data repo must sit next to this one
# (../stl-hackathon-2026-grid-starter) or be pointed to with STL_DATA_DIR.

PY := pipeline/.venv/bin/python

.PHONY: setup data ingest prepare analyze web dev test check-data-safety

setup:            ## Python venv + web dependencies
	cd pipeline && uv venv --python 3.14 .venv && uv sync
	cd web && npm install

data: ingest prepare analyze   ## full pipeline: GRID feeds -> DuckDB -> web/public/data/*.json

ingest:           ## stream all 857 series into data/tells.duckdb (≈2 min on 22 cores)
	cd pipeline && ../$(PY) -m tells.ingest

prepare:          ## rounds, buy types, position samples
	cd pipeline && ../$(PY) -m tells.prepare

analyze:          ## maps, landings, Operator profiles, tells, Predictability, cards -> JSON
	cd pipeline && ../$(PY) -m tells.analyze

web:              ## static export in web/out (serve it behind the judge login)
	cd web && npm run build

dev:              ## local dev server on http://localhost:3000
	cd web && npm run dev

test:             ## unit tests (synthetic maps, no GRID data)
	cd pipeline && ../$(PY) -m pytest -q tests

check-data-safety: ## must print nothing but OK: no licensed data may ever be committed
	@! git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$$|stl-hackathon-2026-grid-starter|^data/|^web/public/data/|^web/out/' && echo "OK: no data files tracked"
