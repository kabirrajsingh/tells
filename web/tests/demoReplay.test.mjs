import assert from "node:assert/strict";
import { buildSyntheticDemoReplay } from "../lib/demoReplay.ts";

const ALLOWED_CLIP_KEYS = new Set(["round", "won", "events"]);
const ALLOWED_EVENT_KEYS = new Set(["t", "side", "agent", "x", "y", "kind", "label"]);
const FORBIDDEN_GRID_KEYS = [
  "gameId",
  "game_id",
  "seriesId",
  "series_id",
  "playerId",
  "player_id",
  "teamId",
  "team_id",
  "matchId",
  "match_id",
  "roundNumber",
  "round_no",
  "timestamp",
  "ts",
];

function makeSyntheticMap(singleSite = false) {
  const w = 60;
  const h = 40;
  const cell = 100; // 1 m per cell in synthetic cm coordinates
  const x0 = 0;
  const y0 = 0;
  const maskArr = new Uint8Array(w * h);

  // Carve walkable corridors & rooms so non-walkable walls surround interior lanes.
  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      const inMainLane = y >= 15 && y <= 24;
      const inWestRoom = x >= 6 && x <= 18 && y >= 8 && y <= 32;
      const inEastRoom = x >= 40 && x <= 53 && y >= 8 && y <= 32;
      const inMidCross = x >= 25 && x <= 33 && y >= 6 && y <= 33;
      if (inMainLane || inWestRoom || inEastRoom || inMidCross) {
        maskArr[y * w + x] = 1;
      }
    }
  }

  const sites = singleSite
    ? [{ name: "A", x: 4600, y: 1200 }]
    : [
        { name: "A", x: 4600, y: 1200 },
        { name: "C", x: 4600, y: 2800 },
      ];

  return {
    map: singleSite ? "synthetic-one-site" : "synthetic-haven",
    games: 0,
    cell,
    x0,
    y0,
    w,
    h,
    density: "",
    mask: "",
    zoneGrid: "",
    densityArr: new Uint8Array(w * h),
    maskArr,
    zoneArr: new Int16Array(w * h),
    zones: [
      { id: 0, name: "A Lobby", x: 2900, y: 1800 },
      { id: 1, name: "C Door", x: 2900, y: 2600 },
    ],
    sites,
    spawns: {
      attacker: [1000, 2000],
      defender: [4900, 2000],
    },
  };
}

function assertWalkable(map, evt, ctx) {
  assert.ok(Number.isFinite(evt.x) && Number.isFinite(evt.y), `${ctx}: non-finite coordinates`);
  const gx = Math.round((evt.x - map.x0) / map.cell);
  const gy = Math.round((evt.y - map.y0) / map.cell);
  assert.ok(
    gx >= 0 && gy >= 0 && gx < map.w && gy < map.h,
    `${ctx}: out of bounds (${gx}, ${gy}) for ${map.w}x${map.h}`,
  );
  assert.equal(
    map.maskArr[gy * map.w + gx],
    1,
    `${ctx}: point (${evt.x}, ${evt.y}) -> cell (${gx}, ${gy}) is not walkable`,
  );
}

function assertNoGridKeys(clip) {
  for (const key of Object.keys(clip)) {
    assert.ok(ALLOWED_CLIP_KEYS.has(key), `unexpected clip key: ${key}`);
    assert.ok(!FORBIDDEN_GRID_KEYS.includes(key), `forbidden GRID key on clip: ${key}`);
  }
  for (const evt of clip.events) {
    for (const key of Object.keys(evt)) {
      assert.ok(ALLOWED_EVENT_KEYS.has(key), `unexpected event key: ${key}`);
      assert.ok(!FORBIDDEN_GRID_KEYS.includes(key), `forbidden GRID key on event: ${key}`);
    }
  }
}

function assertNoDuplicateTracks(clip, ctx) {
  const seen = new Set();
  for (const evt of clip.events) {
    if (evt.kind !== "pos") continue;
    const key = `${evt.t}|${evt.side}|${evt.agent}`;
    assert.ok(!seen.has(key), `${ctx}: duplicate (side, agent) track at t=${evt.t} (${evt.side}/${evt.agent})`);
    seen.add(key);
  }
}

function runSuite() {
  const map = makeSyntheticMap(false);
  const tell = { agent: "omen", ability: "dark cover", zone: 0, site: 0 };

  const first = buildSyntheticDemoReplay(map, tell);
  const second = buildSyntheticDemoReplay(map, tell);

  // 1. Determinism
  assert.deepEqual(first, second, "buildSyntheticDemoReplay must be deterministic");
  assert.equal(first.length, 1, "expected exactly one synthetic replay clip");

  const clip = first[0];
  // 2. Round label & win flag
  assert.ok(clip.round.startsWith("Synthetic Demo"), `expected round to start with 'Synthetic Demo', got ${clip.round}`);
  assert.equal(clip.won, true);

  // 3. Zero raw GRID keys + zero duplicate (side, agent) tracks at any timestamp
  assertNoGridKeys(clip);
  assertNoDuplicateTracks(clip, "omen");

  // 4. Monotonic time ordering + strictly bounded walkable points
  let prevT = -Infinity;
  for (let i = 0; i < clip.events.length; i++) {
    const evt = clip.events[i];
    assert.ok(evt.t >= prevT, `events not sorted by time at index ${i}: ${evt.t} < ${prevT}`);
    prevT = evt.t;
    assertWalkable(map, evt, `event[${i}] (${evt.kind}/${evt.agent})`);
  }

  // 5. Exact cue + plant events
  const cues = clip.events.filter((e) => e.kind === "cue");
  const plants = clip.events.filter((e) => e.kind === "plant");
  assert.equal(cues.length, 1, `expected exactly 1 cue event, got ${cues.length}`);
  assert.equal(plants.length, 1, `expected exactly 1 plant event, got ${plants.length}`);
  assert.equal(cues[0].agent, "omen");
  assert.equal(cues[0].side, 0);
  assert.equal(cues[0].label, "dark cover");
  assert.equal(plants[0].side, 0);
  assert.equal(plants[0].label, "A Site");

  // Support pool uses normalized "kay/o" key (never "kayo")
  const omenAtkAgents = new Set(clip.events.filter((e) => e.kind === "pos" && e.side === 0).map((e) => e.agent));
  assert.ok(omenAtkAgents.has("kay/o"), `expected kay/o in support roster, got ${[...omenAtkAgents].join(",")}`);
  assert.ok(!omenAtkAgents.has("kayo"), "support roster must not contain legacy 'kayo' key");

  // Outer attackers remain clearly separated (>= 80 cm) at t = 15 while staying walkable
  const atkAt15 = clip.events.filter((e) => e.kind === "pos" && e.side === 0 && e.t === 15);
  assert.equal(atkAt15.length, 5, `expected 5 attacker positions at t=15, got ${atkAt15.length}`);
  let maxAtkSep = 0;
  for (let i = 0; i < atkAt15.length; i++) {
    assertWalkable(map, atkAt15[i], `atk@15[${i}] (${atkAt15[i].agent})`);
    for (let j = i + 1; j < atkAt15.length; j++) {
      const d = Math.hypot(atkAt15[i].x - atkAt15[j].x, atkAt15[i].y - atkAt15[j].y);
      if (d > maxAtkSep) maxAtkSep = d;
    }
  }
  assert.ok(maxAtkSep >= 80, `expected outer attackers separated by >= 80 cm at t=15, got ${maxAtkSep.toFixed(1)} cm`);

  // Includes supporting tactical layers (positions, utility casts, kills)
  assert.ok(clip.events.some((e) => e.kind === "pos"), "expected pos events");
  assert.ok(clip.events.some((e) => e.kind === "cast"), "expected cast events");
  assert.ok(clip.events.some((e) => e.kind === "kill"), "expected kill events");

  // 6. Cue agents that previously collided with the fixed attacker roster (jett, sova, uppercase Jett) + hyphenated ability
  const cueCases = [
    { agent: "jett", ability: "tailwind", expectedCueAgent: "jett", expectedLabel: "tailwind" },
    { agent: "sova", ability: "recon-bolt", expectedCueAgent: "sova", expectedLabel: "recon bolt" },
    { agent: "Jett", ability: "cloudburst", expectedCueAgent: "jett", expectedLabel: "cloudburst" },
    { agent: "omen", ability: "dark-cover", expectedCueAgent: "omen", expectedLabel: "dark cover" },
  ];
  for (const tc of cueCases) {
    const tcClips = buildSyntheticDemoReplay(map, { agent: tc.agent, ability: tc.ability, zone: 0, site: 0 });
    assert.equal(tcClips.length, 1);
    const tcClip = tcClips[0];
    assert.ok(tcClip.round.startsWith("Synthetic Demo"));
    assertNoGridKeys(tcClip);
    assertNoDuplicateTracks(tcClip, `cue=${tc.agent}`);
    for (let i = 0; i < tcClip.events.length; i++) {
      assertWalkable(map, tcClip.events[i], `cue=${tc.agent}[${i}]`);
    }
    const tcCues = tcClip.events.filter((e) => e.kind === "cue");
    const tcPlants = tcClip.events.filter((e) => e.kind === "plant");
    assert.equal(tcCues.length, 1);
    assert.equal(tcPlants.length, 1);
    assert.equal(tcCues[0].agent, tc.expectedCueAgent);
    assert.equal(tcCues[0].label, tc.expectedLabel);
    const atkAgents = new Set(tcClip.events.filter((e) => e.kind === "pos" && e.side === 0).map((e) => e.agent));
    assert.equal(atkAgents.size, 5, `cue=${tc.agent}: expected 5 unique attacker agents, got ${[...atkAgents].join(",")}`);
    assert.ok(atkAgents.has(tc.expectedCueAgent));
  }

  // 7. Edge case: single-site map & out-of-range zone/site indices + empty agent/ability fallbacks
  const singleSiteMap = makeSyntheticMap(true);
  const fallbackClips = buildSyntheticDemoReplay(singleSiteMap, { agent: "", ability: "", zone: 99, site: 99 });
  assert.equal(fallbackClips.length, 1);
  assert.ok(fallbackClips[0].round.startsWith("Synthetic Demo"));
  assertNoGridKeys(fallbackClips[0]);
  assertNoDuplicateTracks(fallbackClips[0], "fallback");
  for (let i = 0; i < fallbackClips[0].events.length; i++) {
    assertWalkable(singleSiteMap, fallbackClips[0].events[i], `fallback[${i}]`);
  }
  const fbCues = fallbackClips[0].events.filter((e) => e.kind === "cue");
  const fbPlants = fallbackClips[0].events.filter((e) => e.kind === "plant");
  assert.equal(fbCues.length, 1);
  assert.equal(fbCues[0].agent, "omen");
  assert.equal(fbPlants.length, 1);

  console.log(
    `OK: demoReplay.test.mjs passed (${clip.events.length} walkable events, 1 cue, 1 plant, deterministic, zero GRID keys)`,
  );
}

runSuite();
