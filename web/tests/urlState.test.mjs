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
      vetoAuto: false,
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

  it("parses and serializes veto=auto only on prep tab with clean round-trips", () => {
    const parsedAuto = parseUrlState("?tab=prep&team=3429&cmp=79&veto=auto");
    assert.equal(parsedAuto.vetoAuto, true);
    assert.equal(parsedAuto.tab, "prep");
    assert.equal(parsedAuto.cmp, "79");

    assert.equal(parseUrlState("?tab=prep&veto=manual").vetoAuto, false);
    assert.equal(parseUrlState("?tab=prep&veto=").vetoAuto, false);
    assert.equal(parseUrlState("?tab=prep").vetoAuto, false);

    const nonPrepQs = buildUrlSearch({
      teamId: "3429",
      mapName: "ascent",
      tab: "utility",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      vetoAuto: true,
    });
    assert.equal(new URLSearchParams(nonPrepQs).has("veto"), false);

    const prepFalseQs = buildUrlSearch({
      teamId: "3429",
      mapName: null,
      tab: "prep",
      side: "defender",
      utilCat: "placeable",
      showRays: false,
      demo: false,
      compareId: "79",
      defaultCompareId: null,
      vetoAuto: false,
    });
    assert.equal(new URLSearchParams(prepFalseQs).has("veto"), false);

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
      vetoAuto: true,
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
    assert.equal(rtAuto.vetoAuto, true);
  });
});
