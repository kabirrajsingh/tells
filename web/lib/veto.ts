import type { TeamDoc, TeamMap } from "./types";

export type VetoAction = "ban" | "pick" | "decider";
export type VetoActor = "compare" | "scout" | "decider";

export interface VetoStepDef {
  index: number;
  action: VetoAction;
  actor: VetoActor;
  label: string;
}

export interface VetoPoolEntry {
  map: string;
  pp: number;
  lowSample: boolean;
  combinedRounds: number;
  cmpRounds: number;
  teamRounds: number;
}

export interface SideRecommendation {
  side: "ATK" | "DEF";
  chooser: "compare" | "scout";
  rationale: string;
}

export interface ResolvedVetoStep extends VetoStepDef {
  map: string | null;
  entry: VetoPoolEntry | null;
  sideRec: SideRecommendation | null;
}

// Inline pure helpers so this module has zero runtime relative imports
// and runs directly under Node's native TypeScript stripping as well as Next/tsc bundler mode.
const mapTitle = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
const pct = (k: number, n: number) => (n ? `${Math.round((100 * k) / n)}%` : "–");

function mdInline(raw: string): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replaceAll("\\", "\\\\")
    .replace(/([*_`\[\]<>~])/g, "\\$1")
    .trim();
}

function fmtPp(pp: number): string {
  if (!Number.isFinite(pp) || pp === 0) return "0 pp";
  if (pp > 0) return `+${pp} pp`;
  return `−${Math.abs(pp)} pp`;
}

function compareByCombinedThenMap(a: VetoPoolEntry, b: VetoPoolEntry): number {
  const combinedDiff = b.combinedRounds - a.combinedRounds;
  if (combinedDiff !== 0) return combinedDiff;
  return a.map.localeCompare(b.map);
}

export function buildVetoPool(maps: [string, TeamMap][], compareTeam: TeamDoc): VetoPoolEntry[] {
  const entries: VetoPoolEntry[] = [];
  for (const [m, d] of maps) {
    const cmp = compareTeam.maps[m];
    if (!cmp) continue;
    if (d.evidence.all.wins == null || d.evidence.all.rounds <= 0) continue;
    if (cmp.evidence.all.wins == null || cmp.evidence.all.rounds <= 0) continue;
    const teamRounds = d.evidence.all.rounds;
    const cmpRounds = cmp.evidence.all.rounds;
    const teamWr = d.evidence.all.wins / teamRounds;
    const cmpWr = cmp.evidence.all.wins / cmpRounds;
    entries.push({
      map: m,
      pp: Math.round((cmpWr - teamWr) * 100),
      lowSample: teamRounds < 15 || cmpRounds < 15,
      combinedRounds: teamRounds + cmpRounds,
      cmpRounds,
      teamRounds,
    });
  }
  const capped =
    entries.length > 7 ? [...entries].sort(compareByCombinedThenMap).slice(0, 7) : entries;
  return capped.sort((a, b) => b.pp - a.pp || compareByCombinedThenMap(a, b));
}

export function vetoSequenceForPoolSize(n: number): VetoStepDef[] {
  if (n < 3) return [];
  const raw: [VetoAction, VetoActor, string][] =
    n >= 7
      ? [
          ["ban", "compare", "Ban 1"],
          ["ban", "scout", "Ban 1"],
          ["pick", "compare", "Pick 1"],
          ["pick", "scout", "Pick 1"],
          ["ban", "compare", "Ban 2"],
          ["ban", "scout", "Ban 2"],
          ["decider", "decider", "Decider"],
        ]
      : n === 6
        ? [
            ["ban", "compare", "Ban 1"],
            ["ban", "scout", "Ban 1"],
            ["pick", "compare", "Pick 1"],
            ["pick", "scout", "Pick 1"],
            ["ban", "compare", "Ban 2"],
            ["decider", "decider", "Decider"],
          ]
        : n === 5
          ? [
              ["ban", "compare", "Ban 1"],
              ["ban", "scout", "Ban 1"],
              ["pick", "compare", "Pick 1"],
              ["pick", "scout", "Pick 1"],
              ["decider", "decider", "Decider"],
            ]
          : n === 4
            ? [
                ["ban", "compare", "Ban 1"],
                ["pick", "compare", "Pick 1"],
                ["pick", "scout", "Pick 1"],
                ["decider", "decider", "Decider"],
              ]
            : [
                ["pick", "compare", "Pick 1"],
                ["pick", "scout", "Pick 1"],
                ["decider", "decider", "Decider"],
              ];
  return raw.map(([action, actor, label], index) => ({ index, action, actor, label }));
}

export function recommendStartSide(
  teamMap: TeamMap | undefined,
  compareMap: TeamMap | undefined,
  stepAction: VetoAction,
  stepActor: VetoActor,
): SideRecommendation | null {
  if (stepAction === "ban") return null;
  const chooser: "compare" | "scout" =
    stepAction === "pick" && stepActor === "compare" ? "scout" : "compare";
  const src = chooser === "compare" ? compareMap : teamMap;
  if (
    !src ||
    src.evidence.attacker.wins == null ||
    src.evidence.defender.wins == null ||
    src.evidence.attacker.rounds < 10 ||
    src.evidence.defender.rounds < 10
  ) {
    return null;
  }
  const atkW = src.evidence.attacker.wins;
  const atkR = src.evidence.attacker.rounds;
  const defW = src.evidence.defender.wins;
  const defR = src.evidence.defender.rounds;
  const atkWr = atkW / atkR;
  const defWr = defW / defR;
  const side: "ATK" | "DEF" = atkWr > defWr ? "ATK" : "DEF";
  const rationale =
    atkWr === defWr
      ? `Even ${pct(defW, defR)} (${defW}/${defR} DEF, ${atkW}/${atkR} ATK) · tie → DEF`
      : side === "ATK"
        ? `${pct(atkW, atkR)} ATK (${atkW}/${atkR}) vs ${pct(defW, defR)} DEF (${defW}/${defR})`
        : `${pct(defW, defR)} DEF (${defW}/${defR}) vs ${pct(atkW, atkR)} ATK (${atkW}/${atkR})`;
  return { side, chooser, rationale };
}

export function suggestBo3Veto(pool: VetoPoolEntry[]): string[] {
  const sequence = vetoSequenceForPoolSize(pool.length);
  let remaining = [...pool];
  const result: string[] = [];

  for (const step of sequence) {
    if (remaining.length === 0) break;
    const qualified = remaining.filter((e) => !e.lowSample);
    const candidates = qualified.length > 0 ? qualified : remaining;

    let chosen: VetoPoolEntry;
    if (
      (step.actor === "compare" && step.action === "ban") ||
      (step.actor === "scout" && step.action === "pick")
    ) {
      chosen = [...candidates].sort((a, b) => a.pp - b.pp || compareByCombinedThenMap(a, b))[0];
    } else if (
      (step.actor === "scout" && step.action === "ban") ||
      (step.actor === "compare" && step.action === "pick")
    ) {
      chosen = [...candidates].sort((a, b) => b.pp - a.pp || compareByCombinedThenMap(a, b))[0];
    } else {
      chosen = [...candidates].sort(compareByCombinedThenMap)[0];
    }

    result.push(chosen.map);
    remaining = remaining.filter((e) => e.map !== chosen.map);
  }

  return result;
}

export function resolveVetoSteps(
  pool: VetoPoolEntry[],
  picks: string[],
  teamMaps: Record<string, TeamMap>,
  compareMaps: Record<string, TeamMap>,
): ResolvedVetoStep[] {
  const sequence = vetoSequenceForPoolSize(pool.length);
  const poolByMap = new Map(pool.map((e) => [e.map, e]));
  const used = new Set<string>();
  const assigned: (string | null)[] = sequence.map((step) => {
    const candidate = picks[step.index];
    if (!candidate || !poolByMap.has(candidate) || used.has(candidate)) return null;
    used.add(candidate);
    return candidate;
  });

  if (sequence.length > 0 && used.size === sequence.length - 1) {
    const lastIdx = sequence.length - 1;
    if (sequence[lastIdx].action === "decider" && assigned[lastIdx] === null) {
      const unused = pool.filter((e) => !used.has(e.map));
      if (unused.length === 1) {
        assigned[lastIdx] = unused[0].map;
        used.add(unused[0].map);
      }
    }
  }

  return sequence.map((step, i) => {
    const map = assigned[i];
    const entry = map ? (poolByMap.get(map) ?? null) : null;
    const sideRec = map
      ? recommendStartSide(teamMaps[map], compareMaps[map], step.action, step.actor)
      : null;
    return { ...step, map, entry, sideRec };
  });
}

export function formatVetoMarkdown(
  steps: ResolvedVetoStep[],
  compareName: string,
  scoutName: string,
): string[] {
  if (!steps.some((s) => s.map != null)) return [];
  const cmpInline = mdInline(compareName);
  const scoutInline = mdInline(scoutName);
  const lines: string[] = [`## BO3 Veto Plan (${cmpInline} vs ${scoutInline})`, ""];

  const summaryParts: string[] = [];
  let pickNum = 0;

  for (const step of steps) {
    if (step.map == null) continue;
    const actorPrefix =
      step.actor === "compare" ? cmpInline : step.actor === "scout" ? scoutInline : "";
    const header =
      step.action === "decider" ? "Decider" : actorPrefix ? `${actorPrefix} ${step.label}` : step.label;
    const mapLabel = mdInline(mapTitle(step.map));
    const edge = step.entry ? ` (${fmtPp(step.entry.pp)})` : "";
    const sideNote =
      step.action !== "ban" && step.sideRec
        ? ` — ${step.sideRec.chooser === "compare" ? cmpInline : scoutInline} starts ${step.sideRec.side} (${mdInline(step.sideRec.rationale)})`
        : "";
    lines.push(`${step.index + 1}. **${header}:** ${mapLabel}${edge}${sideNote}`);

    if (step.action === "pick") {
      pickNum += 1;
      summaryParts.push(`Map ${pickNum} ${mapLabel}`);
    } else if (step.action === "decider") {
      summaryParts.push(`Decider ${mapLabel}`);
    }
  }

  if (summaryParts.length > 0) {
    lines.push("", `**Series maps:** ${summaryParts.join(" · ")}`);
  }

  return lines;
}
