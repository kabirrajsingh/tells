import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMapExportFilename,
  buildReplayFrameFilename,
  composeExportBanner,
  exportSlug,
} from "../lib/exportMap.ts";
import { teamAliases, teamName } from "../lib/format.ts";

describe("exportSlug", () => {
  it("normalizes normal words and mixed case", () => {
    assert.equal(exportSlug("Haven"), "haven");
    assert.equal(exportSlug("Cloud9 GC"), "cloud9-gc");
    assert.equal(exportSlug("Opponent A"), "opponent-a");
  });

  it("collapses spaces, punctuation, slashes, and unicode runs", () => {
    assert.equal(exportSlug("Team / A & B (Pro)"), "team-a-b-pro");
    assert.equal(exportSlug("Ascent___Def::v2!"), "ascent-def-v2");
    assert.equal(exportSlug("Café — Équipe ★ 1"), "cafe-equipe-1");
    assert.equal(exportSlug("Équipe Alpha"), "equipe-alpha");
  });

  it("trims leading and trailing dashes", () => {
    assert.equal(exportSlug("---haven---"), "haven");
    assert.equal(exportSlug(" / Utility (5v5)! "), "utility-5v5");
  });

  it("falls back to tells for empty, whitespace, or punctuation-only input", () => {
    assert.equal(exportSlug(""), "tells");
    assert.equal(exportSlug("   \t\n  "), "tells");
    assert.equal(exportSlug("--- / !!! ★ ---"), "tells");
  });
});

describe("buildMapExportFilename", () => {
  it("builds the exact filename for redacted opponent scouting exports", () => {
    assert.equal(
      buildMapExportFilename("Opponent A", "haven", "utility", "defence"),
      "tells-opponent-a-haven-utility-defence.png",
    );
  });

  it("sanitizes punctuation and mixed casing across all segments", () => {
    assert.equal(
      buildMapExportFilename("Cloud9 GC", "Ascent", "tells", "attack"),
      "tells-cloud9-gc-ascent-tells-attack.png",
    );
    assert.equal(
      buildMapExportFilename(" Team / X! ", "Icebox (v2)", "Heat/Map", "DEF & Post"),
      "tells-team-x-icebox-v2-heat-map-def-post.png",
    );
  });

  it("never leaks raw team names when demo redaction produces Opponent B", () => {
    const indexFixture = {
      generated: "2026-12-26",
      edition: "public",
      replaysIncluded: false,
      teams: [
        { id: "c9", name: "Cloud9", isC9: true, games: 10, rounds: 200, maps: ["haven"], players: 5 },
        { id: "opp1", name: "Alpha Esports", isC9: false, games: 8, rounds: 160, maps: ["haven"], players: 5 },
        { id: "opp2", name: "Bravo Gaming", isC9: false, games: 6, rounds: 120, maps: ["haven"], players: 5 },
      ],
    };
    const aliases = teamAliases(indexFixture);
    const label = teamName(indexFixture.teams[2], { demo: true, aliases });
    assert.equal(label, "Opponent B");

    const filename = buildMapExportFilename(label, "Haven", "utility", "defence");
    assert.equal(filename, "tells-opponent-b-haven-utility-defence.png");
    assert.equal(filename.includes("bravo"), false);
    assert.equal(filename.includes("gaming"), false);
  });
});

describe("composeExportBanner", () => {
  it("collapses internal whitespace, trims, and preserves short strings with barHeight 44", () => {
    const banner = composeExportBanner(
      "  Opponent A\t\ton   Haven  ",
      "  Utility   density\nDefence  •  n=24 rounds  ",
    );
    assert.deepEqual(banner, {
      title: "Opponent A on Haven",
      subtitle: "Utility density Defence • n=24 rounds",
      barHeight: 44,
    });
  });

  it("leaves strings at exact max lengths untouched", () => {
    const exactTitle = "A".repeat(72);
    const exactSubtitle = "B".repeat(96);
    const banner = composeExportBanner(exactTitle, exactSubtitle);
    assert.equal(banner.title, exactTitle);
    assert.equal(banner.title.length, 72);
    assert.equal(banner.subtitle, exactSubtitle);
    assert.equal(banner.subtitle.length, 96);
    assert.equal(banner.barHeight, 44);
  });

  it("clamps strings longer than 72 and 96 chars with trailing ellipsis and trims trailing space", () => {
    const longTitle = `${"T".repeat(70)}   extra title text`;
    const longSubtitle = `${"S".repeat(94)}   extra subtitle text`;
    const banner = composeExportBanner(longTitle, longSubtitle);

    assert.equal(banner.title.endsWith("…"), true);
    assert.equal(banner.title.length <= 72, true);
    assert.equal(banner.title, `${"T".repeat(70)}…`);

    assert.equal(banner.subtitle.endsWith("…"), true);
    assert.equal(banner.subtitle.length <= 96, true);
    assert.equal(banner.subtitle, `${"S".repeat(94)}…`);

    assert.equal(banner.barHeight, 44);

    const noSpaceTitle = "X".repeat(90);
    const noSpaceSubtitle = "Y".repeat(120);
    const tight = composeExportBanner(noSpaceTitle, noSpaceSubtitle);
    assert.equal(tight.title, `${"X".repeat(71)}…`);
    assert.equal(tight.title.length, 72);
    assert.equal(tight.subtitle, `${"Y".repeat(95)}…`);
    assert.equal(tight.subtitle.length, 96);
  });

  it("supports custom maxTitleLen while preserving default 72 truncation", () => {
    const title85 = "Z".repeat(85);
    const defaultBanner = composeExportBanner(title85, "Sub");
    assert.equal(defaultBanner.title, `${"Z".repeat(71)}…`);
    assert.equal(defaultBanner.title.length, 72);

    const customBanner = composeExportBanner(title85, "Sub", 100);
    assert.equal(customBanner.title, title85);
    assert.equal(customBanner.title.length, 85);
    assert.equal(customBanner.barHeight, 44);
  });
});

describe("buildReplayFrameFilename", () => {
  it("formats a normal positive timestamp", () => {
    assert.equal(
      buildReplayFrameFilename("Haven", 1, 12.4),
      "tells-replay-haven-example-1-12s.png",
    );
  });

  it("maps negative and non-finite timestamps to buy", () => {
    assert.equal(
      buildReplayFrameFilename("Lotus", 2, -1.5),
      "tells-replay-lotus-example-2-buy.png",
    );
    assert.equal(
      buildReplayFrameFilename("Lotus", 2, Number.NaN),
      "tells-replay-lotus-example-2-buy.png",
    );
    assert.equal(
      buildReplayFrameFilename("Lotus", 2, Number.POSITIVE_INFINITY),
      "tells-replay-lotus-example-2-buy.png",
    );
  });

  it("sanitizes mixed case and punctuation and floors invalid exampleNum to 1", () => {
    assert.equal(
      buildReplayFrameFilename("Ascent / B!", 0, 35.6),
      "tells-replay-ascent-b-example-1-36s.png",
    );
    assert.equal(
      buildReplayFrameFilename("Ascent / B!", Number.NaN, 35.6),
      "tells-replay-ascent-b-example-1-36s.png",
    );
  });
});
