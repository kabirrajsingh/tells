import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildVetoPool,
  formatVetoMarkdown,
  recommendStartSide,
  resolveVetoSteps,
  suggestBo3Veto,
  vetoSequenceForPoolSize,
} from "../lib/veto.ts";

function makeMap(opts = {}) {
  const rounds = opts.rounds ?? 100;
  const wins = Object.hasOwn(opts, "wins") ? opts.wins : 50;
  const matches = opts.matches ?? 4;
  const atkRounds = opts.atkRounds ?? 50;
  const atkWins = Object.hasOwn(opts, "atkWins") ? opts.atkWins : 25;
  const defRounds = opts.defRounds ?? 50;
  const defWins = Object.hasOwn(opts, "defWins") ? opts.defWins : 25;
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
    pi: {},
    cards: [],
  };
}

function makeTeam(id, name, isC9, maps) {
  return {
    id,
    name,
    isC9,
    gc: isC9,
    lowRateShare: 0,
    players: [],
    maps,
  };
}

describe("veto planner helpers", () => {
  it("returns exact BO3 veto sequences for pool sizes 2 through 7", () => {
    assert.deepEqual(vetoSequenceForPoolSize(2), []);
    assert.deepEqual(vetoSequenceForPoolSize(0), []);

    assert.deepEqual(
      vetoSequenceForPoolSize(3).map((s) => [s.index, s.actor, s.action, s.label]),
      [
        [0, "compare", "pick", "Pick 1"],
        [1, "scout", "pick", "Pick 1"],
        [2, "decider", "decider", "Decider"],
      ],
    );

    assert.deepEqual(
      vetoSequenceForPoolSize(4).map((s) => [s.index, s.actor, s.action, s.label]),
      [
        [0, "compare", "ban", "Ban 1"],
        [1, "compare", "pick", "Pick 1"],
        [2, "scout", "pick", "Pick 1"],
        [3, "decider", "decider", "Decider"],
      ],
    );

    assert.deepEqual(
      vetoSequenceForPoolSize(5).map((s) => [s.index, s.actor, s.action, s.label]),
      [
        [0, "compare", "ban", "Ban 1"],
        [1, "scout", "ban", "Ban 1"],
        [2, "compare", "pick", "Pick 1"],
        [3, "scout", "pick", "Pick 1"],
        [4, "decider", "decider", "Decider"],
      ],
    );

    assert.deepEqual(
      vetoSequenceForPoolSize(6).map((s) => [s.index, s.actor, s.action, s.label]),
      [
        [0, "compare", "ban", "Ban 1"],
        [1, "scout", "ban", "Ban 1"],
        [2, "compare", "pick", "Pick 1"],
        [3, "scout", "pick", "Pick 1"],
        [4, "compare", "ban", "Ban 2"],
        [5, "decider", "decider", "Decider"],
      ],
    );

    const expected7 = [
      [0, "compare", "ban", "Ban 1"],
      [1, "scout", "ban", "Ban 1"],
      [2, "compare", "pick", "Pick 1"],
      [3, "scout", "pick", "Pick 1"],
      [4, "compare", "ban", "Ban 2"],
      [5, "scout", "ban", "Ban 2"],
      [6, "decider", "decider", "Decider"],
    ];
    assert.deepEqual(
      vetoSequenceForPoolSize(7).map((s) => [s.index, s.actor, s.action, s.label]),
      expected7,
    );
    assert.deepEqual(
      vetoSequenceForPoolSize(9).map((s) => [s.index, s.actor, s.action, s.label]),
      expected7,
    );
  });

  it("caps buildVetoPool at 7 shared valid maps by combined rounds with deterministic ordering", () => {
    const scoutMaps = {
      lotus: makeMap({ rounds: 20, wins: 10 }),   // 50%
      ascent: makeMap({ rounds: 20, wins: 10 }),  // 50%
      haven: makeMap({ rounds: 20, wins: 10 }),   // 50%
      bind: makeMap({ rounds: 10, wins: 5 }),     // lowSample, combined 30
      split: makeMap({ rounds: 30, wins: 15 }),   // combined 60
      pearl: makeMap({ rounds: 20, wins: 10 }),   // combined 40
      abyss: makeMap({ rounds: 20, wins: 10 }),   // combined 40
      sunset: makeMap({ rounds: 15, wins: 6 }),   // 40%, combined 30
      breeze: makeMap({ rounds: 15, wins: 6 }),   // 40%, combined 30 (beats sunset alphabetically)
      nowins: makeMap({ rounds: 50, wins: undefined }), // excluded
      zerord: makeMap({ rounds: 0, wins: 0 }),    // excluded
      unshared: makeMap({ rounds: 80, wins: 40 }), // excluded (not in compare)
    };
    const cmpMaps = {
      lotus: makeMap({ rounds: 20, wins: 12 }),   // +10 pp, combined 40
      ascent: makeMap({ rounds: 20, wins: 12 }),  // +10 pp, combined 40
      haven: makeMap({ rounds: 30, wins: 18 }),   // +10 pp, combined 50
      bind: makeMap({ rounds: 20, wins: 10 }),    // 0 pp, combined 30 (beats breeze? no, bind < breeze)
      split: makeMap({ rounds: 30, wins: 15 }),   // 0 pp, combined 60
      pearl: makeMap({ rounds: 20, wins: 10 }),   // 0 pp, combined 40
      abyss: makeMap({ rounds: 20, wins: 10 }),   // 0 pp, combined 40
      sunset: makeMap({ rounds: 15, wins: 9 }),   // +20 pp, combined 30 (dropped by cap)
      breeze: makeMap({ rounds: 15, wins: 9 }),   // +20 pp, combined 30 (dropped by cap: bind < breeze)
      nowins: makeMap({ rounds: 50, wins: 25 }),
      zerord: makeMap({ rounds: 50, wins: 25 }),
    };

    const cmp = makeTeam("c9gc", "Cloud9 GC", true, cmpMaps);
    const fwd = buildVetoPool(Object.entries(scoutMaps), cmp);
    const rev = buildVetoPool(Object.entries(scoutMaps).reverse(), cmp);

    // Top 7 by combinedRounds: split(60), haven(50), abyss(40), ascent(40), lotus(40), pearl(40), bind(30)
    // Sorted by pp desc, combinedRounds desc, map asc:
    const expectedOrder = ["haven", "ascent", "lotus", "split", "abyss", "pearl", "bind"];
    assert.deepEqual(fwd.map((e) => e.map), expectedOrder);
    assert.deepEqual(rev, fwd);
    assert.equal(fwd.length, 7);
    assert.equal(fwd.find((e) => e.map === "bind")?.lowSample, true);
    assert.equal(fwd.find((e) => e.map === "bind")?.teamRounds, 10);
    assert.equal(fwd.find((e) => e.map === "bind")?.cmpRounds, 20);
    assert.equal(fwd.find((e) => e.map === "haven")?.lowSample, false);
  });

  it("suggests optimal greedy BO3 veto order on the 7-map C9 GC vs Opponent A pool", () => {
    const scoutMaps = {
      lotus: makeMap({ rounds: 100, wins: 50 }),
      abyss: makeMap({ rounds: 100, wins: 50 }),
      pearl: makeMap({ rounds: 100, wins: 50 }),
      haven: makeMap({ rounds: 100, wins: 50 }),
      split: makeMap({ rounds: 100, wins: 50 }),
      ascent: makeMap({ rounds: 100, wins: 50 }),
      sunset: makeMap({ rounds: 100, wins: 50 }),
    };
    const cmpMaps = {
      lotus: makeMap({ rounds: 100, wins: 64 }),  // +14
      abyss: makeMap({ rounds: 100, wins: 60 }),  // +10
      pearl: makeMap({ rounds: 100, wins: 52 }),  // +2
      haven: makeMap({ rounds: 100, wins: 51 }),  // +1
      split: makeMap({ rounds: 100, wins: 45 }),  // −5
      ascent: makeMap({ rounds: 100, wins: 38 }), // −12
      sunset: makeMap({ rounds: 100, wins: 34 }), // −16
    };

    const pool = buildVetoPool(Object.entries(scoutMaps), makeTeam("c9gc", "Cloud9 GC", true, cmpMaps));
    const order = suggestBo3Veto(pool);
    assert.deepEqual(order, ["sunset", "lotus", "abyss", "ascent", "split", "pearl", "haven"]);
    assert.equal(new Set(order).size, 7);
  });

  it("deprioritizes low-sample maps in suggestBo3Veto until no qualified maps remain", () => {
    const pool = [
      { map: "tinygood", pp: 40, lowSample: true, combinedRounds: 20, cmpRounds: 10, teamRounds: 10 },
      { map: "tinybad", pp: -40, lowSample: true, combinedRounds: 20, cmpRounds: 10, teamRounds: 10 },
      { map: "lotus", pp: 12, lowSample: false, combinedRounds: 40, cmpRounds: 20, teamRounds: 20 },
      { map: "abyss", pp: 4, lowSample: false, combinedRounds: 40, cmpRounds: 20, teamRounds: 20 },
      { map: "ascent", pp: -10, lowSample: false, combinedRounds: 40, cmpRounds: 20, teamRounds: 20 },
    ];
    // n = 5: compare Ban 1, scout Ban 1, compare Pick 1, scout Pick 1, Decider
    // First 3 steps consume qualified maps: ascent (-10), lotus (+12), abyss (+4).
    // Remaining are low-sample: tinybad (-40), tinygood (+40).
    // scout Pick 1 picks lowest pp (tinybad), Decider gets tinygood.
    assert.deepEqual(suggestBo3Veto(pool), ["ascent", "lotus", "abyss", "tinybad", "tinygood"]);
  });

  it("recommends start side with proper chooser, <10 rd guard, DEF tie-break, and k/n rationale", () => {
    const scoutMap = makeMap({ atkRounds: 20, atkWins: 14, defRounds: 20, defWins: 10 }); // 70% ATK vs 50% DEF
    const cmpMap = makeMap({ atkRounds: 20, atkWins: 8, defRounds: 20, defWins: 12 });    // 40% ATK vs 60% DEF

    // Bans never have side choice.
    assert.equal(recommendStartSide(scoutMap, cmpMap, "ban", "compare"), null);
    assert.equal(recommendStartSide(scoutMap, cmpMap, "ban", "scout"), null);

    // compare picks map => scout chooses start side (from scoutMap).
    assert.deepEqual(recommendStartSide(scoutMap, cmpMap, "pick", "compare"), {
      side: "ATK",
      chooser: "scout",
      rationale: "70% ATK (14/20) vs 50% DEF (10/20)",
    });

    // scout picks map => compare chooses start side (from cmpMap).
    assert.deepEqual(recommendStartSide(scoutMap, cmpMap, "pick", "scout"), {
      side: "DEF",
      chooser: "compare",
      rationale: "60% DEF (12/20) vs 40% ATK (8/20)",
    });

    // decider => compare chooses start side (from cmpMap).
    assert.deepEqual(recommendStartSide(scoutMap, cmpMap, "decider", "decider"), {
      side: "DEF",
      chooser: "compare",
      rationale: "60% DEF (12/20) vs 40% ATK (8/20)",
    });

    // Tie resolves to DEF.
    const tiedMap = makeMap({ atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 });
    assert.deepEqual(recommendStartSide(scoutMap, tiedMap, "decider", "decider"), {
      side: "DEF",
      chooser: "compare",
      rationale: "Even 50% (10/20 DEF, 10/20 ATK) · tie → DEF",
    });

    // < 10 rounds on either side returns null.
    const lowAtk = makeMap({ atkRounds: 9, atkWins: 9, defRounds: 15, defWins: 5 });
    const lowDef = makeMap({ atkRounds: 15, atkWins: 10, defRounds: 9, defWins: 1 });
    assert.equal(recommendStartSide(scoutMap, lowAtk, "pick", "scout"), null);
    assert.equal(recommendStartSide(scoutMap, lowDef, "decider", "decider"), null);
    assert.equal(recommendStartSide(lowAtk, cmpMap, "pick", "compare"), null);
    assert.equal(recommendStartSide(undefined, undefined, "decider", "decider"), null);
  });

  it("auto-fills the final decider in resolveVetoSteps and formats Markdown with redaction and series summary", () => {
    const scoutMaps = {
      lotus: makeMap({ rounds: 40, wins: 18, atkRounds: 20, atkWins: 9, defRounds: 20, defWins: 9 }),
      abyss: makeMap({ rounds: 40, wins: 16, atkRounds: 20, atkWins: 6, defRounds: 20, defWins: 10 }), // 50% DEF vs 30% ATK
      pearl: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      haven: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      split: makeMap({ rounds: 40, wins: 22, atkRounds: 20, atkWins: 11, defRounds: 20, defWins: 11 }),
      ascent: makeMap({ rounds: 40, wins: 25, atkRounds: 20, atkWins: 12, defRounds: 20, defWins: 13 }),
      sunset: makeMap({ rounds: 40, wins: 26, atkRounds: 20, atkWins: 13, defRounds: 20, defWins: 13 }),
    };
    const cmpMaps = {
      lotus: makeMap({ rounds: 40, wins: 24, atkRounds: 20, atkWins: 12, defRounds: 20, defWins: 12 }),
      abyss: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      pearl: makeMap({ rounds: 40, wins: 21, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 11 }),
      haven: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 14, defRounds: 20, defWins: 6 }), // 70% ATK vs 30% DEF
      split: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      ascent: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 8, defRounds: 20, defWins: 12 }), // 60% DEF vs 40% ATK
      sunset: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
    };
    const pool = buildVetoPool(Object.entries(scoutMaps), makeTeam("c9gc", "Cloud9 GC", true, cmpMaps));

    // Only 6 picks supplied -> 7th (decider) auto-fills to "haven".
    const steps = resolveVetoSteps(
      pool,
      ["sunset", "lotus", "abyss", "ascent", "split", "pearl"],
      scoutMaps,
      cmpMaps,
    );
    assert.equal(steps.length, 7);
    assert.equal(steps[6].map, "haven");
    assert.equal(steps[6].action, "decider");
    assert.equal(steps[6].sideRec?.chooser, "compare");
    assert.equal(steps[6].sideRec?.side, "ATK");

    // Empty / unresolved steps return [].
    assert.deepEqual(formatVetoMarkdown(resolveVetoSteps(pool, [], scoutMaps, cmpMaps), "Cloud9 GC", "Opponent A"), []);
    assert.deepEqual(formatVetoMarkdown([], "Cloud9 GC", "Opponent A"), []);

    // Redacted names preserved; Markdown lines and series summary are exact.
    const lines = formatVetoMarkdown(steps, "Cloud9 GC", "Opponent A");
    assert.deepEqual(lines, [
      "## BO3 Veto Plan (Cloud9 GC vs Opponent A)",
      "",
      "1. **Cloud9 GC Ban 1:** Sunset (−15 pp)",
      "2. **Opponent A Ban 1:** Lotus (+15 pp)",
      "3. **Cloud9 GC Pick 1:** Abyss (+10 pp) — Opponent A starts DEF (50% DEF (10/20) vs 30% ATK (6/20))",
      "4. **Opponent A Pick 1:** Ascent (−12 pp) — Cloud9 GC starts DEF (60% DEF (12/20) vs 40% ATK (8/20))",
      "5. **Cloud9 GC Ban 2:** Split (−5 pp)",
      "6. **Opponent A Ban 2:** Pearl (+3 pp)",
      "7. **Decider:** Haven (0 pp) — Cloud9 GC starts ATK (70% ATK (14/20) vs 30% DEF (6/20))",
      "",
      "**Series maps:** Map 1 Abyss · Map 2 Ascent · Decider Haven",
    ]);

    // Cloud9 self-scouting names the actual side chooser explicitly instead of assuming Cloud9 is compare.
    const selfScoutLines = formatVetoMarkdown(steps, "Opponent A", "Cloud9 GC");
    assert.deepEqual(selfScoutLines, [
      "## BO3 Veto Plan (Opponent A vs Cloud9 GC)",
      "",
      "1. **Opponent A Ban 1:** Sunset (−15 pp)",
      "2. **Cloud9 GC Ban 1:** Lotus (+15 pp)",
      "3. **Opponent A Pick 1:** Abyss (+10 pp) — Cloud9 GC starts DEF (50% DEF (10/20) vs 30% ATK (6/20))",
      "4. **Cloud9 GC Pick 1:** Ascent (−12 pp) — Opponent A starts DEF (60% DEF (12/20) vs 40% ATK (8/20))",
      "5. **Opponent A Ban 2:** Split (−5 pp)",
      "6. **Cloud9 GC Ban 2:** Pearl (+3 pp)",
      "7. **Decider:** Haven (0 pp) — Opponent A starts ATK (70% ATK (14/20) vs 30% DEF (6/20))",
      "",
      "**Series maps:** Map 1 Abyss · Map 2 Ascent · Decider Haven",
    ]);

    // Duplicate or unknown picks leave slots null and prevent double-assignment.
    const partial = resolveVetoSteps(pool, ["sunset", "sunset", "nonexistent"], scoutMaps, cmpMaps);
    assert.equal(partial[0].map, "sunset");
    assert.equal(partial[1].map, null);
    assert.equal(partial[2].map, null);
    assert.equal(partial[6].map, null);
  });

  it("auto-fills decider from 6 picks and clears Ban 2 plus Decider when popping to 5 picks", () => {
    const scoutMaps = {
      lotus: makeMap({ rounds: 100, wins: 50 }),
      abyss: makeMap({ rounds: 100, wins: 50 }),
      pearl: makeMap({ rounds: 100, wins: 50 }),
      haven: makeMap({ rounds: 100, wins: 50 }),
      split: makeMap({ rounds: 100, wins: 50 }),
      ascent: makeMap({ rounds: 100, wins: 50 }),
      sunset: makeMap({ rounds: 100, wins: 50 }),
    };
    const cmpMaps = {
      lotus: makeMap({ rounds: 100, wins: 64 }),
      abyss: makeMap({ rounds: 100, wins: 60 }),
      pearl: makeMap({ rounds: 100, wins: 52 }),
      haven: makeMap({ rounds: 100, wins: 51 }),
      split: makeMap({ rounds: 100, wins: 45 }),
      ascent: makeMap({ rounds: 100, wins: 38 }),
      sunset: makeMap({ rounds: 100, wins: 34 }),
    };
    const pool = buildVetoPool(Object.entries(scoutMaps), makeTeam("c9gc", "Cloud9 GC", true, cmpMaps));
    const suggested = suggestBo3Veto(pool);
    assert.equal(suggested.length, 7);

    const fromSix = resolveVetoSteps(pool, suggested.slice(0, 6), scoutMaps, cmpMaps);
    assert.equal(fromSix.length, 7);
    assert.deepEqual(fromSix.map((s) => s.map), suggested);
    assert.equal(fromSix[6].action, "decider");
    assert.equal(fromSix[6].map, suggested[6]);

    const afterUndo = resolveVetoSteps(pool, suggested.slice(0, 5), scoutMaps, cmpMaps);
    assert.deepEqual(afterUndo.slice(0, 5).map((s) => s.map), suggested.slice(0, 5));
    assert.equal(afterUndo[5].label, "Ban 2");
    assert.equal(afterUndo[5].map, null);
    assert.equal(afterUndo[6].action, "decider");
    assert.equal(afterUndo[6].map, null);
  });

  it("collapses newlines and escapes Markdown metacharacters in formatVetoMarkdown while keeping normal names clean", () => {
    const scoutMaps = {
      haven: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 14, defRounds: 20, defWins: 6 }),
      ascent: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      sunset: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 8, defRounds: 20, defWins: 12 }),
    };
    const cmpMaps = {
      haven: makeMap({ rounds: 40, wins: 24, atkRounds: 20, atkWins: 12, defRounds: 20, defWins: 12 }),
      ascent: makeMap({ rounds: 40, wins: 16, atkRounds: 20, atkWins: 6, defRounds: 20, defWins: 10 }),
      sunset: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
    };
    const pool = buildVetoPool(Object.entries(scoutMaps), makeTeam("cmp", "cmp", true, cmpMaps));
    const steps = resolveVetoSteps(pool, ["haven", "ascent"], scoutMaps, cmpMaps);

    const dirtyLines = formatVetoMarkdown(
      steps,
      "Cmp\r\n*Team*_`[1]`<x>\\",
      "Scout\n**Evil**_`[2]`<y>",
    );
    const expCmp = "Cmp \\*Team\\*\\_\\`\\[1\\]\\`\\<x\\>\\\\";
    const expScout = "Scout \\*\\*Evil\\*\\*\\_\\`\\[2\\]\\`\\<y\\>";
    assert.equal(dirtyLines[0], `## BO3 Veto Plan (${expCmp} vs ${expScout})`);
    assert.ok(dirtyLines[2].startsWith(`1. **${expCmp} Pick 1:** Haven (+10 pp) — ${expScout} starts ATK (`));
    assert.ok(dirtyLines[3].startsWith(`2. **${expScout} Pick 1:** Ascent (−10 pp) — ${expCmp} starts DEF (`));
    assert.ok(dirtyLines[4].startsWith(`3. **Decider:** Sunset (0 pp) — ${expCmp} starts DEF (`));
    assert.equal(dirtyLines.some((line) => line.includes("\n") || line.includes("\r")), false);

    const cleanLines = formatVetoMarkdown(steps, "Cloud9 GC", "Opponent A");
    assert.equal(cleanLines[0], "## BO3 Veto Plan (Cloud9 GC vs Opponent A)");
    assert.equal(cleanLines.some((line) => line.includes("\\")), false);
  });

  it("escapes tilde metacharacters and omits leading space when actor name is blank in formatVetoMarkdown", () => {
    const scoutMaps = {
      haven: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 14, defRounds: 20, defWins: 6 }),
      ascent: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
      sunset: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 8, defRounds: 20, defWins: 12 }),
    };
    const cmpMaps = {
      haven: makeMap({ rounds: 40, wins: 24, atkRounds: 20, atkWins: 12, defRounds: 20, defWins: 12 }),
      ascent: makeMap({ rounds: 40, wins: 16, atkRounds: 20, atkWins: 6, defRounds: 20, defWins: 10 }),
      sunset: makeMap({ rounds: 40, wins: 20, atkRounds: 20, atkWins: 10, defRounds: 20, defWins: 10 }),
    };
    const pool = buildVetoPool(Object.entries(scoutMaps), makeTeam("cmp", "cmp", true, cmpMaps));
    const steps = resolveVetoSteps(pool, ["haven", "ascent"], scoutMaps, cmpMaps);

    const tildeLines = formatVetoMarkdown(steps, "Team~One", "~~Opp~~");
    assert.equal(tildeLines[0], "## BO3 Veto Plan (Team\\~One vs \\~\\~Opp\\~\\~)");
    assert.ok(tildeLines[2].startsWith("1. **Team\\~One Pick 1:** Haven (+10 pp) — \\~\\~Opp\\~\\~ starts ATK ("));
    assert.ok(tildeLines[3].startsWith("2. **\\~\\~Opp\\~\\~ Pick 1:** Ascent (−10 pp) — Team\\~One starts DEF ("));

    const blankActorLines = formatVetoMarkdown(steps, "   \t  ", "");
    assert.ok(blankActorLines[2].startsWith("1. **Pick 1:** Haven (+10 pp)"));
    assert.ok(blankActorLines[3].startsWith("2. **Pick 1:** Ascent (−10 pp)"));
    assert.ok(blankActorLines[4].startsWith("3. **Decider:** Sunset (0 pp)"));
    assert.equal(blankActorLines.some((line) => line.includes(". ** ")), false);
  });
});
