import type { Side } from "./types";

export type Tab = "utility" | "operator" | "tells" | "predict" | "prep";
export type SideSel = Side | "both";
export type UtilCat = "placeable" | "thrown";
/** `undefined` = use default comparison, `null` = explicitly Off, `string` = explicit team ID. */
export type CmpChoice = string | null | undefined;

export interface ParsedUrlState {
  team: string | null;
  map: string | null;
  tab: Tab | null;
  side: SideSel | null;
  utilCat: UtilCat;
  showRays: boolean;
  demo: boolean;
  replay: boolean;
  rt: number | undefined;
  cmp: CmpChoice;
  vetoAuto: boolean;
}

const VALID_TABS = new Set<Tab>(["utility", "operator", "tells", "predict", "prep"]);
const VALID_SIDES = new Set<SideSel>(["attacker", "defender", "both"]);

function normalizeSide(tab: Tab | null, side: SideSel): SideSel {
  if (tab === "tells") return "attacker";
  if (tab === "operator" && side === "both") return "defender";
  return side;
}

export function parseUrlState(search: string): ParsedUrlState {
  const params = new URLSearchParams(search);
  const team = params.get("team") || null;
  const map = params.get("map") || null;

  const tabRaw = params.get("tab");
  const tab: Tab | null = tabRaw && VALID_TABS.has(tabRaw as Tab) ? (tabRaw as Tab) : null;

  const sideRaw = params.get("side");
  let side: SideSel | null = null;
  if (tab === "tells") {
    side = "attacker";
  } else if (sideRaw && VALID_SIDES.has(sideRaw as SideSel)) {
    side = normalizeSide(tab, sideRaw as SideSel);
  }

  const utilCat: UtilCat = params.get("cat") === "thrown" ? "thrown" : "placeable";
  const showRays = params.get("rays") === "1";
  const demo = params.get("demo") === "1";
  const replay = params.get("replay") === "1";

  const rtRaw = params.get("rt");
  let rt: number | undefined = undefined;
  if (rtRaw != null && rtRaw.trim() !== "") {
    const rtNum = Number(rtRaw);
    if (Number.isFinite(rtNum)) rt = rtNum;
  }

  let cmp: CmpChoice = undefined;
  if (params.has("cmp")) {
    const raw = (params.get("cmp") ?? "").trim();
    if (raw === "") cmp = undefined;
    else if (raw === "off") cmp = null;
    else cmp = raw;
  }

  return { team, map, tab, side, utilCat, showRays, demo, replay, rt, cmp, vetoAuto: params.get("veto") === "auto" };
}

export function buildUrlSearch(input: {
  teamId: string;
  mapName: string | null;
  tab: Tab;
  side: SideSel;
  utilCat: UtilCat;
  showRays: boolean;
  demo: boolean;
  compareId?: string | null;
  defaultCompareId?: string | null;
  vetoAuto?: boolean;
}): string {
  const params = new URLSearchParams();
  params.set("team", input.teamId);
  if (input.mapName) params.set("map", input.mapName);
  params.set("tab", input.tab);
  params.set("side", normalizeSide(input.tab, input.side));
  if (input.tab === "utility" && input.utilCat === "thrown") params.set("cat", "thrown");
  if (input.tab === "utility" && input.showRays) params.set("rays", "1");
  if (input.tab === "prep") {
    if (input.compareId && input.compareId !== input.teamId) {
      params.set("cmp", input.compareId);
    } else if (input.compareId === null && input.defaultCompareId != null) {
      params.set("cmp", "off");
    }
    if (input.vetoAuto) params.set("veto", "auto");
  }
  if (input.demo) params.set("demo", "1");
  return params.toString();
}
