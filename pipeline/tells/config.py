"""Paths and constants shared by the TELLS pipeline.

The GRID data is licensed for the hackathon only and must never be committed.
It is read from a clone that sits *next to* this repository (or wherever
STL_DATA_DIR points). Everything derived from it is written to ``data/`` and
``web/public/data/``, both of which are git-ignored.
"""
from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("STL_DATA_DIR", REPO_ROOT.parent / "stl-hackathon-2026-grid-starter"))
WORK_DIR = Path(os.environ.get("TELLS_WORK_DIR", REPO_ROOT / "data"))
DB_PATH = WORK_DIR / "tells.duckdb"
WEB_DATA_DIR = Path(os.environ.get("TELLS_WEB_DATA_DIR", REPO_ROOT / "web" / "public" / "data"))
CALLOUTS_DIR = Path(__file__).resolve().parent / "callouts"

# Cloud9 team IDs in the GRID VALORANT feeds (meta/teams.csv).
C9_TEAM_IDS = {"79": "Cloud9", "3429": "Cloud9 GC"}
C9_GC_TEAM_ID = "3429"

# Core Sentinel placeables (spec's first priority), plus damage-validated thrown Sentinel utility.
# kind:
#   "wall"   = anchored to a wall the caster aims at (march 2D aim ray to wall)
#   "floor"  = placed on the floor where the caster aims (intersect 3D aim ray with floor)
#   "thrown" = ridge-regression throw model fitted to damage-event ground truth (landings.py)
PLACEABLES: dict[str, dict] = {
    "trapwire":  {"label": "Trapwire",         "agent": "Cypher",  "kind": "wall",   "category": "placeable", "max_range": 800},
    "spycam":    {"label": "Spycam",           "agent": "Cypher",  "kind": "wall",   "category": "placeable", "max_range": 1500},
    "alarmbot":  {"label": "Alarm bot",        "agent": "Killjoy", "kind": "floor",  "category": "placeable", "max_range": 800},
    "turret":    {"label": "Turret",           "agent": "Killjoy", "kind": "floor",  "category": "placeable", "max_range": 1000},
    "nanoswarm": {"label": "Nanoswarm",        "agent": "Killjoy", "kind": "thrown", "category": "placeable", "max_range": 4500},
    "shear":     {"label": "Shear wall",       "agent": "Vyse",    "kind": "floor",  "category": "placeable", "max_range": 800},
    "razorvine": {"label": "Razorvine",        "agent": "Vyse",    "kind": "thrown", "category": "placeable", "max_range": 4500},
    "trademark": {"label": "Trip (Trademark)", "agent": "Chamber", "kind": "floor",  "category": "placeable", "max_range": 800},
}

# Additional thrown / damaging stall utility modeled with the validated per-ability throw model.
THROWN_UTILITY: dict[str, dict] = {
    "snake-bite":   {"label": "Snake Bite",   "agent": "Viper",     "kind": "thrown", "category": "thrown", "max_range": 4500},
    "incendiary":   {"label": "Incendiary",   "agent": "Brimstone", "kind": "thrown", "category": "thrown", "max_range": 4500},
    "hot-hands":    {"label": "Hot Hands",    "agent": "Phoenix",   "kind": "thrown", "category": "thrown", "max_range": 4500},
    "paint-shells": {"label": "Paint Shells", "agent": "Raze",      "kind": "thrown", "category": "thrown", "max_range": 4500},
    "frag-ment":    {"label": "FRAG/ment",    "agent": "KAY/O",     "kind": "thrown", "category": "thrown", "max_range": 4500},
    "mosh-pit":     {"label": "Mosh Pit",     "agent": "Gekko",     "kind": "thrown", "category": "thrown", "max_range": 4500},
    "shock-bolt":   {"label": "Shock Bolt",   "agent": "Sova",      "kind": "thrown", "category": "thrown", "max_range": 5000},
}

# Unified ordered utility dictionary exported to index.json.
ALL_UTILITY: dict[str, dict] = {**PLACEABLES, **THROWN_UTILITY}

# Attacker clearing / info abilities counted in anti-strat evidence against heavily trapped zones.
CLEARING_ABILITIES: tuple[str, ...] = (
    "shock-bolt", "paint-shells", "frag-ment", "prowler", "owl-drone",
    "recon-bolt", "haunt", "aftershock", "guided-salvo", "mosh-pit",
    "snake-bite", "nanoswarm", "incendiary", "hot-hands", "razorvine",
)

# Round-time windows used by the judges' own example ("0-20 s vs 20-40 s").
TIME_WINDOWS = [(0, 20), (20, 40), (40, 100)]

# Approximate eye height above the supplement's position z (cm). Used to intersect a
# downward aim ray with the floor.
EYE_HEIGHT_CM = 150.0
