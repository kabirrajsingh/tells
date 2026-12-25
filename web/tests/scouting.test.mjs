import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterTellsBySite,
  summarizeOperatorSide,
  summarizeUtilityByAbility,
  summarizeUtilityTiming,
  tellLiftPp,
} from "../lib/scouting.ts";

function makeRow(abilityIdx, t, roundKey, won) {
  // [ability, side, t, player, lx, ly, x2, y2, zone, px, py, roundKey, won]
  return [abilityIdx, 1, t, 0, 10, 20, null, null, 2, 5, 10, roundKey, won];
}

const placeables = [
  { id: "turret", label: "Turret", agent: "killjoy", kind: "floor", category: "placeable", max_range: 10 },
  { id: "trapwire", label: "Trapwire", agent: "cypher", kind: "wall", category: "placeable", max_range: 8 },
  { id: "molly", label: "Nanoswarm", agent: "killjoy", kind: "thrown", category: "thrown", max_range: 30 },
];

describe("summarizeUtilityByAbility", () => {
  it("returns empty array for empty placements", () => {
    assert.deepEqual(summarizeUtilityByAbility([], placeables), []);
  });

  it("dedupes casts per roundKey, preserves placeables order, and omits 0-cast abilities", () => {
    const rows = [
      makeRow(2, 12, 101, 1),
      makeRow(2, 24, 101, 1), // same round as above
      makeRow(2, 18, 102, 0),
      makeRow(0, -5, 101, 1),
      makeRow(0, 15, 101, 1), // same round as above
      makeRow(0, -3, 103, 1),
      makeRow(0, -4, 104, 0),
      makeRow(99, 5, 200, 1), // out-of-range index ignored
    ];
    assert.deepEqual(summarizeUtilityByAbility(rows, placeables), [
      {
        idx: 0,
        id: "turret",
        label: "Turret",
        agent: "killjoy",
        kind: "floor",
        casts: 4,
        rounds: 3,
        wins: 2,
        winRate: 2 / 3,
      },
      {
        idx: 2,
        id: "molly",
        label: "Nanoswarm",
        agent: "killjoy",
        kind: "thrown",
        casts: 3,
        rounds: 2,
        wins: 1,
        winRate: 0.5,
      },
    ]);
  });
});

describe("summarizeUtilityTiming", () => {
  it("returns all zero buckets when placements are empty", () => {
    assert.deepEqual(summarizeUtilityTiming([]), [
      { id: "buy", label: "Buy", casts: 0, share: 0 },
      { id: "0-20", label: "0–20 s", casts: 0, share: 0 },
      { id: "20-40", label: "20–40 s", casts: 0, share: 0 },
      { id: "40+", label: "40 s+", casts: 0, share: 0 },
    ]);
  });

  it("assigns boundary timestamps accurately", () => {
    const rows = [
      makeRow(0, -0.1, 1, 1), // buy
      makeRow(0, 0, 2, 1),    // 0-20
      makeRow(0, 19.9, 3, 0), // 0-20
      makeRow(0, 20, 4, 1),   // 20-40
      makeRow(0, 39.9, 5, 0), // 20-40
      makeRow(0, 40, 6, 1),   // 40+
    ];
    assert.deepEqual(summarizeUtilityTiming(rows), [
      { id: "buy", label: "Buy", casts: 1, share: 1 / 6 },
      { id: "0-20", label: "0–20 s", casts: 2, share: 2 / 6 },
      { id: "20-40", label: "20–40 s", casts: 2, share: 2 / 6 },
      { id: "40+", label: "40 s+", casts: 1, share: 1 / 6 },
    ]);
  });
});

describe("summarizeOperatorSide", () => {
  it("detects anchor shift and computes rates", () => {
    const op = {
      byBuy: { full: { rounds: 10, op: 5 }, half: { rounds: 4, op: 1 }, eco: { rounds: 2, op: 0 } },
      opRounds: 6,
      holders: [{ player: 0, rounds: 6 }],
      windows: [
        { window: "0–20 s", rounds: 5, aggressive: 2, zones: [{ zone: 3, k: 4 }], points: [] },
        { window: "20–40 s", rounds: 4, aggressive: 1, zones: [{ zone: 3, k: 3 }], points: [] },
      ],
      firstDuels: { n: 4, won: 3 },
      kills: [],
    };
    assert.deepEqual(summarizeOperatorSide(op), {
      totalRounds: 16,
      opRounds: 6,
      opRate: 6 / 16,
      duelWinRate: 0.75,
      shift: { kind: "anchor", fromZone: 3, toZone: 3 },
    });
  });

  it("detects rotate shift when top zone changes across windows", () => {
    const op = {
      byBuy: { full: { rounds: 8, op: 4 } },
      opRounds: 4,
      holders: [],
      windows: [
        { window: "0–20 s", rounds: 3, aggressive: 1, zones: [{ zone: 1, k: 2 }], points: [] },
        { window: "20–40 s", rounds: 3, aggressive: 0, zones: [{ zone: 4, k: 2 }], points: [] },
      ],
      firstDuels: { n: 2, won: 0 },
      kills: [],
    };
    assert.deepEqual(summarizeOperatorSide(op), {
      totalRounds: 8,
      opRounds: 4,
      opRate: 0.5,
      duelWinRate: 0,
      shift: { kind: "rotate", fromZone: 1, toZone: 4 },
    });
  });

  it("returns null shift when either window has fewer than 3 rounds or is missing zones", () => {
    const lowWindow = {
      byBuy: { full: { rounds: 5, op: 2 } },
      opRounds: 2,
      holders: [],
      windows: [
        { window: "0–20 s", rounds: 3, aggressive: 1, zones: [{ zone: 1, k: 2 }], points: [] },
        { window: "20–40 s", rounds: 2, aggressive: 0, zones: [{ zone: 4, k: 2 }], points: [] },
      ],
      firstDuels: { n: 0, won: 0 },
      kills: [],
    };
    assert.equal(summarizeOperatorSide(lowWindow).shift, null);
    assert.equal(summarizeOperatorSide(lowWindow).duelWinRate, null);

    const noZones = {
      byBuy: { full: { rounds: 5, op: 3 } },
      opRounds: 3,
      holders: [],
      windows: [
        { window: "0–20 s", rounds: 3, aggressive: 1, zones: [], points: [] },
        { window: "20–40 s", rounds: 3, aggressive: 0, zones: [{ zone: 4, k: 2 }], points: [] },
      ],
      firstDuels: { n: 0, won: 0 },
      kills: [],
    };
    assert.equal(summarizeOperatorSide(noZones).shift, null);
  });

  it("handles zero rounds safely", () => {
    const empty = {
      byBuy: {},
      opRounds: 0,
      holders: [],
      windows: [],
      firstDuels: { n: 0, won: 0 },
      kills: [],
    };
    assert.deepEqual(summarizeOperatorSide(empty), {
      totalRounds: 0,
      opRounds: 0,
      opRate: null,
      duelWinRate: null,
      shift: null,
    });
  });
});

describe("tellLiftPp", () => {
  it("computes positive, zero, negative, and rounded lift", () => {
    assert.equal(tellLiftPp(7, 10, 0.45), 25);
    assert.equal(tellLiftPp(5, 10, 0.5), 0);
    assert.equal(tellLiftPp(3, 10, 0.52), -22);
    assert.equal(tellLiftPp(2, 3, 0.5), 17);
  });

  it("guards against n === 0", () => {
    assert.equal(tellLiftPp(0, 0, 0.4), 0);
  });
});

describe("filterTellsBySite", () => {
  const sampleTells = [
    { agent: "omen", ability: "dark cover", zone: 1, site: 0, k: 6, n: 8, base: 0.4, strength: 1.5, text: "A tell" },
    { agent: "sova", ability: "recon bolt", zone: 3, site: 1, k: 7, n: 9, base: 0.35, strength: 1.7, text: "B tell" },
    { agent: "viper", ability: "poison cloud", zone: 2, site: 0, k: 5, n: 6, base: 0.4, strength: 1.3, text: "A tell 2" },
  ];

  it("returns [] for undefined tells", () => {
    assert.deepEqual(filterTellsBySite(undefined, null), []);
    assert.deepEqual(filterTellsBySite(undefined, 0), []);
  });

  it("returns all tells when siteIdx is null", () => {
    assert.deepEqual(filterTellsBySite(sampleTells, null), sampleTells);
  });

  it("filters tells to the requested site index", () => {
    assert.deepEqual(
      filterTellsBySite(sampleTells, 0).map((t) => t.text),
      ["A tell", "A tell 2"],
    );
    assert.deepEqual(
      filterTellsBySite(sampleTells, 1).map((t) => t.text),
      ["B tell"],
    );
    assert.deepEqual(filterTellsBySite(sampleTells, 2), []);
  });
});
