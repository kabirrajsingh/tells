import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { findDuplicateCallouts, formatDuplicateCalloutError } from "../lib/callouts.ts";

const CALLOUTS_DIR = new URL("../../pipeline/tells/callouts/", import.meta.url);

const EXPECTED_MAPS = [
  "abyss",
  "ascent",
  "bind",
  "breeze",
  "corrode",
  "fracture",
  "haven",
  "icebox",
  "lotus",
  "pearl",
  "split",
  "sunset",
];

const THREE_SITE_MAPS = new Set(["haven", "lotus"]);

const EXPECTED_ZONE_KEYS = Array.from({ length: 18 }, (_, i) => String(i)).sort();

const FORBIDDEN_PLACEHOLDERS = [
  "west site",
  "east site",
  "north site",
  "south site",
  "approach (",
  "sector ",
  "zone ",
];

const FORBIDDEN_GRID_KEYS = new Set([
  "game_id",
  "gameId",
  "series_id",
  "seriesId",
  "player_id",
  "playerId",
  "team_id",
  "teamId",
  "match_id",
  "matchId",
  "timestamp",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function findForbiddenKeys(value, path = "$", hits = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => findForbiddenKeys(item, `${path}[${index}]`, hits));
  } else if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      const childPath = `${path}.${key}`;
      if (FORBIDDEN_GRID_KEYS.has(key)) {
        hits.push(childPath);
      }
      findForbiddenKeys(child, childPath, hits);
    }
  }
  return hits;
}

function loadCallouts() {
  const entries = fs.readdirSync(CALLOUTS_DIR).sort();
  return entries.map((filename) => {
    const raw = fs.readFileSync(new URL(filename, CALLOUTS_DIR), "utf8");
    const doc = JSON.parse(raw);
    const stem = filename.endsWith(".json") ? filename.slice(0, -".json".length) : filename;
    return { filename, stem, doc };
  });
}

describe("callout JSON integrity", () => {
  it("contains the exact expected set of 12 map JSON files", () => {
    const entries = fs.readdirSync(CALLOUTS_DIR).sort();
    const expectedFiles = EXPECTED_MAPS.map((map) => `${map}.json`).sort();
    assert.deepEqual(entries, expectedFiles);
  });

  it("parses cleanly with matching map stem and valid site definitions", () => {
    const callouts = loadCallouts();
    for (const { filename, stem, doc } of callouts) {
      assert.equal(isPlainObject(doc), true, `${filename}: root must be a JSON object`);
      assert.equal(doc.map, stem, `${filename}: doc.map must equal "${stem}"`);

      assert.equal(isPlainObject(doc.sites), true, `${filename}: sites must be an object`);
      for (const key of Object.keys(doc.sites)) {
        assert.equal(
          key.trim().length > 0 && key === key.trim(),
          true,
          `${filename}: site key "${key}" must be a non-empty trimmed string`,
        );
      }
      const expectedSites = THREE_SITE_MAPS.has(stem) ? ["A", "B", "C"] : ["A", "B"];
      const actualSites = Object.values(doc.sites).sort();
      assert.deepEqual(actualSites, expectedSites, `${filename}: unexpected sites`);
    }
  });

  it("defines zones 0 through 17 as non-empty trimmed callouts with no placeholders", () => {
    const callouts = loadCallouts();
    for (const { filename, doc } of callouts) {
      assert.equal(isPlainObject(doc.zones), true, `${filename}: zones must be an object`);
      assert.deepEqual(
        Object.keys(doc.zones).sort(),
        EXPECTED_ZONE_KEYS,
        `${filename}: zones must have exact keys "0" through "17"`,
      );

      for (const [zoneId, label] of Object.entries(doc.zones)) {
        assert.equal(
          typeof label === "string",
          true,
          `${filename}: zone "${zoneId}" label must be a string`,
        );
        assert.equal(
          label.trim().length > 0 && label === label.trim(),
          true,
          `${filename}: zone "${zoneId}" label must be a non-empty trimmed string`,
        );
        const lower = label.toLowerCase();
        for (const placeholder of FORBIDDEN_PLACEHOLDERS) {
          assert.equal(
            lower.includes(placeholder),
            false,
            `${filename}: zone "${zoneId}" label "${label}" contains placeholder "${placeholder}"`,
          );
        }
      }
    }
  });

  it("contains zero forbidden GRID keys anywhere in any callout JSON", () => {
    const callouts = loadCallouts();
    for (const { filename, doc } of callouts) {
      const hits = findForbiddenKeys(doc);
      assert.deepEqual(hits, [], `${filename}: forbidden GRID keys found at ${hits.join(", ")}`);
    }
  });

  it("defines 18 case-insensitively unique zone names per map", () => {
    const callouts = loadCallouts();
    assert.equal(callouts.length, EXPECTED_MAPS.length, `expected ${EXPECTED_MAPS.length} map callout files`);
    for (const { filename, doc } of callouts) {
      const seen = new Map();
      const duplicates = [];
      for (const [zoneId, label] of Object.entries(doc.zones)) {
        const key = label.toLowerCase();
        if (seen.has(key)) {
          duplicates.push(`${label} (zones ${seen.get(key)} & ${zoneId})`);
        } else {
          seen.set(key, zoneId);
        }
      }
      assert.equal(
        new Set(Object.values(doc.zones).map((z) => z.toLowerCase())).size,
        18,
        `${filename}: duplicate zone names found: ${duplicates.join(", ")}`,
      );
    }
  });
});

describe("findDuplicateCallouts", () => {
  it("returns empty collisions and null message for unique labels and all 12 callout JSONs", () => {
    const empty = findDuplicateCallouts({ 0: "A", 1: "B" }, { 0: "Mid", 1: "A Main", 2: "B Main" });
    assert.deepEqual(empty.sites, []);
    assert.deepEqual(empty.zones, []);
    assert.equal(empty.siteKeys.size, 0);
    assert.equal(empty.zoneKeys.size, 0);
    assert.equal(formatDuplicateCalloutError(empty), null);

    const callouts = loadCallouts();
    assert.equal(callouts.length, 12);
    for (const { filename, doc } of callouts) {
      const dups = findDuplicateCallouts(doc.sites, doc.zones);
      assert.deepEqual(dups.sites, [], `${filename}: unexpected duplicate sites`);
      assert.deepEqual(dups.zones, [], `${filename}: unexpected duplicate zones`);
      assert.equal(dups.siteKeys.size, 0, `${filename}: unexpected siteKeys`);
      assert.equal(dups.zoneKeys.size, 0, `${filename}: unexpected zoneKeys`);
      assert.equal(formatDuplicateCalloutError(dups), null, `${filename}: expected null error message`);
    }
  });

  it("detects case-insensitive, whitespace-trimmed duplicate site and zone labels", () => {
    const dups = findDuplicateCallouts(
      { 0: "A", 1: "  a ", 2: "B" },
      { 10: " mid ", 3: "Mid", 7: "MID", 4: "Long", west: "Flank", east: " flank" },
    );

    assert.deepEqual(dups.sites, [{ label: "A", keys: ["0", "1"] }]);
    assert.deepEqual(dups.zones, [
      { label: "Mid", keys: ["3", "7", "10"] },
      { label: "Flank", keys: ["east", "west"] },
    ]);
    assert.deepEqual([...dups.siteKeys].sort(), ["0", "1"]);
    assert.deepEqual([...dups.zoneKeys].sort(), ["10", "3", "7", "east", "west"]);
    assert.equal(
      formatDuplicateCalloutError(dups),
      'duplicate site label "A" (#0, #1); duplicate zone label "Mid" (#3, #7, #10); duplicate zone label "Flank" (#east, #west)',
    );
  });

  it("ignores blank and whitespace-only labels while still flagging real duplicates", () => {
    const dups = findDuplicateCallouts(
      { 0: "", 1: "   ", 2: "A" },
      { 0: "\t", 1: "  ", 2: "Spawn", 5: "spawn" },
    );

    assert.deepEqual(dups.sites, []);
    assert.equal(dups.siteKeys.size, 0);
    assert.deepEqual(dups.zones, [{ label: "Spawn", keys: ["2", "5"] }]);
    assert.deepEqual([...dups.zoneKeys].sort(), ["2", "5"]);
    assert.equal(
      formatDuplicateCalloutError(dups),
      'duplicate zone label "Spawn" (#2, #5)',
    );
  });
});
