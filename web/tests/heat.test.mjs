import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildHeat } from "../lib/heat.ts";

function makeMap(overrides = {}) {
  const w = overrides.w ?? 31;
  const h = overrides.h ?? 25;
  return {
    map: "test",
    games: 1,
    cell: 2,
    x0: -10,
    y0: 20,
    w,
    h,
    density: "",
    mask: "",
    zoneGrid: "",
    zones: [],
    sites: [],
    spawns: { attacker: [0, 0], defender: [0, 0] },
    densityArr: new Uint8Array(w * h),
    maskArr: new Uint8Array(w * h),
    zoneArr: new Int16Array(w * h),
    ...overrides,
  };
}

describe("buildHeat", () => {
  it("returns null for an empty points array", () => {
    const map = makeMap();
    assert.equal(buildHeat([], map, [51, 140, 237]), null);
  });

  it("builds a smoothed density grid peaking at a single cluster cell", () => {
    const map = makeMap({ w: 31, h: 25, cell: 2, x0: -10, y0: 20 });
    const color = [231, 102, 36];
    const px = 14;
    const py = 44;
    const points = [
      [px, py],
      [px + 0.5, py + 0.5],
      [px + 1.0, py + 0.25],
      [px + 0.25, py + 1.0],
    ];

    const heat = buildHeat(points, map, color);
    assert.ok(heat, "expected heat output for non-empty cluster");
    assert.ok(heat.values instanceof Float32Array);
    assert.equal(heat.factor, 2);
    assert.equal(heat.w, Math.ceil(map.w / 2));
    assert.equal(heat.h, Math.ceil(map.h / 2));
    assert.equal(heat.values.length, heat.w * heat.h);
    assert.deepEqual(heat.color, color);

    let maxVal = -Infinity;
    let maxIdx = -1;
    for (let i = 0; i < heat.values.length; i++) {
      const v = heat.values[i];
      assert.ok(Number.isFinite(v), `expected finite value at index ${i}`);
      assert.ok(v >= 0, `expected non-negative value at index ${i}`);
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }

    assert.ok(maxVal > 0, "expected positive peak density");
    const expectedGx = Math.floor((px - map.x0) / (map.cell * 2));
    const expectedGy = Math.floor((py - map.y0) / (map.cell * 2));
    assert.equal(maxIdx % heat.w, expectedGx, "peak x index should match cluster cell");
    assert.equal(Math.floor(maxIdx / heat.w), expectedGy, "peak y index should match cluster cell");
  });

  it("ignores out-of-bounds points without throwing and stays finite and non-negative", () => {
    const map = makeMap({ w: 20, h: 20, cell: 2, x0: 0, y0: 0 });
    const oobPoints = [
      [-100, -100],
      [-0.01, 10],
      [10, -0.01],
      [map.x0 + map.w * map.cell, 10],
      [10, map.y0 + map.h * map.cell],
      [9999, 9999],
    ];

    const heat = buildHeat(oobPoints, map, [51, 140, 237]);
    assert.ok(heat, "expected heat grid for non-empty input array");
    for (let i = 0; i < heat.values.length; i++) {
      const v = heat.values[i];
      assert.ok(Number.isFinite(v), `expected finite value at index ${i}`);
      assert.ok(v >= 0, `expected non-negative value at index ${i}`);
      assert.equal(v, 0, `expected zero density for out-of-bounds points at index ${i}`);
    }
  });

  it("is deterministic across repeated calls", () => {
    const map = makeMap({ w: 30, h: 24, cell: 2, x0: -10, y0: 20 });
    const points = [
      [2, 32],
      [6, 36],
      [18, 48],
      [18.5, 48.2],
      [10, 40],
    ];
    const first = buildHeat(points, map, [0, 168, 136]);
    const second = buildHeat(points, map, [0, 168, 136]);
    assert.deepEqual(second, first);
  });
});
