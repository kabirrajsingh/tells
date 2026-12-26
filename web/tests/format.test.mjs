import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agentTitle,
  fillText,
  mapTitle,
  pct,
  playerName,
  sideWord,
  teamAliases,
  teamName,
} from "../lib/format.ts";

const indexFixture = {
  generated: "2026-12-25",
  edition: "public",
  replaysIncluded: false,
  teams: [
    { id: "c9", name: "Cloud9", isC9: true, games: 10, rounds: 200, maps: ["haven"], players: 5 },
    { id: "c9gc", name: "Cloud9 GC", isC9: true, games: 12, rounds: 240, maps: ["haven"], players: 5 },
    { id: "opp1", name: "Alpha Esports", isC9: false, games: 8, rounds: 160, maps: ["haven"], players: 5 },
    { id: "opp2", name: "Bravo Gaming", isC9: false, games: 6, rounds: 120, maps: ["haven"], players: 5 },
  ],
};

const opponentTeam = {
  id: "opp1",
  name: "Alpha Esports",
  isC9: false,
  games: 8,
  rounds: 160,
  players: [
    { id: "p1", name: "SecretAce", agents: ["omen"] },
    { id: "p2", name: "HiddenDuel", agents: ["jett"] },
  ],
  maps: {},
};

const c9Team = {
  id: "c9",
  name: "Cloud9",
  isC9: true,
  games: 10,
  rounds: 200,
  players: [{ id: "c1", name: "C9Player", agents: ["sova"] }],
  maps: {},
};

describe("format helpers", () => {
  it("redacts non-C9 team and player names in demo mode while preserving Cloud9", () => {
    const aliases = teamAliases(indexFixture);
    assert.equal(aliases.has("c9"), false);
    assert.equal(aliases.has("c9gc"), false);
    assert.equal(aliases.get("opp1"), "Opponent A");
    assert.equal(aliases.get("opp2"), "Opponent B");

    const demoCtx = { demo: true, aliases };
    assert.equal(teamName(indexFixture.teams[0], demoCtx), "Cloud9");
    assert.equal(teamName(indexFixture.teams[1], demoCtx), "Cloud9 GC");
    assert.equal(teamName(indexFixture.teams[2], demoCtx), "Opponent A");
    assert.equal(teamName(indexFixture.teams[3], demoCtx), "Opponent B");
    assert.equal(teamName({ id: "unknown", name: "Secret Team", isC9: false }, demoCtx), "Opponent");

    assert.equal(playerName(opponentTeam, 0, demoCtx), "Player 1");
    assert.equal(playerName(opponentTeam, 1, demoCtx), "Player 2");
    assert.equal(playerName(opponentTeam, -1, demoCtx), "a player");
    assert.equal(playerName(opponentTeam, 99, demoCtx), "a player");

    const filled = fillText(
      "{team} on {map}: {player:0} sets up {player:1} ({player:-1}, {player:99})",
      opponentTeam,
      "haven",
      demoCtx,
    );
    assert.equal(filled, "Opponent A on Haven: Player 1 sets up Player 2 (a player, a player)");
    assert.equal(filled.includes("Alpha Esports"), false);
    assert.equal(filled.includes("SecretAce"), false);
    assert.equal(filled.includes("HiddenDuel"), false);

    assert.equal(fillText("{team} on {map}", c9Team, "ascent", demoCtx), "Cloud9 on Ascent");
  });

  it("preserves real team and player names when demo mode is off", () => {
    const aliases = teamAliases(indexFixture);
    const liveCtx = { demo: false, aliases };

    assert.equal(teamName(indexFixture.teams[2], liveCtx), "Alpha Esports");
    assert.equal(teamName(indexFixture.teams[3], liveCtx), "Bravo Gaming");
    assert.equal(playerName(opponentTeam, 0, liveCtx), "SecretAce");
    assert.equal(playerName(opponentTeam, 1, liveCtx), "HiddenDuel");
    assert.equal(playerName(opponentTeam, -1, liveCtx), "a player");
    assert.equal(playerName(opponentTeam, 99, liveCtx), "a player");

    assert.equal(
      fillText("{team} on {map}: {player:0} and {player:99}", opponentTeam, "haven", liveCtx),
      "Alpha Esports on Haven: SecretAce and a player",
    );
  });

  it("formats agent titles, percentages, map names, and sides", () => {
    assert.equal(agentTitle("kay/o"), "KAY/O");
    assert.equal(agentTitle("omen"), "Omen");
    assert.equal(agentTitle(null), "?");
    assert.equal(agentTitle(undefined), "?");
    assert.equal(agentTitle(""), "?");

    assert.equal(pct(0, 0), "–");
    assert.equal(pct(3, 4), "75%");
    assert.equal(pct(1, 3), "33%");

    assert.equal(mapTitle("haven"), "Haven");
    assert.equal(sideWord("attacker"), "Attack");
    assert.equal(sideWord("defender"), "Defence");
  });

  it("skips C9 teams and wraps teamAliases labels past Z", () => {
    const nonC9 = Array.from({ length: 28 }, (_, i) => ({
      id: `t${i}`,
      name: `Team ${i}`,
      isC9: false,
      games: 1,
      rounds: 20,
      maps: ["haven"],
      players: 5,
    }));
    const teams = [
      { id: "c9", name: "Cloud9", isC9: true, games: 10, rounds: 200, maps: ["haven"], players: 5 },
      ...nonC9.slice(0, 13),
      { id: "c9gc", name: "Cloud9 GC", isC9: true, games: 12, rounds: 240, maps: ["haven"], players: 5 },
      ...nonC9.slice(13),
    ];
    const aliases = teamAliases({ ...indexFixture, teams });
    assert.equal(aliases.has("c9"), false);
    assert.equal(aliases.has("c9gc"), false);
    assert.equal(aliases.size, 28);
    assert.equal(aliases.get("t0"), "Opponent A");
    assert.equal(aliases.get("t25"), "Opponent Z");
    assert.equal(aliases.get("t26"), "Opponent AA");
    assert.equal(aliases.get("t27"), "Opponent AB");
  });
});
