import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearDataCache, loadIndex, loadMap, loadTeam } from "../lib/data.ts";

const originalFetch = globalThis.fetch;

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function int16LEToBase64(values) {
  const buf = new ArrayBuffer(values.length * 2);
  const view = new DataView(buf);
  values.forEach((v, i) => view.setInt16(i * 2, v, true));
  return bytesToBase64(new Uint8Array(buf));
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  clearDataCache();
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  clearDataCache();
  globalThis.fetch = originalFetch;
});

describe("data loader cache and binary decoding", () => {
  it("deduplicates concurrent in-flight fetches and caches resolved index and team docs", async () => {
    const indexGate = deferred();
    const teamGate = deferred();
    const calls = [];

    globalThis.fetch = (url) => {
      calls.push(String(url));
      if (String(url).endsWith("/data/index.json")) return indexGate.promise;
      if (String(url).endsWith("/data/teams/3429.json")) return teamGate.promise;
      throw new Error(`unexpected URL: ${url}`);
    };

    const pIdx1 = loadIndex();
    const pIdx2 = loadIndex();
    const pTeam1 = loadTeam("3429");
    const pTeam2 = loadTeam("3429");

    assert.equal(calls.length, 2);

    const indexFixture = { generated: "2026-12-25", teams: [] };
    const teamFixture = { id: "3429", name: "Cloud9 GC", isC9: true, gc: true, maps: {} };

    indexGate.resolve(jsonResponse(indexFixture));
    teamGate.resolve(jsonResponse(teamFixture));

    const [idx1, idx2, team1, team2] = await Promise.all([pIdx1, pIdx2, pTeam1, pTeam2]);
    assert.deepEqual(idx1, indexFixture);
    assert.equal(idx1, idx2);
    assert.deepEqual(team1, teamFixture);
    assert.equal(team1, team2);

    const idx3 = await loadIndex();
    const team3 = await loadTeam("3429");
    assert.equal(idx3, idx1);
    assert.equal(team3, team1);
    assert.equal(calls.length, 2);
  });

  it("evicts HTTP 503 and rejected network errors so subsequent retries succeed", async () => {
    let indexCalls = 0;
    let teamCalls = 0;

    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.endsWith("/data/index.json")) {
        indexCalls += 1;
        if (indexCalls === 1) return jsonResponse({ error: "unavailable" }, 503);
        return jsonResponse({ generated: "2026-12-25", ok: true });
      }
      if (s.endsWith("/data/teams/3429.json")) {
        teamCalls += 1;
        if (teamCalls === 1) throw new TypeError("network down");
        return jsonResponse({ id: "3429", name: "Cloud9 GC" });
      }
      throw new Error(`unexpected URL: ${url}`);
    };

    await assert.rejects(() => loadIndex(), /index\.json: 503/);
    const idxRetry = await loadIndex();
    assert.deepEqual(idxRetry, { generated: "2026-12-25", ok: true });
    assert.equal(indexCalls, 2);

    await assert.rejects(() => loadTeam("3429"), /network down/);
    const teamRetry = await loadTeam("3429");
    assert.deepEqual(teamRetry, { id: "3429", name: "Cloud9 GC" });
    assert.equal(teamCalls, 2);
  });

  it("decodes base64 density, mask, and signed LE zoneGrid for maps, caches, and evicts on failure", async () => {
    const densityBytes = Uint8Array.from([0, 42, 255]);
    const maskBytes = Uint8Array.from([0, 1, 1]);
    const zoneValues = [-1, 0, 17];

    const mapFixture = {
      map: "lotus",
      games: 12,
      cell: 50,
      x0: -100,
      y0: -200,
      w: 3,
      h: 1,
      density: bytesToBase64(densityBytes),
      mask: bytesToBase64(maskBytes),
      zoneGrid: int16LEToBase64(zoneValues),
      zones: [{ id: 17, name: "A Root", x: 0, y: 0 }],
      sites: [{ name: "A", x: 10, y: 20 }],
      spawns: { attacker: [0, 0], defender: [50, 50] },
    };

    let mapCalls = 0;
    globalThis.fetch = async (url) => {
      assert.equal(String(url), "/data/maps/lotus.json");
      mapCalls += 1;
      if (mapCalls === 1) return jsonResponse({ error: "unavailable" }, 503);
      return jsonResponse(mapFixture);
    };

    await assert.rejects(() => loadMap("lotus"), /maps\/lotus\.json: 503/);

    const p1 = loadMap("lotus");
    const p2 = loadMap("lotus");
    const [m1, m2] = await Promise.all([p1, p2]);

    assert.equal(mapCalls, 2);
    assert.equal(m1, m2);
    assert.ok(m1.densityArr instanceof Uint8Array);
    assert.ok(m1.maskArr instanceof Uint8Array);
    assert.ok(m1.zoneArr instanceof Int16Array);
    assert.deepEqual([...m1.densityArr], [0, 42, 255]);
    assert.deepEqual([...m1.maskArr], [0, 1, 1]);
    assert.deepEqual([...m1.zoneArr], [-1, 0, 17]);

    const m3 = await loadMap("lotus");
    assert.equal(m3, m1);
    assert.equal(mapCalls, 2);
  });
});
