import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildUrlSearch, parseUrlState } from "../lib/urlState.ts";

describe("urlState helpers", () => {
  it("parses valid prep deep-link with explicit cmp team ID and demo mode", () => {
    const parsed = parseUrlState("?demo=1&tab=prep&team=3429&cmp=79");
    assert.deepEqual(parsed, {
      team: "3429",
      map: null,
      tab: "prep",
      side: null,
      utilCat: "placeable",
      showRays: false,
      demo: true,
      replay: false,
      rt: undefined,
      cmp: "79",
      veto: null,
      zone: null,
    });
  });

  it("distinguishes cmp=off (null) from absent or empty cmp (undefined)", () => {
    assert.equal(parseUrlState("?team=100&cmp=off").cmp, null);
    assert.equal(parseUrlState("?team=100").cmp, undefined);
    assert.equal(parseUrlState("?team=100&cmp=").cmp, undefined);
    assert.equal(parseUrlState("?team=100&cmp=%20%20").cmp, undefined);
  });

  it("normalizes side for tells and operator tabs", () => {
    const tellsDef = parseUrlState("?tab=tells&side=defender");
    assert.equal(tellsDef.tab, "tells");
    assert.equal(tellsDef.side, "attacker");

    const tellsNoSide = parseUrlState("?tab=tells");
    assert.equal(tellsNoSide.side, "attacker");

    const opBoth = parseUrlState("?tab=operator&side=both");
    assert.equal(opBoth.tab, "operator");
    assert.equal(opBoth.side, "defender");

    const opAtk = parseUrlState("?tab=operator&side=attacker");
    assert.equal(opAtk.side, "attacker");
  });

  it("parses utility options, replay flags, and rejects invalid tab, side, and rt values", () => {
    const util = parseUrlState("?map=ascent&tab=utility&side=both&cat=thrown&rays=1&replay=1&rt=24");
    assert.equal(util.map, "ascent");
    assert.equal(util.tab, "utility");
    assert.equal(util.side, "both");
    assert.equal(util.utilCat, "thrown");
    assert.equal(util.showRays, true);
    assert.equal(util.replay, true);
    assert.equal(util.rt, 24);

    assert.equal(parseUrlState("?tab=bogus&side=invalid&rt=abc").tab, null);
    assert.equal(parseUrlState("?tab=bogus&side=invalid&rt=abc").side, null);
    assert.equal(parseUrlState("?rt=abc").rt, undefined);
    assert.equal(parseUrlState("?rt=Infinity").rt, undefined);
    assert.equal(parseUrlState("?rt=").rt, undefined);
    assert.equal(parseUrlState("?rt=%20%20").rt, undefined);
    assert.equal(parseUrlState("?cat=other").utilCat, "placeable");
    assert.equal(parseUrlState("?team=&map=").team, null);
    assert.equal(parseUrlState("?team=&map=").map, null);
  });

  it("omits default utility flags and non-prep cmp in buildUrlSearch", () => {
    const utilDefaults = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: "3429",
    });
    const params = new URLSearchParams(utilDefaults);
    assert.equal(params.get("team"), "3429");
    assert.equal(params.get("map"), "ascent");
    assert.equal(params.get("tab"), "utility");
    assert.equal(params.get("side"), "defender");
    assert.equal(params.has("cat"), false);
    assert.equal(params.has("rays"), false);
    assert.equal(params.has("cmp"), false);
    assert.equal(params.has("demo"), false);

    const utilCustom = buildUrlSearch({
      teamId: "3429",
      mapName: "haven",
      tab: "utility",
      side: "attacker",
      utilCat: "thrown",
      showRays: true,
      demo: true,
      compareId: null,
      defaultCompareId: "79",
    });
    const customParams = new URLSearchParams(utilCustom);
    assert.equal(customParams.get("cat"), "thrown");
    assert.equal(customParams.get("rays"), "1");
    assert.equal(customParams.has("cmp"), false);
    assert.equal(customParams.get("demo"), "1");

    const tellsNormalized = buildUrlSearch({
      teamId: "3429",
      mapName: "bind",
      tab: "tells",
      side: "defender",
      utilCat: "thrown",
      showRays: true,
      demo: false,
    });
    const tellsParams = new URLSearchParams(tellsNormalized);
    assert.equal(tellsParams.get("side"), "attacker");
    assert.equal(tellsParams.has("cat"), false);
    assert.equal(tellsParams.has("rays"), false);

    const opNormalized = buildUrlSearch({
      teamId: "3429",
      mapName: "bind",
      tab: "operator",
      side: "both",
      utilCat: "placeable",
      showRays: false,
      demo: false,
    });
    assert.equal(new URLSearchParams(opNormalized).get("side"), "defender");
  });

  it("serializes explicit cmp=<id>, cmp=off, and omits redundant cmp on prep tab with clean round-trips", () => {
    const explicitQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      compareId: "79",
      defaultCompareId: null,
    });
    const explicitParams = new URLSearchParams(explicitQs);
    assert.equal(explicitParams.get("cmp"), "79");
    assert.equal(explicitParams.get("demo"), "1");
    assert.equal(explicitParams.has("map"), false);
    const rtExplicit = parseUrlState(`?${explicitQs}`);
    assert.equal(rtExplicit.team, "3429");
    assert.equal(rtExplicit.tab, "prep");
    assert.equal(rtExplicit.cmp, "79");
    assert.equal(rtExplicit.demo, true);

    const offQs = buildUrlSearch({
      teamId: "79",
      mapName: "ascent",
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      compareId: null,
      defaultCompareId: "3429",
    });
    const offParams = new URLSearchParams(offQs);
    assert.equal(offParams.get("cmp"), "off");
    const rtOff = parseUrlState(`?${offQs}`);
    assert.equal(rtOff.team, "79");
    assert.equal(rtOff.map, "ascent");
    assert.equal(rtOff.cmp, null);
    assert.equal(rtOff.demo, true);

    const defaultNullQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: null,
      defaultCompareId: null,
    });
    assert.equal(new URLSearchParams(defaultNullQs).has("cmp"), false);

    const selfCmpQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "3429",
      defaultCompareId: null,
    });
    assert.equal(new URLSearchParams(selfCmpQs).has("cmp"), false);
  });

  it("parses and serializes veto=auto and manual veto map lists only on prep tab with clean round-trips", () => {
    const parsedAuto = parseUrlState("?tab=prep&team=3429&cmp=79&veto=auto");
    assert.equal(parsedAuto.veto, "auto");
    assert.equal(parsedAuto.tab, "prep");
    assert.equal(parsedAuto.cmp, "79");
    assert.equal(parseUrlState("?tab=prep&veto=AUTO").veto, "auto");

    assert.deepEqual(parseUrlState("?tab=prep&veto=sunset,lotus,abyss").veto, [
      "sunset",
      "lotus",
      "abyss",
    ]);
    assert.deepEqual(
      parseUrlState(
        "?tab=prep&veto=%20Sunset%20,bad-map,LOTUS,sunset,!!,abyss,ascent,split,pearl,haven,extra",
      ).veto,
      ["sunset", "lotus", "abyss", "ascent", "split", "pearl", "haven"],
    );
    assert.equal(parseUrlState("?tab=prep&veto=bad-map,!!,%20").veto, null);
    assert.equal(parseUrlState("?tab=prep&veto=").veto, null);
    assert.equal(parseUrlState("?tab=prep&veto=%20%20").veto, null);
    assert.equal(parseUrlState("?tab=prep").veto, null);

    const noCmpCases = [null, undefined, "3429"];
    for (const compareId of noCmpCases) {
      for (const veto of ["auto", ["sunset", "lotus"]]) {
        const qs = buildUrlSearch({
          teamId: "3429",
          mapName: null,
          tab: "prep",
          side: "defender",
          utilCat: "placeable",
          showRays: false,
          demo: false,
          compareId,
          defaultCompareId: "79",
          veto,
        });
        assert.equal(new URLSearchParams(qs).has("veto"), false);
      }
    }

    const nonPrepAutoQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      veto: "auto",
    });
    assert.equal(new URLSearchParams(nonPrepAutoQs).has("veto"), false);

    const nonPrepListQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "operator",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      veto: ["sunset", "lotus", "abyss"],
    });
    assert.equal(new URLSearchParams(nonPrepListQs).has("veto"), false);

    const prepNullQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      veto: null,
    });
    assert.equal(new URLSearchParams(prepNullQs).has("veto"), false);

    const prepEmptyQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      veto: [],
    });
    assert.equal(new URLSearchParams(prepEmptyQs).has("veto"), false);

    const prepAutoQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      compareId: "79",
      defaultCompareId: null,
      veto: "auto",
    });
    const prepAutoParams = new URLSearchParams(prepAutoQs);
    assert.equal(prepAutoParams.get("veto"), "auto");
    assert.equal(prepAutoParams.get("cmp"), "79");
    assert.equal(prepAutoParams.get("demo"), "1");

    const rtAuto = parseUrlState(`?${prepAutoQs}`);
    assert.equal(rtAuto.tab, "prep");
    assert.equal(rtAuto.team, "3429");
    assert.equal(rtAuto.cmp, "79");
    assert.equal(rtAuto.demo, true);
    assert.equal(rtAuto.veto, "auto");

    const prepListQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      compareId: "79",
      defaultCompareId: null,
      veto: ["sunset", "lotus", "abyss"],
    });
    const prepListParams = new URLSearchParams(prepListQs);
    assert.equal(prepListParams.get("veto"), "sunset,lotus,abyss");
    assert.equal(prepListParams.get("demo"), "1");

    const rtList = parseUrlState(`?${prepListQs}`);
    assert.equal(rtList.tab, "prep");
    assert.equal(rtList.team, "3429");
    assert.equal(rtList.cmp, "79");
    assert.equal(rtList.demo, true);
    assert.deepEqual(rtList.veto, ["sunset", "lotus", "abyss"]);
  });

  it("parses and serializes zone only on utility tab with bounds checking and clean round-trips", () => {
    const parsedZone = parseUrlState("?tab=utility&map=ascent&zone=8&demo=1");
    assert.equal(parsedZone.zone, 8);
    assert.equal(parsedZone.demo, true);
    assert.equal(parseUrlState("?tab=utility&zone=0").zone, 0);
    assert.equal(parseUrlState("?tab=utility&zone=99").zone, 99);
    assert.equal(parseUrlState("?tab=utility&zone=%208%20").zone, 8);

    assert.equal(parseUrlState("?tab=utility&zone=-1").zone, null);
    assert.equal(parseUrlState("?tab=utility&zone=abc").zone, null);
    assert.equal(parseUrlState("?tab=utility&zone=1.5").zone, null);
    assert.equal(parseUrlState("?tab=utility&zone=100").zone, null);
    assert.equal(parseUrlState("?tab=utility&zone=").zone, null);
    assert.equal(parseUrlState("?tab=utility").zone, null);

    const nonUtilQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      zone: 8,
    });
    assert.equal(new URLSearchParams(nonUtilQs).has("zone"), false);

    const utilInvalidQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      zone: -1,
    });
    assert.equal(new URLSearchParams(utilInvalidQs).has("zone"), false);

    const utilFloatQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      zone: 1.5,
    });
    assert.equal(new URLSearchParams(utilFloatQs).has("zone"), false);

    const utilZoneQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      zone: 8,
    });
    const utilZoneParams = new URLSearchParams(utilZoneQs);
    assert.equal(utilZoneParams.get("zone"), "8");
    assert.equal(utilZoneParams.get("demo"), "1");

    const rtZone = parseUrlState(`?${utilZoneQs}`);
    assert.equal(rtZone.tab, "utility");
    assert.equal(rtZone.map, "ascent");
    assert.equal(rtZone.zone, 8);
    assert.equal(rtZone.demo, true);

    const utilZoneZeroQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: true,
      zone: 0,
    });
    assert.equal(new URLSearchParams(utilZoneZeroQs).get("zone"), "0");
    assert.equal(parseUrlState(`?${utilZoneZeroQs}`).zone, 0);
  });

  it("trims and lowercases map, tab, side, cat, and cmp=off in parseUrlState", () => {
    const parsed = parseUrlState("?map=%20Haven%20&tab=Prep&side=Attacker&cat=Thrown&cmp=OFF");
    assert.equal(parsed.map, "haven");
    assert.equal(parsed.tab, "prep");
    assert.equal(parsed.side, "attacker");
    assert.equal(parsed.utilCat, "thrown");
    assert.equal(parsed.cmp, null);
  });
});
