"""Synthetic unit tests for throw model, trapwire segment distance, callouts, and backtesting helpers.

Zero GRID data is used or allowed here.
"""
import math

import numpy as np

from tells.geometry import (
    CELL_CM,
    Occupancy,
    _distance_to_wall,
    apply_callout_override,
    point_to_segment_dist,
    wall_distance,
)
from tells.landings import _error_bins, _fit_ridge, build_features


def _room(w_cells=120, h_cells=40) -> Occupancy:
    mask = np.zeros((h_cells, w_cells), bool)
    mask[5:-5, 5:-5] = True
    occ = Occupancy("syn", 0.0, 0.0, w_cells, h_cells, mask.astype(float), mask)
    occ.dist_to_wall = _distance_to_wall(mask)
    return occ


def test_point_to_segment_dist_basic():
    # Segment along x from (0,0) to (1000,0)
    assert math.isclose(point_to_segment_dist(500, 300, 0, 0, 1000, 0), 300.0)
    assert math.isclose(point_to_segment_dist(-400, 0, 0, 0, 1000, 0), 400.0)
    assert math.isclose(point_to_segment_dist(1300, 400, 0, 0, 1000, 0), 500.0)
    # Missing far endpoint falls back to anchor point
    assert math.isclose(point_to_segment_dist(300, 400, 0, 0, None, None), 500.0)


def test_wall_distance_hits_edge():
    occ = _room(w_cells=100, h_cells=40)
    # Inside room at x=1000 cm (cell 20), y=1000 cm (cell 20); right wall is at cell 95 => 4750 cm
    d = wall_distance(occ, 1000.0, 1000.0, 1.0, 0.0, max_cm=4500.0)
    assert 3650.0 <= d <= 3850.0


def test_ridge_throw_model_converges_on_synthetic_arc():
    rng = np.random.default_rng(42)
    n = 300
    dz = rng.uniform(-0.3, 0.4, size=n)
    v_fwd = rng.uniform(-2.0, 5.5, size=n)
    vz = rng.uniform(-1.0, 1.0, size=n)
    wd = rng.uniform(10.0, 35.0, size=n)
    # True synthetic range ~ quadratic in dz + linear in v_fwd + mild noise
    true_r = 18.0 + 35.0 * dz - 40.0 * dz * dz + 0.9 * v_fwd + rng.normal(0, 0.8, size=n)
    X = build_features(dz, v_fwd, vz, wd)
    w = _fit_ridge(X[:240], true_r[:240])
    pred = X[240:] @ w
    med_err = float(np.median(np.abs(pred - true_r[240:])))
    base_err = float(np.median(np.abs(true_r[240:] - np.median(true_r[:240]))))
    assert med_err < 1.2
    assert med_err < base_err * 0.4


def test_error_bins_sum_correctly():
    errs = np.array([0.5, 2.9, 3.0, 5.8, 6.1, 9.9, 10.0, 15.2])
    bins = _error_bins(errs)
    assert [b["count"] for b in bins] == [2, 2, 2, 2]
    assert sum(b["count"] for b in bins) == len(errs)


def test_apply_callout_override():
    names = ["West Site", "East Site", "Mid Approach", "Attacker Spawn"]
    sites = ["West", "East"]
    override = {"sites": {"West": "A", "East": "B"}, "zones": {"2": "Mid Courtyard"}}
    new_names, new_sites = apply_callout_override(names, sites, override)
    assert new_sites == ["A", "B"]
    assert new_names[2] == "Mid Courtyard"
    assert new_names[3] == "Attacker Spawn"


def test_callout_dedupe_and_site_match():
    from tells.build_callouts import _dedupe_zone_names, match_sites
    grid_sites = [{"name": "West", "x": -2500, "y": -9200}, {"name": "East", "x": 6400, "y": -9300}]
    api = [
        {"superRegionName": "A", "regionName": "Site", "location": {"x": 6300, "y": -9200}},
        {"superRegionName": "C", "regionName": "Site", "location": {"x": -2400, "y": -9000}},
    ]
    assert match_sites(grid_sites, api) == {"East": "A", "West": "C"}
    zones = [{"id": 0, "x": 100, "y": 100}, {"id": 1, "x": 500, "y": 100}]
    deduped = _dedupe_zone_names({"0": "Mid Window", "1": "Mid Window"}, zones, [0, 0])
    assert deduped["0"] == "Mid Window (outer)" and deduped["1"] == "Mid Window (inner)"
