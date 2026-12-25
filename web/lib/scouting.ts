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

export function tellLiftPp(k: number, n: number, base: number): number {
  return n > 0 ? Math.round((k / n - base) * 100) : 0;
}

export function filterTellsBySite(tells: Tell[] | undefined, siteIdx: number | null): Tell[] {
  if (!tells) return [];
  if (siteIdx == null) return tells;
  return tells.filter((tl) => tl.site === siteIdx);
}
