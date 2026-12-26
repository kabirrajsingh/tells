import type { OpSide, Placeable, PlacementRow, Tell } from "./types";

export interface AbilitySummary {
  idx: number;
  id: string;
  label: string;
  agent: string;
  kind: Placeable["kind"];
  casts: number;
  rounds: number;
  wins: number;
  winRate: number | null;
}

export function summarizeUtilityByAbility(
  placements: PlacementRow[],
  placeables: Placeable[],
): AbilitySummary[] {
  const byIdx = new Map<number, { casts: number; rounds: Map<number, number> }>();
  for (const p of placements) {
    let bucket = byIdx.get(p[0]);
    if (!bucket) {
      bucket = { casts: 0, rounds: new Map<number, number>() };
      byIdx.set(p[0], bucket);
    }
    bucket.casts += 1;
    bucket.rounds.set(p[11], p[12]);
  }
  const out: AbilitySummary[] = [];
  for (let idx = 0; idx < placeables.length; idx += 1) {
    const bucket = byIdx.get(idx);
    if (!bucket || bucket.casts === 0) continue;
    const pl = placeables[idx];
    const rounds = bucket.rounds.size;
    let wins = 0;
    for (const w of bucket.rounds.values()) {
      if (w === 1) wins += 1;
    }
    out.push({
      idx,
      id: pl.id,
      label: pl.label,
      agent: pl.agent,
      kind: pl.kind,
      casts: bucket.casts,
      rounds,
      wins,
      winRate: rounds > 0 ? wins / rounds : null,
    });
  }
  return out;
}

export interface TimingBucket {
  id: "buy" | "0-20" | "20-40" | "40+";
  label: string;
  casts: number;
  share: number;
}

export function summarizeUtilityTiming(placements: PlacementRow[]): TimingBucket[] {
  const counts = [0, 0, 0, 0];
  for (const p of placements) {
    const t = p[2];
    if (t < 0) counts[0] += 1;
    else if (t < 20) counts[1] += 1;
    else if (t < 40) counts[2] += 1;
    else counts[3] += 1;
  }
  const total = placements.length;
  const defs: { id: TimingBucket["id"]; label: string }[] = [
    { id: "buy", label: "Buy" },
    { id: "0-20", label: "0–20 s" },
    { id: "20-40", label: "20–40 s" },
    { id: "40+", label: "40 s+" },
  ];
  return defs.map((def, i) => ({
    id: def.id,
    label: def.label,
    casts: counts[i],
    share: total > 0 ? counts[i] / total : 0,
  }));
}

export interface OperatorSummary {
  totalRounds: number;
  opRounds: number;
  opRate: number | null;
  duelWinRate: number | null;
  shift: { kind: "anchor" | "rotate"; fromZone: number; toZone: number } | null;
}

export function summarizeOperatorSide(op: OpSide): OperatorSummary {
  const byBuyEntries = Object.values(op.byBuy);
  let totalRounds = 0;
  for (const entry of byBuyEntries) {
    totalRounds += entry.rounds;
  }
  const opRounds = byBuyEntries.length > 0
    ? byBuyEntries.reduce((sum, entry) => sum + entry.op, 0)
    : op.opRounds;
  const opRate = totalRounds > 0 ? opRounds / totalRounds : null;
  const duelWinRate = op.firstDuels.n > 0 ? op.firstDuels.won / op.firstDuels.n : null;
  const w0 = op.windows[0];
  const w1 = op.windows[1];
  let shift: OperatorSummary["shift"] = null;
  if (w0 && w0.rounds >= 3 && w0.zones[0] && w1 && w1.rounds >= 3 && w1.zones[0]) {
    const fromZone = w0.zones[0].zone;
    const toZone = w1.zones[0].zone;
    shift = {
      kind: fromZone === toZone ? "anchor" : "rotate",
      fromZone,
      toZone,
    };
  }
  return {
    totalRounds,
    opRounds,
    opRate,
    duelWinRate,
    shift,
  };
}

export interface ZoneImpact {
  zoneId: number;
  withRounds: number;
  withWins: number;
  withoutRounds: number;
  withoutWins: number;
  deltaPp: number;
}

export function summarizeZoneImpact(
  placements: PlacementRow[],
  zoneId: number,
  totalRounds: number,
  totalWins: number,
): ZoneImpact | null {
  const withMap = new Map<number, number>();
  for (const p of placements) {
    if (p[8] === zoneId) withMap.set(p[11], p[12]);
  }
  const withRounds = withMap.size;
  let withWins = 0;
  for (const won of withMap.values()) {
    if (won === 1) withWins += 1;
  }
  const withoutRounds = totalRounds - withRounds;
  const withoutWins = totalWins - withWins;
  if (
    withRounds < 3 ||
    withoutRounds < 3 ||
    withoutWins < 0 ||
    withoutWins > withoutRounds ||
    withWins > withRounds
  ) {
    return null;
  }
  const deltaPp = Math.round((withWins / withRounds - withoutWins / withoutRounds) * 100);
  return {
    zoneId,
    withRounds,
    withWins,
    withoutRounds,
    withoutWins,
    deltaPp,
  };
}

export function formatSignedPp(pp: number): string {
  if (!Number.isFinite(pp) || pp === 0) return "0 pp";
  return pp > 0 ? `+${pp} pp` : `−${Math.abs(pp)} pp`;
}

export function tellLiftPp(k: number, n: number, base: number): number {
  return n > 0 ? Math.round((k / n - base) * 100) : 0;
}

export function filterTellsBySite(tells: Tell[] | undefined, siteIdx: number | null): Tell[] {
  if (!tells) return [];
  if (siteIdx == null) return tells;
  return tells.filter((tl) => tl.site === siteIdx);
}

export interface KillTimingBucket {
  id: "0-20" | "20-40" | "40+";
  label: string;
  count: number;
  share: number;
}

export interface KillTimingSummary {
  total: number;
  medianSec: number | null;
  buckets: KillTimingBucket[];
}

export function summarizeOperatorKills(kills: [number, number, number][]): KillTimingSummary {
  const counts = [0, 0, 0];
  const times: number[] = [];
  for (const k of kills) {
    const t = k[2];
    if (!Number.isFinite(t)) continue;
    times.push(t);
    if (t < 20) counts[0] += 1;
    else if (t < 40) counts[1] += 1;
    else counts[2] += 1;
  }
  const total = times.length;
  let medianSec: number | null = null;
  if (total > 0) {
    times.sort((a, b) => a - b);
    const mid = Math.floor(total / 2);
    medianSec = total % 2 === 1
      ? Math.round(times[mid])
      : Math.round((times[mid - 1] + times[mid]) / 2);
  }
  const defs: { id: KillTimingBucket["id"]; label: string }[] = [
    { id: "0-20", label: "0–20 s" },
    { id: "20-40", label: "20–40 s" },
    { id: "40+", label: "40 s+" },
  ];
  return {
    total,
    medianSec,
    buckets: defs.map((def, i) => ({
      id: def.id,
      label: def.label,
      count: counts[i],
      share: total > 0 ? counts[i] / total : 0,
    })),
  };
}

export function buildTellCallouts(
  tells: Tell[],
  headerLabel: string,
  renderLine: (tl: Tell) => string,
): string {
  if (tells.length === 0) return "";
  const header = `${headerLabel} (${tells.length} ${tells.length === 1 ? "tell" : "tells"}, early cue ≤15 s):`;
  const lines = tells.map((tl) => {
    const liftPp = tellLiftPp(tl.k, tl.n, tl.base);
    return `- ${renderLine(tl)} [${formatSignedPp(liftPp)} vs usual]`;
  });
  const footer = "Generated by TELLS · Ranked by 90% Wilson lower bound.";
  return [header, ...lines, footer].join("\n");
}

export interface PredictBriefSide {
  value: number;
  rounds: number;
  percentile?: number;
  of?: number;
}

export interface PredictBriefHabit {
  sideLabel: string;
  label: string;
  k: number;
  n: number;
}

export interface PredictBriefInput {
  headerLabel: string;
  defPi?: PredictBriefSide | null;
  atkPi?: PredictBriefSide | null;
  habits: PredictBriefHabit[];
}

function formatPredictPiLine(label: string, p: PredictBriefSide): string {
  const pctNote = p.percentile != null && p.of != null
    ? p.percentile >= 0.5
      ? ` · more predictable than ${Math.floor(p.percentile * 100)}% of ${p.of} profiles`
      : ` · less predictable than ${Math.floor((1 - p.percentile) * 100)}% of ${p.of} profiles`
    : "";
  return `${label}: ${Math.round(p.value * 100)}/100 (n=${p.rounds} rds${pctNote})`;
}

export function buildPredictBrief(input: PredictBriefInput): string {
  if (!input.defPi && !input.atkPi && input.habits.length === 0) return "";
  const lines = [`${input.headerLabel} — Predictability brief:`];
  if (input.defPi) lines.push(formatPredictPiLine("Defence PI", input.defPi));
  if (input.atkPi) lines.push(formatPredictPiLine("Attack PI", input.atkPi));
  for (const h of input.habits.slice(0, 6)) {
    lines.push(`- [${h.sideLabel}] ${h.label} (${h.k}/${h.n}${h.n > 0 ? `, ${Math.round((100 * h.k) / h.n)}%` : ""})`);
  }
  lines.push("Generated by TELLS · Miller–Madow entropy PI (0–100).");
  return lines.join("\n");
}

export interface OperatorBriefInput {
  headerLabel: string;
  opRounds: number;
  totalRounds: number;
  duelWon: number;
  duelTotal: number;
  shiftLabel: string | null;
  buyLines: { label: string; op: number; rounds: number }[];
  holders: { name: string; rounds: number; totalHolds: number }[];
  totalHolds?: number;
  killTotal: number;
  killMedianSec: number | null;
  killBuckets: { label: string; count: number }[];
}

function pctStr(k: number, n: number): string {
  return n > 0 ? `${Math.round((100 * k) / n)}%` : "–";
}

export function buildOperatorBrief(input: OperatorBriefInput): string {
  if (
    input.totalRounds <= 0 &&
    input.opRounds <= 0 &&
    input.duelTotal <= 0 &&
    input.killTotal <= 0
  ) {
    return "";
  }
  const lines = [`${input.headerLabel} — Operator brief:`];
  if (input.totalRounds > 0) {
    lines.push(
      `Op presence: ${input.opRounds}/${input.totalRounds} rds (${pctStr(input.opRounds, input.totalRounds)})`,
    );
  }
  lines.push(
    `Opening duels (any weapon): ${
      input.duelTotal > 0
        ? `${input.duelWon}/${input.duelTotal} won (${pctStr(input.duelWon, input.duelTotal)})`
        : "no Op duels"
    }`,
  );
  if (input.shiftLabel) {
    lines.push(`0–20 → 20–40 s: ${input.shiftLabel}`);
  }
  if (input.buyLines.length > 0) {
    lines.push(
      `By buy: ${input.buyLines.map((b) => `${b.label} ${b.op}/${b.rounds} (${pctStr(b.op, b.rounds)})`).join(" · ")}`,
    );
  }
  if (input.holders.length > 0) {
    const holdersLabel =
      input.totalHolds != null && input.totalHolds !== input.opRounds
        ? `Holders (${input.totalHolds} holds across ${input.opRounds} Op rounds)`
        : "Holders";
    lines.push(
      `${holdersLabel}: ${input.holders
        .slice(0, 3)
        .map((h) => `${h.name} ${h.rounds}/${h.totalHolds} (${pctStr(h.rounds, h.totalHolds)})`)
        .join(" · ")}`,
    );
  }
  if (input.killTotal > 0) {
    const medianPart = input.killMedianSec != null ? ` · median ${input.killMedianSec} s` : "";
    const bucketPart = input.killBuckets.map((b) => `${b.label} ${b.count}/${input.killTotal}`).join(" · ");
    lines.push(`Op-weapon kills: ${input.killTotal}${medianPart} (${bucketPart})`);
  }
  lines.push("Generated by TELLS · Every stat shows exact k/n evidence.");
  return lines.join("\n");
}

export interface UtilityBriefInput {
  headerLabel: string;
  placements: number;
  sampleRounds: number;
  sampleWins: number;
  denomRounds: number;
  denomLabel: string;
  topZones: { name: string; rounds: number; wins: number }[];
  zoneImpact?: {
    zoneName: string;
    deltaPp: number;
    withWins: number;
    withRounds: number;
    withoutWins: number;
    withoutRounds: number;
  } | null;
  abilities: { label: string; agent: string; casts: number; rounds: number; wins: number }[];
  timing: { label: string; casts: number }[];
}

export function buildUtilityBrief(input: UtilityBriefInput): string {
  if (input.placements <= 0 && input.topZones.length === 0) return "";
  const lines = [`${input.headerLabel} — Utility brief:`];
  lines.push(
    `Sample: ${input.placements} ${input.placements === 1 ? "landing" : "landings"} in ${input.sampleRounds}${
      input.denomRounds > 0
        ? `/${input.denomRounds} ${input.denomLabel} (${pctStr(input.sampleRounds, input.denomRounds)})`
        : ` ${input.denomLabel}`
    }${
      input.sampleRounds > 0
        ? ` · ${pctStr(input.sampleWins, input.sampleRounds)} WR (${input.sampleWins}/${input.sampleRounds})`
        : ""
    }`,
  );
  if (input.zoneImpact) {
    const zi = input.zoneImpact;
    lines.push(
      `Focused zone impact (${zi.zoneName}): ${formatSignedPp(zi.deltaPp)} (${pctStr(zi.withWins, zi.withRounds)} ${zi.withWins}/${zi.withRounds} with vs ${pctStr(zi.withoutWins, zi.withoutRounds)} ${zi.withoutWins}/${zi.withoutRounds} without)`,
    );
  }
  for (const z of input.topZones.slice(0, 4)) {
    lines.push(
      `- ${z.name}: ${
        input.denomRounds > 0
          ? `${z.rounds}/${input.denomRounds} (${pctStr(z.rounds, input.denomRounds)})`
          : `${z.rounds} rds`
      }${z.rounds >= 3 ? ` · ${pctStr(z.wins, z.rounds)} WR (${z.wins}/${z.rounds})` : ""}`,
    );
  }
  if (input.abilities.length > 0) {
    lines.push(
      `Abilities: ${input.abilities
        .slice(0, 4)
        .map(
          (a) =>
            `${a.label} (${a.agent}) ${a.casts}${a.rounds >= 3 ? ` [${pctStr(a.wins, a.rounds)} WR ${a.wins}/${a.rounds}]` : ""}`,
        )
        .join(" · ")}`,
    );
  }
  if (input.placements > 0 && input.timing.length > 0) {
    lines.push(
      `Timing: ${input.timing.map((t) => `${t.label} ${t.casts}/${input.placements}`).join(" · ")}`,
    );
  }
  lines.push("Generated by TELLS · Every stat shows exact k/n evidence.");
  return lines.join("\n");
}
