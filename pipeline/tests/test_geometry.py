"""Unit tests on synthetic maps only: no GRID data is needed (or allowed) in tests."""
import math

import numpy as np

from tells.analyze import entropy_mm, predictability, wilson_lb
from tells.geometry import CELL_CM, Occupancy, _distance_to_wall, estimate_landing, main_component, march


def corridor(width_cm=600, length_cm=4000) -> Occupancy:
    """A straight corridor along +x: walkable for 0 <= y < width, 0 <= x < length."""
    w, h = int(length_cm / CELL_CM) + 20, int(width_cm / CELL_CM) + 20
    mask = np.zeros((h, w), bool)
    mask[10:10 + int(width_cm / CELL_CM), 10:10 + int(length_cm / CELL_CM)] = True
    occ = Occupancy("test", -10 * CELL_CM, -10 * CELL_CM, w, h, mask.astype(float), mask)
    occ.dist_to_wall = _distance_to_wall(mask)
    return occ


def test_march_stops_at_wall():
    occ = corridor(width_cm=600)
    # standing in the middle of the corridor, aiming straight at the +y wall 3 m away
    x, y, travelled, hit = march(occ, 1000, 300, 0, 1, 2500)
    assert hit
    assert abs(y - 600) <= CELL_CM
    assert abs(travelled - 300) <= CELL_CM


def test_march_respects_max_range():
    occ = corridor()
    _, _, travelled, hit = march(occ, 200, 300, 1, 0, 800)
    assert not hit
    assert travelled == 800


def test_trapwire_spans_corridor():
    occ = corridor(width_cm=600)
    res = estimate_landing(occ, "wall", 1000, 100, 0, 0.6, 0.8, 0.0, 2500, 150)
    assert res["ok"]
    assert abs(res["y"] - 600) <= CELL_CM
    # wire runs along the wall normal back across the corridor
    assert "x2" in res and abs(res["width"] - 600) <= 2 * CELL_CM


def test_floor_placement_uses_pitch_and_cap():
    occ = corridor(length_cm=6000)
    near = estimate_landing(occ, "floor", 500, 300, 0, 0.97, 0.0, -0.24, 800, 150)
    assert abs(near["range"] - 150 / 0.24 * 0.97) <= 20       # about 6 m
    level = estimate_landing(occ, "floor", 500, 300, 0, 1.0, 0.0, 0.0, 800, 150)
    assert level["range"] == 800                              # capped


def test_main_component_drops_far_cluster():
    rng = np.random.default_rng(0)
    main = rng.uniform(0, 5000, size=(5000, 2))
    far = rng.uniform(60000, 61000, size=(300, 2))
    pts = np.vstack([main, far])
    keep = main_component(pts[:, 0], pts[:, 1])
    assert keep[:5000].mean() > 0.99
    assert keep[5000:].mean() == 0


def test_wilson_ranks_bigger_samples_higher():
    assert wilson_lb(13, 14) > wilson_lb(3, 3)
    assert wilson_lb(0, 10) == 0
    assert 0 < wilson_lb(18, 30) < 18 / 30


def test_entropy_and_predictability():
    assert entropy_mm([10]) == 0
    assert math.isclose(entropy_mm([5, 5]), math.log(2) + 1 / 20)
    chans = [{"n": 10, "hNorm": 0.0}, {"n": 10, "hNorm": 1.0}, {"n": 20, "hNorm": 0.5}]
    assert math.isclose(predictability(chans), 0.5)
    assert predictability(chans[:2]) is None  # needs at least three habits
