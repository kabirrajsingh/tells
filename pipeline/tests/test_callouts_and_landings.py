"""Synthetic unit tests for callout overrides and landing model edge cases.

Zero GRID data is used or allowed here.
"""
from __future__ import annotations

import json
import math

import numpy as np

from tells.build_callouts import build_map_override, dedupe_zone_names, match_sites
from tells.geometry import Occupancy, apply_callout_override, distance_to_wall, load_callout_override
from tells.landings import (
    ThrowModel,
    error_bins,
    fit_and_validate_throw_models,
    predict_thrown,
    validate_trapwire,
)


def _make_room(w_cells: int = 80, h_cells: int = 40) -> Occupancy:
    mask = np.zeros((h_cells, w_cells), bool)
    mask[4:-4, 4:-4] = True
    occ = Occupancy("syn", 0.0, 0.0, w_cells, h_cells, mask.astype(float), mask)
    occ.dist_to_wall = distance_to_wall(mask)
    return occ


class _FakeResult:
    """Minimal stand-in for a DuckDB query result in unit tests."""

    def __init__(self, rows: list | None = None, columns: dict | None = None) -> None:
        self._rows = rows if rows is not None else []
        self._columns = columns if columns is not None else {}

    def fetchall(self) -> list:
        return self._rows

    def fetchnumpy(self) -> dict:
        return self._columns


class _FakeCon:
    """Minimal stand-in for a DuckDB connection returning canned synthetic results."""

    def __init__(self, rows: list | None = None, columns: dict | None = None) -> None:
        self._result = _FakeResult(rows=rows, columns=columns)

    def execute(self, query: str, params: dict | None = None) -> _FakeResult:
        _ = (query, params)
        return self._result


def test_build_map_override_centroid_matching_and_spawns():
    map_doc = {
        "map": "synmap",
        "sites": [
            {"name": "West", "x": 100.0, "y": 100.0},
            {"name": "East", "x": 3000.0, "y": 100.0},
        ],
        "spawns": {"attacker": [1500.0, -2000.0]},
        "zones": [
            {"id": 0, "name": "West Site", "x": 120.0, "y": 110.0},
            {"id": 1, "name": "East Site", "x": 3050.0, "y": 90.0},
            {"id": 2, "name": "Attacker Spawn", "x": 1500.0, "y": -1900.0},
            {"id": 3, "name": "Mid Approach", "x": 1400.0, "y": -500.0},
            {"id": 4, "name": "Mid Link", "x": 1600.0, "y": 0.0},
        ],
    }
    api_callouts = [
        {"superRegionName": "A", "regionName": "Site", "location": {"x": 3010.0, "y": 105.0}},
        {"superRegionName": "B", "regionName": "Site", "location": {"x": 110.0, "y": 95.0}},
        {"superRegionName": "Mid", "regionName": "Link", "location": {"x": 1500.0, "y": -200.0}},
        {"superRegionName": "Attacker", "regionName": "Spawn", "location": {"x": 1500.0, "y": -1950.0}},
    ]
    override = build_map_override(map_doc, api_callouts)
    assert override["sites"] == {"East": "A", "West": "B"}
    assert override["zones"]["0"] == "B Site"
    assert override["zones"]["1"] == "A Site"
    assert override["zones"]["2"] == "Attacker Spawn"
    # Both non-spawn mid zones share "Mid Link", so they get outer/inner tags relative to attacker spawn.
    assert override["zones"]["3"] == "Mid Link (outer)"
    assert override["zones"]["4"] == "Mid Link (inner)"


def test_build_map_override_fallback_without_other_refs():
    map_doc = {
        "map": "fallback",
        "sites": [{"name": "North", "x": 500.0, "y": 500.0}],
        "spawns": {"attacker": [0.0, 0.0]},
        "zones": [
            {"id": 0, "name": "North Site", "x": 900.0, "y": 900.0},  # >150 cm from site centroid
            {"id": 1, "name": "Mid Courtyard", "x": 200.0, "y": 100.0},
        ],
    }
    override = build_map_override(map_doc, [])
    assert override["sites"] == {}
    assert override["zones"] == {"0": "North Site", "1": "Mid Courtyard"}
    assert match_sites(map_doc["sites"], []) == {}


def test_dedupe_zone_names_three_way_compass_tags():
    zones = [
        {"id": 0, "x": 100.0, "y": 0.0},
        {"id": 1, "x": -100.0, "y": 0.0},
        {"id": 2, "x": 0.0, "y": 100.0},
    ]
    names = {"0": "Mid", "1": "Mid", "2": "Mid"}
    deduped = dedupe_zone_names(names, zones, [0.0, -500.0])
    assert deduped["0"] == "Mid (east)"
    assert deduped["1"] == "Mid (west)"
    assert deduped["2"] == "Mid (north)"


def test_load_and_apply_callout_override_precedence(tmp_path):
    assert load_callout_override("haven", None) is None
    assert load_callout_override("haven", tmp_path) is None
    bad_file = tmp_path / "haven.json"
    bad_file.write_text("{not valid json", encoding="utf-8")
    assert load_callout_override("haven", tmp_path) is None

    valid_file = tmp_path / "haven.json"
    valid_file.write_text(json.dumps({"sites": {"West": "C"}, "zones": {"1": "C Lobby"}}), encoding="utf-8")
    loaded = load_callout_override("haven", tmp_path)
    assert loaded == {"sites": {"West": "C"}, "zones": {"1": "C Lobby"}}

    # Name key takes precedence over index key; invalid/blank zone keys are ignored safely.
    new_names, new_sites = apply_callout_override(
        ["West Site", "Mid Approach", "East Site"],
        ["West", "East"],
        {"sites": {"West": "C", "0": "Ignored", "1": "A"}, "zones": {"1": "C Lobby", "bad": "Nope", "99": "OOB", "2": ""}},
    )
    assert new_sites == ["C", "A"]
    assert new_names == ["West Site", "C Lobby", "East Site"]

    # List-based site override works too.
    _, list_sites = apply_callout_override(["Z0"], ["West", "East"], {"sites": ["A", "B"]})
    assert list_sites == ["A", "B"]


def test_predict_thrown_zero_direction_fallback():
    occ = _make_room()
    model = ThrowModel(ability="snake-bite", weights=np.zeros(9, dtype=float))
    lx, ly, rng_cm, ok = predict_thrown(model, occ, 500.0, 600.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    assert not ok
    assert (lx, ly, rng_cm) == (500.0, 600.0, 0.0)


def test_predict_thrown_clamps_to_range_and_map_bounds():
    occ = _make_room(w_cells=40, h_cells=20)
    # Huge positive intercept pushes predicted range above max_range_m and past map east edge.
    far_weights = np.zeros(9, dtype=float)
    far_weights[0] = 200.0
    far_model = ThrowModel(ability="paint-shells", weights=far_weights, min_range_m=2.0, max_range_m=15.0)
    lx, ly, rng_cm, ok = predict_thrown(far_model, occ, 1800.0, 500.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    assert ok
    assert math.isclose(rng_cm, 1500.0)
    assert math.isclose(lx, (occ.w - 1) * 50.0)
    assert math.isclose(ly, 500.0)

    # Negative intercept clamps down to min_range_m.
    near_weights = np.zeros(9, dtype=float)
    near_weights[0] = -10.0
    near_model = ThrowModel(ability="paint-shells", weights=near_weights, min_range_m=2.0, max_range_m=15.0)
    nx, ny, near_rng_cm, near_ok = predict_thrown(near_model, occ, 500.0, 500.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    assert near_ok
    assert math.isclose(near_rng_cm, 200.0)
    assert math.isclose(nx, 700.0)
    assert math.isclose(ny, 500.0)


def test_error_bins_empty_input():
    bins = error_bins(np.array([], dtype=float))
    assert [b["label"] for b in bins] == ["0-3 m", "3-6 m", "6-10 m", "10 m+"]
    assert [b["count"] for b in bins] == [0, 0, 0, 0]


def test_validate_and_fit_empty_or_small_inputs():
    empty_con = _FakeCon(rows=[], columns={"px": np.array([], dtype=float)})
    assert validate_trapwire(empty_con, {}) is None
    models, validation = fit_and_validate_throw_models(empty_con, {})
    assert models == {}
    assert validation == []
