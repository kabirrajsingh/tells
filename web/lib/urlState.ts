import type { Side } from "./types";

export type Tab = "utility" | "operator" | "tells" | "predict" | "prep";
export type SideSel = Side | "both";
export type UtilCat = "placeable" | "thrown";
/** `undefined` = use default comparison, `null` = explicitly Off, `string` = explicit team ID. */
export type CmpChoice = string | null | undefined;
export type VetoParam = "auto" | string[] | null;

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
  veto: VetoParam;
  zone: number | null;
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
  const mapRaw = (params.get("map") ?? "").trim().toLowerCase();
  const map = mapRaw || null;

  const tabRaw = (params.get("tab") ?? "").trim().toLowerCase();
  const tab: Tab | null = tabRaw && VALID_TABS.has(tabRaw as Tab) ? (tabRaw as Tab) : null;

  const sideRaw = (params.get("side") ?? "").trim().toLowerCase();
  let side: SideSel | null = null;
  if (tab === "tells") {
    side = "attacker";
  } else if (sideRaw && VALID_SIDES.has(sideRaw as SideSel)) {
    side = normalizeSide(tab, sideRaw as SideSel);
  }

  const catRaw = (params.get("cat") ?? "").trim().toLowerCase();
  const utilCat: UtilCat = catRaw === "thrown" ? "thrown" : "placeable";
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
    else if (raw.toLowerCase() === "off") cmp = null;
    else cmp = raw;
  }

  let veto: VetoParam = null;
  const vetoRaw = (params.get("veto") ?? "").trim();
  if (vetoRaw.toLowerCase() === "auto") {
    veto = "auto";
  } else if (vetoRaw !== "") {
    const seen = new Set<string>();
    const maps: string[] = [];
    for (const part of vetoRaw.split(",")) {
      const token = part.trim().toLowerCase();
      if (!/^[a-z0-9]+$/.test(token) || seen.has(token)) continue;
      seen.add(token);
      maps.push(token);
      if (maps.length >= 7) break;
    }
    veto = maps.length > 0 ? maps : null;
  }

  let zone: number | null = null;
  const zoneRaw = (params.get("zone") ?? "").trim();
  if (/^\d+$/.test(zoneRaw)) {
    const zoneNum = Number(zoneRaw);
    if (zoneNum >= 0 && zoneNum < 100) zone = zoneNum;
  }

  return { team, map, tab, side, utilCat, showRays, demo, replay, rt, cmp, veto, zone };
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
  veto?: VetoParam;
  zone?: number | null;
}): string {
  const params = new URLSearchParams();
  params.set("team", input.teamId);
  if (input.mapName) params.set("map", input.mapName);
  params.set("tab", input.tab);
  params.set("side", normalizeSide(input.tab, input.side));
  if (input.tab === "utility" && input.utilCat === "thrown") params.set("cat", "thrown");
  if (input.tab === "utility" && input.showRays) params.set("rays", "1");
  if (input.tab === "utility" && input.zone != null && Number.isInteger(input.zone) && input.zone >= 0) {
    params.set("zone", String(input.zone));
  }
  if (input.tab === "prep") {
    if (input.compareId && input.compareId !== input.teamId) {
      params.set("cmp", input.compareId);
    } else if (input.compareId === null && input.defaultCompareId != null) {
      params.set("cmp", "off");
    }
    if (input.compareId != null && input.compareId !== input.teamId) {
      if (input.veto === "auto") {
        params.set("veto", "auto");
      } else if (Array.isArray(input.veto) && input.veto.length > 0) {
        params.set("veto", input.veto.join(","));
      }
    }
  }
  if (input.demo) params.set("demo", "1");
  return params.toString();
}
