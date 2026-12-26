import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildOperatorBrief,
  buildPredictBrief,
  buildTellCallouts,
  buildUtilityBrief,
  filterTellsBySite,
  formatSignedPp,
  summarizeOperatorKills,
  summarizeOperatorSide,
  summarizeUtilityByAbility,
  summarizeUtilityTiming,
  summarizeZoneImpact,
  tellLiftPp,
} from "../lib/scouting.ts";

function makeRow(abilityIdx, t, roundKey, won, zone = 2) {
  // [ability, side, t, player, lx, ly, x2, y2, zone, px, py, roundKey, won]
  return [abilityIdx, 1, t, 0, 10, 20, null, null, zone, 5, 10, roundKey, won];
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

  it("uses sum of byBuy op counts on double-Operator rounds and falls back when byBuy is empty", () => {
    const doubleOp = {
      byBuy: {
        full: { rounds: 100, op: 40 },
        half: { rounds: 33, op: 7 },
        eco: { rounds: 20, op: 1 },
      },
      opRounds: 49,
      holders: [
        { player: 0, rounds: 35 },
        { player: 1, rounds: 14 },
      ],
      windows: [],
      firstDuels: { n: 0, won: 0 },
      kills: [],
    };
    const res = summarizeOperatorSide(doubleOp);
    assert.equal(res.totalRounds, 153);
    assert.equal(res.opRounds, 48);
    assert.equal(res.opRate, 48 / 153);

    const emptyByBuy = {
      byBuy: {},
      opRounds: 5,
      holders: [{ player: 0, rounds: 5 }],
      windows: [],
      firstDuels: { n: 0, won: 0 },
      kills: [],
    };
    const fallbackRes = summarizeOperatorSide(emptyByBuy);
    assert.equal(fallbackRes.totalRounds, 0);
    assert.equal(fallbackRes.opRounds, 5);
    assert.equal(fallbackRes.opRate, null);
  });
});

describe("summarizeZoneImpact", () => {
  it("computes positive delta and dedupes multiple placements per roundKey", () => {
    const rows = [
      makeRow(0, 5, 1, 1, 3),
      makeRow(1, 12, 1, 1, 3), // duplicate round in same zone
      makeRow(0, 5, 2, 1, 3),
      makeRow(0, 5, 3, 1, 3),
      makeRow(0, 5, 4, 0, 3),
      makeRow(0, 5, 5, 1, 7), // different zone ignored
    ];
    // with: 3/4 (75%), total: 5/10 -> without: 2/6 (33.33%), delta = round(41.67) = 42
    assert.deepEqual(summarizeZoneImpact(rows, 3, 10, 5), {
      zoneId: 3,
      withRounds: 4,
      withWins: 3,
      withoutRounds: 6,
      withoutWins: 2,
      deltaPp: 42,
    });
  });

  it("computes negative delta", () => {
    const rows = [
      makeRow(0, 5, 1, 0, 4),
      makeRow(0, 5, 2, 0, 4),
      makeRow(0, 5, 3, 1, 4),
      makeRow(0, 5, 4, 0, 4),
    ];
    // with: 1/4 (25%), total: 6/10 -> without: 5/6 (83.33%), delta = round(-58.33) = -58
    assert.deepEqual(summarizeZoneImpact(rows, 4, 10, 6), {
      zoneId: 4,
      withRounds: 4,
      withWins: 1,
      withoutRounds: 6,
      withoutWins: 5,
      deltaPp: -58,
    });
  });

  it("returns null when withRounds < 3 or withoutRounds < 3", () => {
    const twoRows = [makeRow(0, 5, 1, 1, 2), makeRow(0, 5, 2, 0, 2)];
    assert.equal(summarizeZoneImpact(twoRows, 2, 10, 5), null);

    const fourRows = [
      makeRow(0, 5, 1, 1, 2),
      makeRow(0, 5, 2, 1, 2),
      makeRow(0, 5, 3, 0, 2),
      makeRow(0, 5, 4, 0, 2),
    ];
    assert.equal(summarizeZoneImpact(fourRows, 2, 6, 3), null);
  });

  it("returns null on invalid or overflow win bounds", () => {
    const rows = [
      makeRow(0, 5, 1, 1, 5),
      makeRow(0, 5, 2, 1, 5),
      makeRow(0, 5, 3, 1, 5),
    ];
    // withoutWins = 2 - 3 = -1 < 0
    assert.equal(summarizeZoneImpact(rows, 5, 10, 2), null);
    // withoutRounds = 6 - 3 = 3, withoutWins = 7 - 3 = 4 > 3
    assert.equal(summarizeZoneImpact(rows, 5, 6, 7), null);
  });
});

describe("formatSignedPp", () => {
  it("formats positive, negative with Unicode minus, zero, and -0", () => {
    assert.equal(formatSignedPp(12), "+12 pp");
    assert.equal(formatSignedPp(-8), "\u22128 pp");
    assert.equal(formatSignedPp(0), "0 pp");
    assert.equal(formatSignedPp(-0), "0 pp");
  });

  it("falls back safely to 0 pp for non-finite numbers", () => {
    assert.equal(formatSignedPp(Number.NaN), "0 pp");
    assert.equal(formatSignedPp(Number.POSITIVE_INFINITY), "0 pp");
    assert.equal(formatSignedPp(Number.NEGATIVE_INFINITY), "0 pp");
  });

  it("formats tellLiftPp -0 and NaN results as 0 pp", () => {
    assert.equal(Object.is(tellLiftPp(1, 2, 0.5001), -0), true);
    assert.equal(formatSignedPp(tellLiftPp(1, 2, 0.5001)), "0 pp");
    assert.equal(formatSignedPp(tellLiftPp(5, 10, Number.NaN)), "0 pp");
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

describe("summarizeOperatorKills", () => {
  it("returns empty summary for empty kills array", () => {
    assert.deepEqual(summarizeOperatorKills([]), {
      total: 0,
      medianSec: null,
      buckets: [
        { id: "0-20", label: "0–20 s", count: 0, share: 0 },
        { id: "20-40", label: "20–40 s", count: 0, share: 0 },
        { id: "40+", label: "40 s+", count: 0, share: 0 },
      ],
    });
  });

  it("computes rounded median for odd and even counts", () => {
    const odd = summarizeOperatorKills([
      [0, 0, 42],
      [1, 1, 10],
      [2, 2, 25.6],
    ]);
    assert.equal(odd.total, 3);
    assert.equal(odd.medianSec, 26);

    const even = summarizeOperatorKills([
      [0, 0, 5],
      [1, 1, 10],
      [2, 2, 15],
      [3, 3, 50],
    ]);
    assert.equal(even.total, 4);
    assert.equal(even.medianSec, 13);
  });

  it("assigns boundary and negative timestamps accurately and shares sum to 1", () => {
    const summary = summarizeOperatorKills([
      [0, 0, -2],   // 0-20
      [0, 0, 0],    // 0-20
      [0, 0, 19.9], // 0-20
      [0, 0, 20],   // 20-40
      [0, 0, 39.9], // 20-40
      [0, 0, 40],   // 40+
    ]);
    assert.equal(summary.total, 6);
    assert.equal(summary.medianSec, 20);
    assert.deepEqual(summary.buckets, [
      { id: "0-20", label: "0–20 s", count: 3, share: 3 / 6 },
      { id: "20-40", label: "20–40 s", count: 2, share: 2 / 6 },
      { id: "40+", label: "40 s+", count: 1, share: 1 / 6 },
    ]);
    const shareSum = summary.buckets.reduce((sum, b) => sum + b.share, 0);
    assert.ok(Math.abs(shareSum - 1) < 1e-12);
  });

  it("ignores non-finite timestamps", () => {
    const mixed = summarizeOperatorKills([
      [0, 0, Number.NaN],
      [0, 0, Number.POSITIVE_INFINITY],
      [0, 0, Number.NEGATIVE_INFINITY],
      [0, 0, 12],
      [0, 0, 30],
    ]);
    assert.equal(mixed.total, 2);
    assert.equal(mixed.medianSec, 21);
    assert.deepEqual(
      mixed.buckets.map((b) => b.count),
      [1, 1, 0],
    );

    const onlyInvalid = summarizeOperatorKills([
      [0, 0, Number.NaN],
      [0, 0, Number.POSITIVE_INFINITY],
    ]);
    assert.equal(onlyInvalid.total, 0);
    assert.equal(onlyInvalid.medianSec, null);
    assert.deepEqual(
      onlyInvalid.buckets.map((b) => b.share),
      [0, 0, 0],
    );
  });
});

describe("buildTellCallouts", () => {
  const posTell = { agent: "omen", ability: "dark cover", zone: 1, site: 0, k: 7, n: 10, base: 0.45, strength: 1.5, text: "RAW_PLACEHOLDER_A" };
  const zeroTell = { agent: "sova", ability: "recon bolt", zone: 2, site: 1, k: 5, n: 10, base: 0.5, strength: 1.0, text: "RAW_PLACEHOLDER_B" };
  const negTell = { agent: "viper", ability: "poison cloud", zone: 3, site: 0, k: 3, n: 10, base: 0.52, strength: 0.4, text: "RAW_PLACEHOLDER_C" };

  it("returns empty string for empty tells", () => {
    assert.equal(buildTellCallouts([], "Ascent DEF", (tl) => tl.text), "");
  });

  it("formats singular header and positive lift", () => {
    assert.equal(
      buildTellCallouts([posTell], "Ascent DEF", () => "Smoke A Main -> A hit"),
      [
        "Ascent DEF (1 tell, early cue ≤15 s):",
        "- Smoke A Main -> A hit [+25 pp vs usual]",
        "Generated by TELLS · Ranked by 90% Wilson lower bound.",
      ].join("\n"),
    );
  });

  it("formats plural header, zero lift, negative lift, and preserves renderLine redaction", () => {
    const out = buildTellCallouts(
      [zeroTell, negTell],
      "Haven ATK",
      (tl) => `Redacted cue (site ${tl.site})`,
    );
    assert.equal(
      out,
      [
        "Haven ATK (2 tells, early cue ≤15 s):",
        "- Redacted cue (site 1) [0 pp vs usual]",
        "- Redacted cue (site 0) [−22 pp vs usual]",
        "Generated by TELLS · Ranked by 90% Wilson lower bound.",
      ].join("\n"),
    );
    assert.ok(!out.includes("RAW_PLACEHOLDER_B"));
    assert.ok(!out.includes("RAW_PLACEHOLDER_C"));
  });
});

describe("buildPredictBrief", () => {
  it("returns empty string when defPi, atkPi, and habits are all empty", () => {
    assert.equal(
      buildPredictBrief({ headerLabel: "Ascent", habits: [] }),
      "",
    );
    assert.equal(
      buildPredictBrief({ headerLabel: "Ascent", defPi: null, atkPi: null, habits: [] }),
      "",
    );
  });

  it("formats both sides with >=0.5 and <0.5 percentiles and caps habits at 6", () => {
    const habits = Array.from({ length: 8 }, (_, i) => ({
      sideLabel: i % 2 === 0 ? "DEF" : "ATK",
      label: `Habit ${i + 1}`,
      k: i + 1,
      n: 10,
    }));
    const out = buildPredictBrief({
      headerLabel: "Ascent (All)",
      defPi: { value: 0.724, rounds: 40, percentile: 0.5, of: 12 },
      atkPi: { value: 0.316, rounds: 38, percentile: 0.27, of: 12 },
      habits,
    });
    assert.equal(
      out,
      [
        "Ascent (All) — Predictability brief:",
        "Defence PI: 72/100 (n=40 rds · more predictable than 50% of 12 profiles)",
        "Attack PI: 32/100 (n=38 rds · less predictable than 73% of 12 profiles)",
        "- [DEF] Habit 1 (1/10, 10%)",
        "- [ATK] Habit 2 (2/10, 20%)",
        "- [DEF] Habit 3 (3/10, 30%)",
        "- [ATK] Habit 4 (4/10, 40%)",
        "- [DEF] Habit 5 (5/10, 50%)",
        "- [ATK] Habit 6 (6/10, 60%)",
        "Generated by TELLS · Miller–Madow entropy PI (0–100).",
      ].join("\n"),
    );
    assert.ok(!out.includes("Habit 7"));
    assert.ok(!out.includes("Habit 8"));
  });

  it("handles single-side missing, omitted percentile/of, and n === 0 guard", () => {
    const out = buildPredictBrief({
      headerLabel: "Haven",
      defPi: null,
      atkPi: { value: 0.64, rounds: 24 },
      habits: [
        { sideLabel: "ATK", label: "Zero sample habit", k: 0, n: 0 },
        { sideLabel: "DEF", label: "A anchor hold", k: 2, n: 3 },
      ],
    });
    assert.equal(
      out,
      [
        "Haven — Predictability brief:",
        "Attack PI: 64/100 (n=24 rds)",
        "- [ATK] Zero sample habit (0/0)",
        "- [DEF] A anchor hold (2/3, 67%)",
        "Generated by TELLS · Miller–Madow entropy PI (0–100).",
      ].join("\n"),
    );
    assert.ok(!out.includes("Defence PI:"));
    assert.ok(!out.includes("NaN"));
  });

  it("preserves caller-provided ?demo=1 redaction with zero raw placeholders", () => {
    const rawPlaceholders = ["RAW_PLAYER_X", "RAW_TEAM_Y", "RAW_MATCH_Z"];
    const out = buildPredictBrief({
      headerLabel: "Opponent (Demo)",
      defPi: { value: 0.58, rounds: 18, percentile: 0.78, of: 9 },
      atkPi: null,
      habits: [
        { sideLabel: "DEF", label: "Redacted anchor pattern", k: 7, n: 9 },
      ],
    });
    assert.ok(out.includes("Opponent (Demo) — Predictability brief:"));
    assert.ok(out.includes("Redacted anchor pattern (7/9, 78%)"));
    for (const raw of rawPlaceholders) {
      assert.ok(!out.includes(raw), `unexpected raw placeholder leaked: ${raw}`);
    }
  });
});

describe("buildOperatorBrief", () => {
  it("returns empty string for empty or zero input", () => {
    assert.equal(
      buildOperatorBrief({
        headerLabel: "Ascent DEF",
        opRounds: 0,
        totalRounds: 0,
        duelWon: 0,
        duelTotal: 0,
        shiftLabel: null,
        buyLines: [],
        holders: [],
        killTotal: 0,
        killMedianSec: null,
        killBuckets: [],
      }),
      "",
    );
    assert.equal(
      buildOperatorBrief({
        headerLabel: "Ascent DEF",
        opRounds: 0,
        totalRounds: -1,
        duelWon: 0,
        duelTotal: 0,
        shiftLabel: "A Main → A Site",
        buyLines: [{ label: "Full", op: 0, rounds: 0 }],
        holders: [{ name: "Player 1", rounds: 0, totalHolds: 0 }],
        killTotal: 0,
        killMedianSec: null,
        killBuckets: [],
      }),
      "",
    );
  });

  it("formats full brief with presence, duels, shift, buys, holders capped at 3, and kill timing", () => {
    const out = buildOperatorBrief({
      headerLabel: "Ascent DEF",
      opRounds: 12,
      totalRounds: 30,
      duelWon: 5,
      duelTotal: 8,
      shiftLabel: "Rotate (A Main → B Main)",
      buyLines: [
        { label: "Full", op: 10, rounds: 20 },
        { label: "Half", op: 2, rounds: 10 },
      ],
      holders: [
        { name: "Alice", rounds: 7, totalHolds: 12 },
        { name: "Bob", rounds: 3, totalHolds: 12 },
        { name: "Carol", rounds: 1, totalHolds: 12 },
        { name: "Dave", rounds: 1, totalHolds: 12 },
      ],
      killTotal: 9,
      killMedianSec: 24,
      killBuckets: [
        { label: "0–20 s", count: 3 },
        { label: "20–40 s", count: 4 },
        { label: "40 s+", count: 2 },
      ],
    });
    assert.equal(
      out,
      [
        "Ascent DEF — Operator brief:",
        "Op presence: 12/30 rds (40%)",
        "Opening duels (any weapon): 5/8 won (63%)",
        "0–20 → 20–40 s: Rotate (A Main → B Main)",
        "By buy: Full 10/20 (50%) · Half 2/10 (20%)",
        "Holders: Alice 7/12 (58%) · Bob 3/12 (25%) · Carol 1/12 (8%)",
        "Op-weapon kills: 9 · median 24 s (0–20 s 3/9 · 20–40 s 4/9 · 40 s+ 2/9)",
        "Generated by TELLS · Every stat shows exact k/n evidence.",
      ].join("\n"),
    );
    assert.ok(!out.includes("Dave"));
  });

  it("formats sparse input cleanly with no NaN and handles zero denominators", () => {
    const out = buildOperatorBrief({
      headerLabel: "Haven ATK",
      opRounds: 2,
      totalRounds: 10,
      duelWon: 0,
      duelTotal: 0,
      shiftLabel: null,
      buyLines: [],
      holders: [],
      killTotal: 0,
      killMedianSec: null,
      killBuckets: [],
    });
    assert.equal(
      out,
      [
        "Haven ATK — Operator brief:",
        "Op presence: 2/10 rds (20%)",
        "Opening duels (any weapon): no Op duels",
        "Generated by TELLS · Every stat shows exact k/n evidence.",
      ].join("\n"),
    );
    assert.ok(!out.includes("NaN"));
    assert.ok(!out.includes("0–20 → 20–40 s:"));
    assert.ok(!out.includes("By buy:"));
    assert.ok(!out.includes("Holders:"));
    assert.ok(!out.includes("Op-weapon kills:"));

    const zeroDenom = buildOperatorBrief({
      headerLabel: "Bind DEF",
      opRounds: 3,
      totalRounds: 0,
      duelWon: 0,
      duelTotal: 0,
      shiftLabel: null,
      buyLines: [{ label: "Eco", op: 0, rounds: 0 }],
      holders: [{ name: "Player 1", rounds: 0, totalHolds: 0 }],
      killTotal: 2,
      killMedianSec: null,
      killBuckets: [
        { label: "0–20 s", count: 1 },
        { label: "20–40 s", count: 1 },
      ],
    });
    assert.equal(
      zeroDenom,
      [
        "Bind DEF — Operator brief:",
        "Opening duels (any weapon): no Op duels",
        "By buy: Eco 0/0 (–)",
        "Holders: Player 1 0/0 (–)",
        "Op-weapon kills: 2 (0–20 s 1/2 · 20–40 s 1/2)",
        "Generated by TELLS · Every stat shows exact k/n evidence.",
      ].join("\n"),
    );
    assert.ok(!zeroDenom.includes("Op presence:"));
    assert.ok(!zeroDenom.includes("median"));
    assert.ok(!zeroDenom.includes("NaN"));
  });

  it("preserves caller-provided ?demo=1 redaction with zero raw placeholders", () => {
    const rawPlaceholders = ["RAW_PLAYER_X", "RAW_TEAM_Y", "RAW_MATCH_Z"];
    const out = buildOperatorBrief({
      headerLabel: "Opponent A",
      opRounds: 6,
      totalRounds: 15,
      duelWon: 2,
      duelTotal: 4,
      shiftLabel: "Anchor (A Main)",
      buyLines: [{ label: "Full", op: 5, rounds: 10 }],
      holders: [{ name: "Player 1", rounds: 6, totalHolds: 6 }],
      killTotal: 4,
      killMedianSec: 18,
      killBuckets: [
        { label: "0–20 s", count: 2 },
        { label: "20–40 s", count: 2 },
      ],
    });
    assert.ok(out.includes("Opponent A — Operator brief:"));
    assert.ok(out.includes("Holders: Player 1 6/6 (100%)"));
    for (const raw of rawPlaceholders) {
      assert.ok(!out.includes(raw), `unexpected raw placeholder leaked: ${raw}`);
    }
  });

  it("includes totalHolds note when totalHolds differs from opRounds and omits it when equal or undefined", () => {
    const base = {
      headerLabel: "Ascent DEF",
      opRounds: 10,
      totalRounds: 24,
      duelWon: 3,
      duelTotal: 5,
      shiftLabel: null,
      buyLines: [],
      holders: [
        { name: "Alice", rounds: 7, totalHolds: 12 },
        { name: "Bob", rounds: 5, totalHolds: 12 },
      ],
      killTotal: 0,
      killMedianSec: null,
      killBuckets: [],
    };
    const doubleOp = buildOperatorBrief({ ...base, totalHolds: 12 });
    assert.ok(
      doubleOp.includes("Holders (12 holds across 10 Op rounds): Alice 7/12 (58%) · Bob 5/12 (42%)"),
    );

    const equalHolds = buildOperatorBrief({ ...base, totalHolds: 10 });
    assert.ok(equalHolds.includes("Holders: Alice 7/12 (58%) · Bob 5/12 (42%)"));
    assert.ok(!equalHolds.includes("holds across"));

    const undefinedHolds = buildOperatorBrief(base);
    assert.ok(undefinedHolds.includes("Holders: Alice 7/12 (58%) · Bob 5/12 (42%)"));
    assert.ok(!undefinedHolds.includes("holds across"));
  });
});

describe("buildUtilityBrief", () => {
  it("returns empty string when placements <= 0 and topZones is empty", () => {
    assert.equal(
      buildUtilityBrief({
        headerLabel: "Ascent DEF",
        placements: 0,
        sampleRounds: 0,
        sampleWins: 0,
        denomRounds: 20,
        denomLabel: "rds",
        topZones: [],
        zoneImpact: null,
        abilities: [],
        timing: [],
      }),
      "",
    );
  });

  it("formats full brief with zones, negative/positive/zero zoneImpact, ability WR threshold, and timing", () => {
    const baseInput = {
      headerLabel: "Ascent DEF",
      placements: 12,
      sampleRounds: 8,
      sampleWins: 5,
      denomRounds: 20,
      denomLabel: "rds",
      topZones: [
        { name: "A Main", rounds: 5, wins: 3 },
        { name: "Mid", rounds: 2, wins: 2 },
      ],
      abilities: [
        { label: "Dark Cover", agent: "omen", casts: 7, rounds: 5, wins: 3 },
        { label: "Trapwire", agent: "cypher", casts: 3, rounds: 2, wins: 1 },
      ],
      timing: [
        { label: "Buy", casts: 4 },
        { label: "0–20 s", casts: 8 },
      ],
    };

    const negOut = buildUtilityBrief({
      ...baseInput,
      zoneImpact: {
        zoneName: "A Main",
        deltaPp: -18,
        withWins: 2,
        withRounds: 5,
        withoutWins: 9,
        withoutRounds: 15,
      },
    });
    assert.equal(
      negOut,
      [
        "Ascent DEF — Utility brief:",
        "Sample: 12 landings in 8/20 rds (40%) · 63% WR (5/8)",
        "Focused zone impact (A Main): −18 pp (40% 2/5 with vs 60% 9/15 without)",
        "- A Main: 5/20 (25%) · 60% WR (3/5)",
        "- Mid: 2/20 (10%)",
        "Abilities: Dark Cover (omen) 7 [60% WR 3/5] · Trapwire (cypher) 3",
        "Timing: Buy 4/12 · 0–20 s 8/12",
        "Generated by TELLS · Every stat shows exact k/n evidence.",
      ].join("\n"),
    );

    const posOut = buildUtilityBrief({
      ...baseInput,
      zoneImpact: {
        zoneName: "A Main",
        deltaPp: 20,
        withWins: 4,
        withRounds: 5,
        withoutWins: 9,
        withoutRounds: 15,
      },
    });
    assert.ok(posOut.includes("Focused zone impact (A Main): +20 pp (80% 4/5 with vs 60% 9/15 without)"));

    const zeroOut = buildUtilityBrief({
      ...baseInput,
      zoneImpact: {
        zoneName: "A Main",
        deltaPp: 0,
        withWins: 3,
        withRounds: 5,
        withoutWins: 9,
        withoutRounds: 15,
      },
    });
    assert.ok(zeroOut.includes("Focused zone impact (A Main): 0 pp (60% 3/5 with vs 60% 9/15 without)"));
  });

  it("caps topZones and abilities at 4 and uses singular '1 landing'", () => {
    const out = buildUtilityBrief({
      headerLabel: "Haven ATK",
      placements: 1,
      sampleRounds: 1,
      sampleWins: 1,
      denomRounds: 10,
      denomLabel: "rds",
      topZones: Array.from({ length: 6 }, (_, i) => ({
        name: `Zone ${i + 1}`,
        rounds: 3,
        wins: 2,
      })),
      abilities: Array.from({ length: 6 }, (_, i) => ({
        label: `Ability ${i + 1}`,
        agent: "sova",
        casts: i + 1,
        rounds: 3,
        wins: 1,
      })),
      timing: [{ label: "0–20 s", casts: 1 }],
    });
    assert.ok(out.includes("Sample: 1 landing in 1/10 rds (10%) · 100% WR (1/1)"));
    assert.ok(out.includes("- Zone 4: 3/10 (30%) · 67% WR (2/3)"));
    assert.ok(!out.includes("Zone 5"));
    assert.ok(!out.includes("Zone 6"));
    assert.ok(out.includes("Ability 4 (sova) 4 [33% WR 1/3]"));
    assert.ok(!out.includes("Ability 5"));
    assert.ok(!out.includes("Ability 6"));
  });

  it("uses zero-denom fallback without /0 and preserves demo-redacted headerLabel verbatim", () => {
    const rawPlaceholders = ["RAW_PLAYER_X", "RAW_TEAM_Y", "RAW_MATCH_Z"];
    const out = buildUtilityBrief({
      headerLabel: "Opponent (Demo) — Bind DEF",
      placements: 0,
      sampleRounds: 0,
      sampleWins: 0,
      denomRounds: 0,
      denomLabel: "filtered rds",
      topZones: [
        { name: "B Long", rounds: 4, wins: 3 },
        { name: "A Short", rounds: 2, wins: 1 },
      ],
      abilities: [],
      timing: [{ label: "Buy", casts: 2 }],
    });
    assert.equal(
      out,
      [
        "Opponent (Demo) — Bind DEF — Utility brief:",
        "Sample: 0 landings in 0 filtered rds",
        "- B Long: 4 rds · 75% WR (3/4)",
        "- A Short: 2 rds",
        "Generated by TELLS · Every stat shows exact k/n evidence.",
      ].join("\n"),
    );
    assert.ok(!out.includes("/0"));
    assert.ok(!out.includes("NaN"));
    assert.ok(!out.includes("Timing:"));
    for (const raw of rawPlaceholders) {
      assert.ok(!out.includes(raw), `unexpected raw placeholder leaked: ${raw}`);
    }
  });
});
