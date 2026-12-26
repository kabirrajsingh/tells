import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildH2HEdgeSeries,
  buildPrepCsv,
  buildPrepCsvFilename,
  buildPrepMarkdown,
  computeH2HSummary,
  csvEscapeCell,
  edgePp,
  fmtPp,
  overallWr,
  sortMetric,
  vetoTag,
} from "../lib/prep.ts";

function makeMap(opts = {}) {
  const rounds = opts.rounds ?? 20;
  const wins = Object.hasOwn(opts, "wins") ? opts.wins : 10;
  const matches = opts.matches ?? 2;
  const atkRounds = opts.atkRounds ?? 10;
  const atkWins = Object.hasOwn(opts, "atkWins") ? opts.atkWins : 5;
  const defRounds = opts.defRounds ?? 10;
  const defWins = Object.hasOwn(opts, "defWins") ? opts.defWins : 5;
  const { atkPi, defPi, cards = [] } = opts;
  return {
    evidence: {
      all: { rounds, wins, games: matches, matches },
      attacker: { rounds: atkRounds, wins: atkWins, games: matches, matches },
      defender: { rounds: defRounds, wins: defWins, games: matches, matches },
    },
    agents: [],
    placements: [],
    op: { sides: {} },
    tells: {},
    habits: {},
    pi: {
      ...(atkPi != null ? { attacker: { value: atkPi, channels: [], rounds: atkRounds } } : {}),
      ...(defPi != null ? { defender: { value: defPi, channels: [], rounds: defRounds } } : {}),
    },
    cards,
  };
}

const opponentTeam = {
  id: "opp1",
  name: "Alpha Esports",
  isC9: false,
  gc: false,
  lowRateShare: 0.5,
  players: [
    { name: "SecretAce", rounds: 40, agents: ["omen"] },
    { name: "HiddenDuel", rounds: 40, agents: ["jett"] },
  ],
  maps: {
    ascent: makeMap({
      rounds: 20,
      wins: 10,
      matches: 2,
      atkRounds: 10,
      atkWins: 6,
      defRounds: 10,
      defWins: 4,
      atkPi: 0.42,
      defPi: 0.61,
      cards: [
        {
          type: "predictability",
          side: "attacker",
          text: "{team} predictable on {map}.",
          k: 10,
          n: 20,
          strength: 1,
        },
        {
          type: "tell",
          side: "attacker",
          text: "{player:0} smokes market before {team} executes A on {map}.",
          k: 7,
          n: 9,
          strength: 2.1,
          backtest: { k: 3, n: 4, rate: 0.75 },
        },
        {
          type: "placeable",
          side: "defender",
          text: "{player:1} places turret mid on {map}.",
          k: 8,
          n: 10,
          strength: 1.8,
        },
      ],
    }),
    haven: makeMap({
      rounds: 25,
      wins: 14,
      matches: 3,
      atkRounds: 12,
      atkWins: 7,
      defRounds: 13,
      defWins: 7,
      atkPi: 0.33,
      defPi: 0.5,
      cards: [],
    }),
    bind: makeMap({
      rounds: 12,
      wins: 3,
      matches: 1,
      atkRounds: 6,
      atkWins: 1,
      defRounds: 6,
      defWins: 2,
      cards: [],
    }),
    split: makeMap({
      rounds: 18,
      wins: 9,
      matches: 2,
      cards: [],
    }),
  },
};

const c9gcTeam = {
  id: "c9gc",
  name: "Cloud9 GC",
  isC9: true,
  gc: true,
  lowRateShare: 0,
  players: [{ name: "C9GCIgl", rounds: 60, agents: ["sova"] }],
  maps: {
    ascent: makeMap({ rounds: 25, wins: 16, matches: 2 }), // 64% vs 50% => +14 pp
    haven: makeMap({ rounds: 25, wins: 10, matches: 2 }),  // 40% vs 56% => −16 pp
    bind: makeMap({ rounds: 20, wins: 18, matches: 2 }),   // low sample on opponent (12 rds)
    lotus: makeMap({ rounds: 20, wins: 11, matches: 2 }),  // not in opponent maps
  },
};

const aliases = new Map([["opp1", "Opponent A"]]);

describe("prep helpers", () => {
  it("computes overallWr for valid, missing-wins, zero-rounds, and undefined maps", () => {
    assert.deepEqual(overallWr(makeMap({ rounds: 20, wins: 12 })), {
      wins: 12,
      rounds: 20,
      rate: 0.6,
    });
    assert.deepEqual(overallWr(makeMap({ rounds: 10, wins: 0 })), {
      wins: 0,
      rounds: 10,
      rate: 0,
    });
    assert.equal(overallWr(makeMap({ rounds: 15, wins: undefined })), null);
    assert.equal(overallWr(makeMap({ rounds: 0, wins: 0 })), null);
    assert.equal(overallWr(undefined), null);
  });

  it("computes edgePp with compare - team sign, lowSample threshold, and formats pp", () => {
    const pos = edgePp(opponentTeam.maps.ascent, c9gcTeam.maps.ascent);
    assert.deepEqual(pos, {
      pp: 14,
      lowSample: false,
      cmpWr: { wins: 16, rounds: 25, rate: 0.64 },
      teamWr: { wins: 10, rounds: 20, rate: 0.5 },
    });
    assert.equal(fmtPp(pos.pp), "+14 pp");

    const neg = edgePp(opponentTeam.maps.haven, c9gcTeam.maps.haven);
    assert.deepEqual(neg, {
      pp: -16,
      lowSample: false,
      cmpWr: { wins: 10, rounds: 25, rate: 0.4 },
      teamWr: { wins: 14, rounds: 25, rate: 0.56 },
    });
    assert.equal(fmtPp(neg.pp), "−16 pp");

    const even = edgePp(makeMap({ rounds: 20, wins: 10 }), makeMap({ rounds: 30, wins: 15 }));
    assert.equal(even.pp, 0);
    assert.equal(even.lowSample, false);
    assert.equal(fmtPp(even.pp), "0 pp");

    // Threshold: < 15 rounds on either side flags lowSample; exactly 15 qualifies.
    assert.equal(edgePp(makeMap({ rounds: 14, wins: 7 }), makeMap({ rounds: 20, wins: 10 })).lowSample, true);
    assert.equal(edgePp(makeMap({ rounds: 20, wins: 10 }), makeMap({ rounds: 14, wins: 7 })).lowSample, true);
    assert.equal(edgePp(makeMap({ rounds: 15, wins: 9 }), makeMap({ rounds: 15, wins: 6 })).lowSample, false);

    assert.equal(edgePp(opponentTeam.maps.split, undefined), null);
    assert.equal(edgePp(makeMap({ rounds: 20, wins: undefined }), c9gcTeam.maps.ascent), null);
    assert.equal(edgePp(opponentTeam.maps.ascent, makeMap({ rounds: 0, wins: 0 })), null);
  });

  it("formats -0 and non-finite pp values safely as 0 pp", () => {
    assert.equal(fmtPp(-0), "0 pp");
    assert.equal(fmtPp(Number.NaN), "0 pp");
    assert.equal(fmtPp(Number.POSITIVE_INFINITY), "0 pp");
    assert.equal(fmtPp(Number.NEGATIVE_INFINITY), "0 pp");
  });

  it("computes head-to-head summary ignoring low-sample (<15 rd) maps", () => {
    const maps = Object.entries(opponentTeam.maps);
    const summary = computeH2HSummary(maps, c9gcTeam);

    assert.equal(summary.sharedCount, 3); // ascent, haven, bind
    assert.equal(summary.qualifiedCount, 2); // ascent, haven (bind has only 12 rds)
    assert.deepEqual(summary.bestEdge, {
      map: "ascent",
      pp: 14,
      cmpWr: { wins: 16, rounds: 25, rate: 0.64 },
      teamWr: { wins: 10, rounds: 20, rate: 0.5 },
    });
    assert.deepEqual(summary.worstEdge, {
      map: "haven",
      pp: -16,
      cmpWr: { wins: 10, rounds: 25, rate: 0.4 },
      teamWr: { wins: 14, rounds: 25, rate: 0.56 },
    });

    // When all qualified maps are even (0 pp), neither bestEdge nor worstEdge is set.
    const tiedCmp = {
      ...c9gcTeam,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 10 }),
      },
    };
    const tiedSummary = computeH2HSummary([["ascent", opponentTeam.maps.ascent]], tiedCmp);
    assert.equal(tiedSummary.sharedCount, 1);
    assert.equal(tiedSummary.qualifiedCount, 1);
    assert.equal(tiedSummary.bestEdge, null);
    assert.equal(tiedSummary.worstEdge, null);
  });

  it("computes sortMetric across all 6 sort keys including edge", () => {
    const ascent = opponentTeam.maps.ascent;
    const cmpAscent = c9gcTeam.maps.ascent;

    assert.equal(sortMetric(ascent, "rounds"), 20);
    assert.equal(sortMetric(ascent, "atkWr"), 0.6);
    assert.equal(sortMetric(ascent, "defWr"), 0.4);
    assert.equal(sortMetric(ascent, "atkPi"), 0.42);
    assert.equal(sortMetric(ascent, "defPi"), 0.61);
    assert.equal(sortMetric(ascent, "edge", cmpAscent), 14);
    assert.equal(sortMetric(ascent, "edge"), null);

    const sparse = makeMap({ rounds: 0, wins: undefined, atkRounds: 0, atkWins: undefined, defRounds: 10, defWins: undefined });
    assert.equal(sortMetric(sparse, "atkWr"), null);
    assert.equal(sortMetric(sparse, "defWr"), null);
    assert.equal(sortMetric(sparse, "atkPi"), null);
    assert.equal(sortMetric(sparse, "defPi"), null);
    assert.equal(sortMetric(sparse, "edge", cmpAscent), null);
  });

  it("redacts non-C9 opponent and player names in demo Markdown brief while keeping C9 GC delta and k/n", () => {
    const maps = Object.entries(opponentTeam.maps);
    const md = buildPrepMarkdown(opponentTeam, maps, { demo: true, aliases }, c9gcTeam);

    // Zero real non-C9 opponent or player names anywhere in exported brief.
    assert.equal(md.includes("Alpha Esports"), false);
    assert.equal(md.includes("SecretAce"), false);
    assert.equal(md.includes("HiddenDuel"), false);

    // Redacted placeholders and Cloud9 GC comparison are present.
    assert.ok(md.includes("# Match Prep Dossier: Opponent A vs Cloud9 GC"));
    assert.ok(md.includes("4 maps scouted · 75 rounds analysed · 48% overall round win rate (36/75) · 50% 1 Hz data"));
    assert.ok(md.includes("## Head-to-Head Summary (Cloud9 GC vs Opponent A)"));
    assert.ok(md.includes("- **Shared maps:** 3 of 4 (2 with ≥15 rds on both teams)"));
    assert.ok(md.includes("### Ascent (20 rounds · 2 maps)"));
    assert.equal(md.includes("Core agents:"), false);
    assert.ok(md.includes("- **Best Cloud9 GC edge (≥15 rds each):** Ascent +14 pp (Cloud9 GC 64% 16/25 vs Opponent A 50% 10/20)"));
    assert.ok(md.includes("- **Toughest for Cloud9 GC (≥15 rds each):** Haven −16 pp (Cloud9 GC 40% 10/25 vs Opponent A 56% 14/25)"));
    assert.ok(md.includes("| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | Cloud9 GC Δ |"));
    assert.ok(md.includes("| Ascent | 20 rds · 2 m | 60% (6/10) | 40% (4/10) | 42 | 61 | +14 pp (64% 16/25) [PICK] |"));
    assert.ok(md.includes("| Haven | 25 rds · 3 m | 58% (7/12) | 54% (7/13) | 33 | 50 | −16 pp (40% 10/25) [BAN] |"));
    assert.ok(md.includes("| Bind | 12 rds · 1 m | 17% (1/6) | 33% (2/6) | – | – | +65 pp (90% 18/20) (low n) |"));
    assert.ok(md.includes("| Split | 18 rds · 2 m | 50% (5/10) | 50% (5/10) | – | – | No shared data |"));

    // Top evidenced cards omit predictability and preserve exact k/n + backtest.
    assert.equal(md.includes("**PI"), false);
    assert.ok(md.includes("- **Tell (Attack · 7/9):** Player 1 smokes market before Opponent A executes A on Ascent. [Held 75% later · 3/4]"));
    assert.ok(md.includes("- **Placeable (Defence · 8/10):** Player 2 places turret mid on Ascent."));
    assert.ok(md.includes("- Not enough sample for high-confidence cards."));
    assert.ok(md.endsWith("Generated by TELLS · Every stat shows exact k/n evidence."));
  });

  it("classifies vetoTag at ±8 pp threshold and ignores low-sample edges", () => {
    const mkEdge = (pp, lowSample = false) => ({
      pp,
      lowSample,
      cmpWr: { wins: 12, rounds: 20, rate: 0.6 },
      teamWr: { wins: 10, rounds: 20, rate: 0.5 },
    });
    assert.equal(vetoTag(null), null);
    assert.equal(vetoTag(undefined), null);
    assert.equal(vetoTag(mkEdge(8, false)), "PICK");
    assert.equal(vetoTag(mkEdge(7, false)), null);
    assert.equal(vetoTag(mkEdge(0, false)), null);
    assert.equal(vetoTag(mkEdge(-7, false)), null);
    assert.equal(vetoTag(mkEdge(-8, false)), "BAN");
    assert.equal(vetoTag(mkEdge(20, true)), null);
    assert.equal(vetoTag(mkEdge(-20, true)), null);
  });

  it("breaks computeH2HSummary ties deterministically by combined rounds desc, then map name asc", () => {
    const scout = {
      ...opponentTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 10 }), // 50% (combined 40)
        bind: makeMap({ rounds: 20, wins: 10 }),  // 50% (combined 40, beats lotus alphabetically)
        ascent: makeMap({ rounds: 30, wins: 15 }), // 50% (combined 50, beats bind on rounds)
        sunset: makeMap({ rounds: 20, wins: 12 }), // 60% (combined 40)
        pearl: makeMap({ rounds: 20, wins: 12 }),  // 60% (combined 40, beats sunset alphabetically)
        icebox: makeMap({ rounds: 30, wins: 18 }), // 60% (combined 60, beats pearl on rounds)
      },
    };
    const cmp = {
      ...c9gcTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 12 }),  // +10 pp, combined 40
        bind: makeMap({ rounds: 20, wins: 12 }),   // +10 pp, combined 40
        ascent: makeMap({ rounds: 20, wins: 12 }), // +10 pp, combined 50
        sunset: makeMap({ rounds: 20, wins: 10 }), // −10 pp, combined 40
        pearl: makeMap({ rounds: 20, wins: 10 }),  // −10 pp, combined 40
        icebox: makeMap({ rounds: 30, wins: 15 }), // −10 pp, combined 60
      },
    };

    const forward = computeH2HSummary(Object.entries(scout.maps), cmp);
    const reversed = computeH2HSummary(Object.entries(scout.maps).reverse(), cmp);
    assert.equal(forward.bestEdge?.map, "ascent");
    assert.equal(reversed.bestEdge?.map, "ascent");
    assert.equal(forward.worstEdge?.map, "icebox");
    assert.equal(reversed.worstEdge?.map, "icebox");

    // Equal combined rounds (40 vs 40) falls back to alphabetical map name
    const eqEntries = [
      ["lotus", scout.maps.lotus],
      ["bind", scout.maps.bind],
      ["sunset", scout.maps.sunset],
      ["pearl", scout.maps.pearl],
    ];
    const eqFwd = computeH2HSummary(eqEntries, cmp);
    const eqRev = computeH2HSummary([...eqEntries].reverse(), cmp);
    assert.equal(eqFwd.bestEdge?.map, "bind");
    assert.equal(eqRev.bestEdge?.map, "bind");
    assert.equal(eqFwd.worstEdge?.map, "pearl");
    assert.equal(eqRev.worstEdge?.map, "pearl");
  });

  it("omits veto or low-n tags on neutral qualified H2H rows in Markdown brief", () => {
    const scout = {
      ...opponentTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 10 }), // 50%
      },
    };
    const cmp = {
      ...c9gcTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 11 }), // 55% => +5 pp (neutral)
      },
    };
    const md = buildPrepMarkdown(scout, Object.entries(scout.maps), { demo: true, aliases }, cmp);
    assert.ok(md.includes("| Lotus | 20 rds · 2 m | 50% (5/10) | 50% (5/10) | – | – | +5 pp (55% 11/20) |"));
  });

  it("includes real names when demo is false and omits comparison columns when compareTeam is null", () => {
    const md = buildPrepMarkdown(opponentTeam, [["ascent", opponentTeam.maps.ascent]], { demo: false, aliases }, null);

    assert.ok(md.includes("# Match Prep Dossier: Alpha Esports"));
    assert.ok(md.includes("SecretAce smokes market before Alpha Esports executes A on Ascent."));
    assert.ok(md.includes("HiddenDuel places turret mid on Ascent."));
    assert.equal(md.includes("Head-to-Head Summary"), false);
    assert.ok(md.includes("| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI |"));
  });

  it("includes map counts and top-5 core agent percentages directly under each map heading when agents exist", () => {
    const withAgents = {
      ...opponentTeam.maps.ascent,
      agents: [
        ["omen", 20],
        ["kay/o", 18],
        ["jett", 16],
        ["sova", 14],
        ["killjoy", 12],
        ["cypher", 2],
      ],
    };
    const md = buildPrepMarkdown(opponentTeam, [["ascent", withAgents]], { demo: true, aliases }, null);
    assert.ok(
      md.includes(
        "### Ascent (20 rounds · 2 maps)\n- Core agents: Omen 100%, KAY/O 90%, Jett 80%, Sova 70%, Killjoy 60%",
      ),
    );
    assert.equal(md.includes("Cypher"), false);
  });

  it("populates computeH2HSummary picks and bans sorted by edge strength with tie-breaking and boundary/sample exclusions", () => {
    const scout = {
      ...opponentTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 10 }),   // 50% (combined 40) -> +10 pp
        bind: makeMap({ rounds: 20, wins: 10 }),    // 50% (combined 40) -> +10 pp (beats lotus alphabetically)
        ascent: makeMap({ rounds: 30, wins: 15 }),  // 50% (combined 50) -> +10 pp (beats bind on rounds)
        haven: makeMap({ rounds: 20, wins: 8 }),    // 40% -> +20 pp (strongest pick)
        split: makeMap({ rounds: 100, wins: 50 }),  // 50% -> +8 pp (exact pick boundary)
        pearl: makeMap({ rounds: 100, wins: 50 }),  // 50% -> +7 pp (excluded)
        fracture: makeMap({ rounds: 14, wins: 2 }), // 14% -> +76 pp (excluded: scout < 15 rds)
        sunset: makeMap({ rounds: 20, wins: 10 }),  // 50% -> −7 pp (excluded)
        breeze: makeMap({ rounds: 100, wins: 50 }), // 50% -> −8 pp (exact ban boundary)
        icebox: makeMap({ rounds: 20, wins: 12 }),  // 60% (combined 40) -> −10 pp (after abyss alphabetically)
        abyss: makeMap({ rounds: 20, wins: 12 }),   // 60% (combined 40) -> −10 pp (beats icebox alphabetically)
        corrode: makeMap({ rounds: 30, wins: 18 }), // 60% (combined 50) -> −10 pp (beats abyss on rounds)
        kash: makeMap({ rounds: 20, wins: 16 }),    // 80% -> −20 pp (strongest ban)
        lowcmp: makeMap({ rounds: 20, wins: 18 }),  // 90% -> −80 pp (excluded: compare < 15 rds)
      },
    };
    const cmp = {
      ...c9gcTeam,
      maps: {
        lotus: makeMap({ rounds: 20, wins: 12 }),   // 60% => +10 pp, combined 40
        bind: makeMap({ rounds: 20, wins: 12 }),    // 60% => +10 pp, combined 40
        ascent: makeMap({ rounds: 20, wins: 12 }),  // 60% => +10 pp, combined 50
        haven: makeMap({ rounds: 20, wins: 12 }),   // 60% => +20 pp
        split: makeMap({ rounds: 100, wins: 58 }),  // 58% => +8 pp
        pearl: makeMap({ rounds: 100, wins: 57 }),  // 57% => +7 pp
        fracture: makeMap({ rounds: 20, wins: 18 }),// 90% => low sample on scout
        sunset: makeMap({ rounds: 100, wins: 43 }), // 43% => −7 pp
        breeze: makeMap({ rounds: 100, wins: 42 }), // 42% => −8 pp
        icebox: makeMap({ rounds: 20, wins: 10 }),  // 50% => −10 pp, combined 40
        abyss: makeMap({ rounds: 20, wins: 10 }),   // 50% => −10 pp, combined 40
        corrode: makeMap({ rounds: 20, wins: 10 }), // 50% => −10 pp, combined 50
        kash: makeMap({ rounds: 20, wins: 12 }),    // 60% => −20 pp
        lowcmp: makeMap({ rounds: 14, wins: 1 }),   // 7% => low sample on compare
      },
    };

    const forward = computeH2HSummary(Object.entries(scout.maps), cmp);
    const reversed = computeH2HSummary(Object.entries(scout.maps).reverse(), cmp);

    const expectedPicks = ["haven", "ascent", "bind", "lotus", "split"];
    const expectedBans = ["kash", "corrode", "abyss", "icebox", "breeze"];
    assert.deepEqual(forward.picks.map((e) => e.map), expectedPicks);
    assert.deepEqual(reversed.picks.map((e) => e.map), expectedPicks);
    assert.deepEqual(forward.bans.map((e) => e.map), expectedBans);
    assert.deepEqual(reversed.bans.map((e) => e.map), expectedBans);
  });

  it("renders BO3 Veto lean bullet in Markdown brief for picks/bans, single-sided leans, and balanced pools", () => {
    const bothMd = buildPrepMarkdown(opponentTeam, Object.entries(opponentTeam.maps), { demo: true, aliases }, c9gcTeam);
    assert.ok(
      bothMd.includes("- **BO3 Veto lean (±8 pp, ≥15 rds):** Pick Ascent (+14 pp) · Ban Haven (−16 pp)"),
    );

    const multiScout = {
      ...opponentTeam,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 10 }), // 50%
        bind: makeMap({ rounds: 20, wins: 10 }),   // 50%
      },
    };
    const pickOnlyCmp = {
      ...c9gcTeam,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 13 }), // 65% => +15 pp
        bind: makeMap({ rounds: 20, wins: 12 }),   // 60% => +10 pp
      },
    };
    const pickOnlyMd = buildPrepMarkdown(multiScout, Object.entries(multiScout.maps), { demo: true, aliases }, pickOnlyCmp);
    assert.ok(
      pickOnlyMd.includes("- **BO3 Veto lean (±8 pp, ≥15 rds):** Pick Ascent (+15 pp), Bind (+10 pp)"),
    );
    assert.equal(pickOnlyMd.includes(" · Ban "), false);

    const banOnlyCmp = {
      ...c9gcTeam,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 8 }),  // 40% => −10 pp
        bind: makeMap({ rounds: 20, wins: 7 }),    // 35% => −15 pp
      },
    };
    const banOnlyMd = buildPrepMarkdown(multiScout, Object.entries(multiScout.maps), { demo: true, aliases }, banOnlyCmp);
    assert.ok(
      banOnlyMd.includes("- **BO3 Veto lean (±8 pp, ≥15 rds):** Ban Bind (−15 pp), Ascent (−10 pp)"),
    );

    const balancedCmp = {
      ...c9gcTeam,
      maps: {
        ascent: makeMap({ rounds: 100, wins: 57 }), // +7 pp
        bind: makeMap({ rounds: 100, wins: 43 }),   // −7 pp
      },
    };
    const balancedScout = {
      ...opponentTeam,
      maps: {
        ascent: makeMap({ rounds: 100, wins: 50 }),
        bind: makeMap({ rounds: 100, wins: 50 }),
        fracture: makeMap({ rounds: 12, wins: 0 }), // low sample ignored
      },
    };
    const balancedMd = buildPrepMarkdown(
      balancedScout,
      Object.entries(balancedScout.maps),
      { demo: true, aliases },
      { ...balancedCmp, maps: { ...balancedCmp.maps, fracture: makeMap({ rounds: 20, wins: 20 }) } },
    );
    assert.ok(
      balancedMd.includes("- **BO3 Veto lean (±8 pp, ≥15 rds):** Balanced pool (no ±8 pp edges)"),
    );
  });

  it("emits Need ≥15 rds on both teams for BO3 Veto lean when qualifiedCount === 0", () => {
    const lowSampleScout = {
      ...opponentTeam,
      maps: {
        bind: makeMap({ rounds: 12, wins: 3 }), // < 15 rds
      },
    };
    const lowSampleCmp = {
      ...c9gcTeam,
      maps: {
        bind: makeMap({ rounds: 20, wins: 18 }),
      },
    };
    const md = buildPrepMarkdown(
      lowSampleScout,
      Object.entries(lowSampleScout.maps),
      { demo: true, aliases },
      lowSampleCmp,
    );
    assert.ok(md.includes("- **BO3 Veto lean (±8 pp, ≥15 rds):** Need ≥15 rds on both teams"));
    assert.equal(md.includes("Balanced pool"), false);
  });

  it("inserts vetoMarkdownLines before Map Pool when provided and omits when empty or omitted", () => {
    const vetoLines = [
      "## BO3 Veto Plan (Cloud9 GC vs Opponent A)",
      "",
      "1. **Cloud9 GC Ban 1:** Haven (−16 pp)",
      "",
      "**Series maps:** Map 1 Ascent",
    ];
    const withVeto = buildPrepMarkdown(
      opponentTeam,
      Object.entries(opponentTeam.maps),
      { demo: true, aliases },
      c9gcTeam,
      vetoLines,
    );
    const vetoIdx = withVeto.indexOf("## BO3 Veto Plan (Cloud9 GC vs Opponent A)");
    const mapPoolIdx = withVeto.indexOf("## Map Pool");
    assert.ok(vetoIdx > -1);
    assert.ok(mapPoolIdx > vetoIdx);
    assert.ok(
      withVeto.includes(
        "## BO3 Veto Plan (Cloud9 GC vs Opponent A)\n\n1. **Cloud9 GC Ban 1:** Haven (−16 pp)\n\n**Series maps:** Map 1 Ascent\n\n## Map Pool",
      ),
    );

    const withEmpty = buildPrepMarkdown(
      opponentTeam,
      Object.entries(opponentTeam.maps),
      { demo: true, aliases },
      c9gcTeam,
      [],
    );
    const withOmitted = buildPrepMarkdown(
      opponentTeam,
      Object.entries(opponentTeam.maps),
      { demo: true, aliases },
      c9gcTeam,
    );
    assert.equal(withEmpty, withOmitted);
    assert.equal(withEmpty.includes("## BO3 Veto Plan"), false);
  });

  it("returns empty buildH2HEdgeSeries when no maps are shared or wins are missing", () => {
    assert.deepEqual(buildH2HEdgeSeries([], c9gcTeam), []);
    assert.deepEqual(
      buildH2HEdgeSeries([["split", makeMap({ rounds: 20, wins: 10 })]], c9gcTeam),
      [],
    );

    const missingWinsScout = [
      ["ascent", makeMap({ rounds: 20, wins: undefined })],
      ["haven", makeMap({ rounds: 20, wins: 10 })],
      ["bind", makeMap({ rounds: 20, wins: 10 })],
    ];
    const missingWinsCmp = {
      ...c9gcTeam,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 12 }),
        haven: makeMap({ rounds: 20, wins: undefined }),
        bind: makeMap({ rounds: 0, wins: 0 }),
      },
    };
    assert.deepEqual(buildH2HEdgeSeries(missingWinsScout, missingWinsCmp), []);
  });

  it("maps buildH2HEdgeSeries positive, zero, and negative deltas with PICK/BAN/null tags at ±8 pp boundaries", () => {
    const maps = [
      ["pickHigh", makeMap({ rounds: 100, wins: 50 })], // 50% vs 59% => +9 pp PICK
      ["pickEdge", makeMap({ rounds: 100, wins: 50 })], // 50% vs 58% => +8 pp PICK
      ["neutralPos", makeMap({ rounds: 100, wins: 50 })], // 50% vs 57% => +7 pp null
      ["even", makeMap({ rounds: 15, wins: 6 })], // 40% vs 40% => 0 pp null (exact 15-rd boundary)
      ["neutralNeg", makeMap({ rounds: 100, wins: 50 })], // 50% vs 43% => −7 pp null
      ["banEdge", makeMap({ rounds: 100, wins: 50 })], // 50% vs 42% => −8 pp BAN
      ["banHigh", makeMap({ rounds: 100, wins: 50 })], // 50% vs 41% => −9 pp BAN
      ["lowPos", makeMap({ rounds: 14, wins: 1 })], // 7% vs 90% => +83 pp lowSample null
      ["lowNeg", makeMap({ rounds: 20, wins: 18 })], // 90% vs 7% => −83 pp lowSample null
    ];
    const cmp = {
      ...c9gcTeam,
      maps: {
        pickHigh: makeMap({ rounds: 100, wins: 59 }),
        pickEdge: makeMap({ rounds: 100, wins: 58 }),
        neutralPos: makeMap({ rounds: 100, wins: 57 }),
        even: makeMap({ rounds: 15, wins: 6 }),
        neutralNeg: makeMap({ rounds: 100, wins: 43 }),
        banEdge: makeMap({ rounds: 100, wins: 42 }),
        banHigh: makeMap({ rounds: 100, wins: 41 }),
        lowPos: makeMap({ rounds: 20, wins: 18 }),
        lowNeg: makeMap({ rounds: 14, wins: 1 }),
      },
    };

    const series = buildH2HEdgeSeries(maps, cmp);
    assert.deepEqual(
      series.map(({ map, pp, lowSample, tag, cmpRounds, teamRounds }) => ({
        map,
        pp,
        lowSample,
        tag,
        cmpRounds,
        teamRounds,
      })),
      [
        { map: "pickHigh", pp: 9, lowSample: false, tag: "PICK", cmpRounds: 100, teamRounds: 100 },
        { map: "pickEdge", pp: 8, lowSample: false, tag: "PICK", cmpRounds: 100, teamRounds: 100 },
        { map: "neutralPos", pp: 7, lowSample: false, tag: null, cmpRounds: 100, teamRounds: 100 },
        { map: "even", pp: 0, lowSample: false, tag: null, cmpRounds: 15, teamRounds: 15 },
        { map: "neutralNeg", pp: -7, lowSample: false, tag: null, cmpRounds: 100, teamRounds: 100 },
        { map: "banEdge", pp: -8, lowSample: false, tag: "BAN", cmpRounds: 100, teamRounds: 100 },
        { map: "banHigh", pp: -9, lowSample: false, tag: "BAN", cmpRounds: 100, teamRounds: 100 },
        { map: "lowPos", pp: 83, lowSample: true, tag: null, cmpRounds: 20, teamRounds: 14 },
        { map: "lowNeg", pp: -83, lowSample: true, tag: null, cmpRounds: 14, teamRounds: 20 },
      ],
    );
    assert.deepEqual(series[0].cmpWr, { wins: 59, rounds: 100, rate: 0.59 });
    assert.deepEqual(series[0].teamWr, { wins: 50, rounds: 100, rate: 0.5 });
    assert.deepEqual(series[3].cmpWr, { wins: 6, rounds: 15, rate: 0.4 });
    assert.deepEqual(series[3].teamWr, { wins: 6, rounds: 15, rate: 0.4 });
  });

  it("sorts buildH2HEdgeSeries with qualified maps ahead of low-sample maps and deterministic tie-breaking", () => {
    const maps = [
      ["lowBig", makeMap({ rounds: 10, wins: 1 })],     // 10% vs 90% => +80 pp (low: scout < 15)
      ["lowTieB", makeMap({ rounds: 20, wins: 10 })],   // 50% vs 70% => +20 pp (low: cmp < 15, combined 30)
      ["lowTieA", makeMap({ rounds: 20, wins: 10 })],   // 50% vs 70% => +20 pp (low: cmp < 15, combined 30)
      ["lowMoreRds", makeMap({ rounds: 24, wins: 12 })],// 50% vs 70% => +20 pp (low: cmp < 15, combined 34)
      ["unshared", makeMap({ rounds: 40, wins: 20 })],  // skipped
      ["qualLow", makeMap({ rounds: 20, wins: 14 })],   // 70% vs 50% => −20 pp (qualified)
      ["qualTieB", makeMap({ rounds: 20, wins: 10 })],  // 50% vs 60% => +10 pp (combined 40)
      ["qualTieA", makeMap({ rounds: 20, wins: 10 })],  // 50% vs 60% => +10 pp (combined 40)
      ["qualMoreRds", makeMap({ rounds: 30, wins: 15 })], // 50% vs 60% => +10 pp (combined 50)
      ["qualTop", makeMap({ rounds: 20, wins: 8 })],    // 40% vs 60% => +20 pp (qualified)
    ];
    const cmp = {
      ...c9gcTeam,
      maps: {
        lowBig: makeMap({ rounds: 20, wins: 18 }),      // 90%
        lowTieB: makeMap({ rounds: 10, wins: 7 }),      // 70%, low cmp
        lowTieA: makeMap({ rounds: 10, wins: 7 }),      // 70%, low cmp
        lowMoreRds: makeMap({ rounds: 10, wins: 7 }),   // 70%, low cmp
        qualLow: makeMap({ rounds: 20, wins: 10 }),     // 50%
        qualTieB: makeMap({ rounds: 20, wins: 12 }),    // 60%
        qualTieA: makeMap({ rounds: 20, wins: 12 }),    // 60%
        qualMoreRds: makeMap({ rounds: 20, wins: 12 }), // 60%
        qualTop: makeMap({ rounds: 20, wins: 12 }),     // 60%
      },
    };

    const expectedOrder = [
      "qualTop",
      "qualMoreRds",
      "qualTieA",
      "qualTieB",
      "qualLow",
      "lowBig",
      "lowMoreRds",
      "lowTieA",
      "lowTieB",
    ];
    assert.deepEqual(
      buildH2HEdgeSeries(maps, cmp).map((e) => e.map),
      expectedOrder,
    );
    assert.deepEqual(
      buildH2HEdgeSeries([...maps].reverse(), cmp).map((e) => e.map),
      expectedOrder,
    );
  });

  it("escapes CSV cells and enforces OWASP formula-injection neutralization unless disabled", () => {
    assert.equal(csvEscapeCell(null), "");
    assert.equal(csvEscapeCell(undefined), "");
    assert.equal(csvEscapeCell("Ascent"), "Ascent");
    assert.equal(csvEscapeCell("a,b"), '"a,b"');
    assert.equal(csvEscapeCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvEscapeCell("line1\nline2"), '"line1\nline2"');
    assert.equal(csvEscapeCell("line1\r\nline2"), '"line1\r\nline2"');

    // Formula-injection guards on strings (including leading whitespace)
    assert.equal(csvEscapeCell("=SUM(A1)"), "'=SUM(A1)");
    assert.equal(csvEscapeCell("+cmd"), "'+cmd");
    assert.equal(csvEscapeCell("-1+1"), "'-1+1");
    assert.equal(csvEscapeCell("@foo"), "'@foo");
    assert.equal(csvEscapeCell("  =1+1"), "'  =1+1");
    assert.equal(csvEscapeCell("\t=1+1"), "'\t=1+1");
    assert.equal(csvEscapeCell("\r=1+1"), '"\'\r=1+1"');
    assert.equal(csvEscapeCell("\u200b=1+1"), "'\u200b=1+1");
    assert.equal(csvEscapeCell("|=cmd"), "'|=cmd");
    assert.equal(csvEscapeCell("\ufeff  +1"), "'\ufeff  +1");

    // Numeric strings / numbers remain clean when neutralization is disabled (or non-string)
    assert.equal(csvEscapeCell(-16, false), "-16");
    assert.equal(csvEscapeCell("-16", false), "-16");
    assert.equal(csvEscapeCell(-16, true), "-16");
    assert.equal(csvEscapeCell("=SUM(A1),B1"), "\"'=SUM(A1),B1\"");
  });

  it("builds sanitized standalone and head-to-head CSV filenames", () => {
    assert.equal(buildPrepCsvFilename("Cloud9 GC"), "tells-cloud9-gc-map-pool.csv");
    assert.equal(
      buildPrepCsvFilename("Opponent A", "Cloud9 GC"),
      "tells-opponent-a-vs-cloud9-gc-map-pool.csv",
    );
    assert.equal(
      buildPrepCsvFilename("  Team!!! #1 / EU  ", "C9: GC (2026)"),
      "tells-team-1-eu-vs-c9-gc-2026-map-pool.csv",
    );
    assert.equal(buildPrepCsvFilename("!!!", null), "tells-tells-map-pool.csv");
    assert.equal(buildPrepCsvFilename("Équipe Alpha"), "tells-equipe-alpha-map-pool.csv");
    assert.equal(buildPrepCsvFilename("Opponent B", ""), "tells-opponent-b-map-pool.csv");
    const redactedName = buildPrepCsvFilename("Opponent A", "Cloud9 GC");
    assert.equal(redactedName.includes("alpha"), false);
  });

  it("builds standalone and H2H RFC 4180 CSV exports with redaction, clean negative Edge_PP, and formula safety", () => {
    const richScout = {
      ...opponentTeam,
      maps: {
        ...opponentTeam.maps,
        ascent: {
          ...opponentTeam.maps.ascent,
          agents: [
            ["omen", 20],
            ["kay/o", 18],
            ["jett", 16],
            ["sova", 14],
            ["killjoy", 12],
            ["cypher", 2],
          ],
        },
        haven: {
          ...opponentTeam.maps.haven,
          agents: [["viper", 25]],
        },
        split: {
          ...opponentTeam.maps.split,
          evidence: {
            all: { rounds: 18, wins: 9, games: 2, matches: 2 },
            attacker: { rounds: 9, wins: undefined, games: 2, matches: 2 },
            defender: { rounds: 0, wins: 0, games: 2, matches: 2 },
          },
        },
      },
    };

    const standaloneCsv = buildPrepCsv(
      richScout,
      [["ascent", richScout.maps.ascent], ["split", richScout.maps.split]],
      { demo: true, aliases },
      null,
    );
    assert.equal(standaloneCsv.includes("\r\n"), true);
    assert.equal(standaloneCsv.replaceAll("\r\n", "").includes("\n"), false);
    const standaloneRows = standaloneCsv.split("\r\n");
    assert.equal(standaloneRows.length, 3);
    assert.equal(standaloneRows[0].split(",").length, 12);
    assert.equal(
      standaloneRows[0],
      "Map,Rounds,Matches,ATK_WR_Pct,ATK_Wins,ATK_Rounds,DEF_WR_Pct,DEF_Wins,DEF_Rounds,ATK_PI,DEF_PI,Top_Agents",
    );
    assert.equal(
      standaloneRows[1],
      "Ascent,20,2,60,6,10,40,4,10,42,61,Omen; KAY/O; Jett; Sova; Killjoy",
    );
    assert.equal(standaloneRows[2], "Split,18,2,,,9,,0,0,,,");

    const h2hCsv = buildPrepCsv(
      richScout,
      [
        ["ascent", richScout.maps.ascent],
        ["haven", richScout.maps.haven],
        ["bind", richScout.maps.bind],
        ["split", richScout.maps.split],
      ],
      { demo: true, aliases },
      c9gcTeam,
    );
    const h2hRows = h2hCsv.split("\r\n");
    assert.equal(h2hRows.length, 5);
    assert.equal(h2hRows[0].split(",").length, 19);
    assert.equal(
      h2hRows[0],
      "Map,Rounds,Matches,ATK_WR_Pct,ATK_Wins,ATK_Rounds,DEF_WR_Pct,DEF_Wins,DEF_Rounds,ATK_PI,DEF_PI,Top_Agents,Compare_Team,Compare_WR_Pct,Compare_Wins,Compare_Rounds,Edge_PP,Veto_Lean,Low_Sample",
    );
    assert.equal(
      h2hRows[1],
      "Ascent,20,2,60,6,10,40,4,10,42,61,Omen; KAY/O; Jett; Sova; Killjoy,Cloud9 GC,64,16,25,14,PICK,no",
    );
    // Negative Edge_PP must remain clean numeric -16 (unquoted and unprefixed)
    assert.equal(
      h2hRows[2],
      "Haven,25,3,58,7,12,54,7,13,33,50,Viper,Cloud9 GC,40,10,25,-16,BAN,no",
    );
    assert.equal(
      h2hRows[3],
      "Bind,12,1,17,1,6,33,2,6,,,,Cloud9 GC,90,18,20,65,,yes",
    );
    assert.equal(
      h2hRows[4],
      "Split,18,2,,,9,,0,0,,,,Cloud9 GC,,,,,,",
    );

    // Demo redaction hides real non-C9 compare team names and neutralizes formula-like names
    const formulaCmp = {
      ...opponentTeam,
      id: "cmp-formula",
      name: "=HYPERLINK(\"http://x\",\"boom\")",
      isC9: false,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 10 }),
      },
    };
    const redactedCmpCsv = buildPrepCsv(
      c9gcTeam,
      [["ascent", c9gcTeam.maps.ascent]],
      { demo: true, aliases: new Map([["cmp-formula", "Opponent Z"]]) },
      formulaCmp,
    );
    assert.equal(redactedCmpCsv.includes("HYPERLINK"), false);
    assert.ok(redactedCmpCsv.includes(",Opponent Z,50,10,20,-14,BAN,no"));

    const liveFormulaCmpCsv = buildPrepCsv(
      c9gcTeam,
      [["ascent", c9gcTeam.maps.ascent]],
      { demo: false, aliases: new Map() },
      formulaCmp,
    );
    assert.ok(liveFormulaCmpCsv.includes(",\"'=HYPERLINK(\"\"http://x\"\",\"\"boom\"\")\",50,10,20,-14,BAN,no"));
  });

  it("escapes pipes in Markdown table headers and collapses newlines in team names and card text", () => {
    const dirtyScout = {
      ...opponentTeam,
      name: "Alpha\r\nTeam",
      maps: {
        ascent: opponentTeam.maps.ascent,
        haven: opponentTeam.maps.haven,
      },
    };
    const dirtyCmp = {
      ...c9gcTeam,
      name: "Beta\n| Squad",
      isC9: false,
      maps: {
        ascent: c9gcTeam.maps.ascent,
        haven: c9gcTeam.maps.haven,
      },
    };
    const md = buildPrepMarkdown(
      dirtyScout,
      Object.entries(dirtyScout.maps),
      { demo: false, aliases: new Map() },
      dirtyCmp,
    );

    assert.ok(md.includes("# Match Prep Dossier: Alpha Team vs Beta | Squad"));
    assert.ok(md.includes("## Head-to-Head Summary (Beta | Squad vs Alpha Team)"));
    assert.ok(
      md.includes(
        "- **Best Beta | Squad edge (≥15 rds each):** Ascent +14 pp (Beta | Squad 64% 16/25 vs Alpha Team 50% 10/20)",
      ),
    );
    assert.ok(
      md.includes(
        "- **Toughest for Beta | Squad (≥15 rds each):** Haven −16 pp (Beta | Squad 40% 10/25 vs Alpha Team 56% 14/25)",
      ),
    );
    assert.ok(md.includes("| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | Beta \\| Squad Δ |"));
    assert.ok(
      md.includes(
        "- **Tell (Attack · 7/9):** SecretAce smokes market before Alpha Team executes A on Ascent. [Held 75% later · 3/4]",
      ),
    );
    assert.equal(md.includes("Alpha\r\nTeam"), false);
    assert.equal(md.includes("Beta\n| Squad"), false);
    // Table section remains contiguous with exactly 4 lines (header, divider, 2 map rows).
    const tableBlock = md.split("## Map Pool\n\n")[1].split("\n\n## Top Evidenced Cards")[0];
    assert.equal(tableBlock.split("\n").length, 4);
    assert.equal((tableBlock.split("\n")[0].match(/(?<!\\)\|/g) ?? []).length, 8);
  });

  it("preserves normal team names verbatim in Markdown brief without adding backslashes", () => {
    const cleanScout = {
      ...opponentTeam,
      name: "Cloud9",
      isC9: true,
      maps: {
        ascent: opponentTeam.maps.ascent,
      },
    };
    const cleanCmp = {
      ...c9gcTeam,
      name: "Opponent A",
      isC9: false,
      maps: {
        ascent: c9gcTeam.maps.ascent,
      },
    };
    const md = buildPrepMarkdown(
      cleanScout,
      [["ascent", cleanScout.maps.ascent]],
      { demo: false, aliases: new Map() },
      cleanCmp,
    );

    assert.ok(md.includes("# Match Prep Dossier: Cloud9 vs Opponent A"));
    assert.ok(md.includes("## Head-to-Head Summary (Opponent A vs Cloud9)"));
    assert.ok(
      md.includes(
        "- **Best Opponent A edge (≥15 rds each):** Ascent +14 pp (Opponent A 64% 16/25 vs Cloud9 50% 10/20)",
      ),
    );
    assert.ok(md.includes("| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | Opponent A Δ |"));
    assert.ok(md.includes("SecretAce smokes market before Cloud9 executes A on Ascent."));
    assert.equal(md.includes("\\"), false);
  });

  it("escapes backslashes before pipes in mdCell so literal \\| never splits a GFM table row", () => {
    const dirtyScout = {
      ...opponentTeam,
      name: "Alpha\\|One",
      maps: {
        ascent: opponentTeam.maps.ascent,
        haven: opponentTeam.maps.haven,
      },
    };
    const dirtyCmp = {
      ...c9gcTeam,
      name: "Beta\\|Two",
      isC9: false,
      maps: {
        ascent: c9gcTeam.maps.ascent,
        haven: c9gcTeam.maps.haven,
      },
    };
    const md = buildPrepMarkdown(
      dirtyScout,
      Object.entries(dirtyScout.maps),
      { demo: false, aliases: new Map() },
      dirtyCmp,
    );

    const tableBlock = md.split("## Map Pool\n\n")[1].split("\n\n## Top Evidenced Cards")[0];
    const tableLines = tableBlock.split("\n");
    assert.equal(tableLines.length, 4);
    assert.ok(tableLines[0].includes("| Beta\\\\\\|Two Δ |"));
    // Count unescaped pipes (preceded by an even number of backslashes).
    assert.equal((tableLines[0].match(/(?<!\\)(?:\\\\)*\|/g) ?? []).length, 8);
  });

  it("escapes inline Markdown/HTML metacharacters in live names and card text while keeping normal names untouched", () => {
    const scout = {
      ...opponentTeam,
      name: "Alpha *Star*_1 `x` [a](b) <img src=x>",
      players: [{ name: "P_1*`[x]<y>", rounds: 20, agents: ["omen"] }],
      maps: {
        ascent: {
          ...opponentTeam.maps.ascent,
          agents: [["omen", 20]],
          cards: [
            {
              type: "tell",
              side: "attacker",
              text: "{player:0} pings *A*_fast `mid` [go] <b> on {map} vs {team}.",
              k: 7,
              n: 9,
              strength: 2.0,
              backtest: { k: 3, n: 4, rate: 0.75 },
            },
          ],
        },
      },
    };
    const cmp = {
      ...c9gcTeam,
      name: "Cloud9 *GC*_`[1]<z>\\",
      isC9: true,
      maps: {
        ascent: c9gcTeam.maps.ascent,
      },
    };
    const md = buildPrepMarkdown(scout, [["ascent", scout.maps.ascent]], { demo: false, aliases: new Map() }, cmp);

    const expectedScout = "Alpha \\*Star\\*\\_1 \\`x\\` \\[a\\](b) \\<img src=x\\>";
    const expectedCmp = "Cloud9 \\*GC\\*\\_\\`\\[1\\]\\<z\\>\\\\";
    assert.ok(md.includes(`# Match Prep Dossier: ${expectedScout} vs ${expectedCmp}`));
    assert.ok(md.includes(`## Head-to-Head Summary (${expectedCmp} vs ${expectedScout})`));
    assert.ok(
      md.includes(
        `- **Tell (Attack · 7/9):** P\\_1\\*\\\`\\[x\\]\\<y\\> pings \\*A\\*\\_fast \\\`mid\\\` \\[go\\] \\<b\\> on Ascent vs ${expectedScout}. [Held 75% later · 3/4]`,
      ),
    );
    assert.ok(md.includes("### Ascent (20 rounds · 2 maps)"));
    assert.ok(md.includes("- Core agents: Omen 100%"));
  });

  it("excludes maps with missing wins from the overall round win rate denominator in buildPrepMarkdown", () => {
    const partialScout = {
      ...opponentTeam,
      lowRateShare: 0,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 12 }),
        haven: makeMap({ rounds: 20, wins: 8 }),
        split: makeMap({ rounds: 30, wins: undefined }),
      },
    };
    const partialMd = buildPrepMarkdown(
      partialScout,
      Object.entries(partialScout.maps),
      { demo: true, aliases },
      null,
    );
    // 20/40 = 50% across the 2 maps that have wins (not 20/70 = 29%).
    assert.ok(partialMd.includes("3 maps scouted · 70 rounds analysed · 50% overall round win rate (20/40) across 2 maps"));

    const allMissing = {
      ...opponentTeam,
      lowRateShare: 0,
      maps: {
        split: makeMap({ rounds: 30, wins: undefined }),
      },
    };
    const missingMd = buildPrepMarkdown(
      allMissing,
      Object.entries(allMissing.maps),
      { demo: true, aliases },
      null,
    );
    assert.ok(missingMd.includes("1 map scouted · 30 rounds analysed"));
    assert.equal(missingMd.includes("overall round win rate"), false);
  });

  it("escapes inline Markdown/HTML metacharacters, tilde, backslash, and pipe in compareTeam header cell without double-escaping", () => {
    const scout = {
      ...opponentTeam,
      maps: {
        ascent: opponentTeam.maps.ascent,
        haven: opponentTeam.maps.haven,
      },
    };
    const cmp = {
      ...c9gcTeam,
      name: "C9 *a*_`b`[c]<d>~e\\f|g",
      isC9: true,
      maps: {
        ascent: c9gcTeam.maps.ascent,
        haven: c9gcTeam.maps.haven,
      },
    };
    const md = buildPrepMarkdown(
      scout,
      Object.entries(scout.maps),
      { demo: false, aliases: new Map() },
      cmp,
    );

    const expectedCell = "C9 \\*a\\*\\_\\`b\\`\\[c\\]\\<d\\>\\~e\\\\f\\|g";
    const expectedInline = "C9 \\*a\\*\\_\\`b\\`\\[c\\]\\<d\\>\\~e\\\\f|g";
    assert.ok(md.includes(`# Match Prep Dossier: Alpha Esports vs ${expectedInline}`));
    const tableBlock = md.split("## Map Pool\n\n")[1].split("\n\n## Top Evidenced Cards")[0];
    const tableLines = tableBlock.split("\n");
    assert.equal(tableLines.length, 4);
    assert.equal(
      tableLines[0],
      `| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | ${expectedCell} Δ |`,
    );
    assert.equal((tableLines[0].match(/(?<!\\)(?:\\\\)*\|/g) ?? []).length, 8);
  });

  it("uses singular map grammar for 1 map scouted and across 1 map", () => {
    const singleMapScout = {
      ...opponentTeam,
      lowRateShare: 0,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 12 }),
      },
    };
    const singleMd = buildPrepMarkdown(
      singleMapScout,
      Object.entries(singleMapScout.maps),
      { demo: true, aliases },
      null,
    );
    assert.ok(singleMd.includes("1 map scouted · 20 rounds analysed · 60% overall round win rate (12/20)"));
    assert.equal(singleMd.includes("1 maps scouted"), false);

    const oneWinMapScout = {
      ...opponentTeam,
      lowRateShare: 0,
      maps: {
        ascent: makeMap({ rounds: 20, wins: 12 }),
        split: makeMap({ rounds: 18, wins: undefined }),
      },
    };
    const oneWinMd = buildPrepMarkdown(
      oneWinMapScout,
      Object.entries(oneWinMapScout.maps),
      { demo: true, aliases },
      null,
    );
    assert.ok(oneWinMd.includes("2 maps scouted · 38 rounds analysed · 60% overall round win rate (12/20) across 1 map"));
    assert.equal(oneWinMd.includes("across 1 maps"), false);
  });
});
