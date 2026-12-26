import type { NameCtx } from "./format";
import type { Card, Side, TeamDoc, TeamMap } from "./types";

export type SortKey = "rounds" | "atkWr" | "defWr" | "atkPi" | "defPi" | "edge";
export type VetoTag = "PICK" | "BAN" | null;

export const BADGE_LABEL: Record<Card["type"], string> = {
  placeable: "Placeable",
  antistrat: "Anti-strat",
  op_setup: "Operator",
  op_ownership: "Op buy",
  op_duel: "Op duel",
  tell: "Tell",
  predictability: "PI",
  self_scout: "Self-scout",
};

export interface WinRate {
  wins: number;
  rounds: number;
  rate: number;
}

export interface EdgeResult {
  pp: number;
  lowSample: boolean;
  cmpWr: WinRate;
  teamWr: WinRate;
}

export interface H2HEdge {
  map: string;
  pp: number;
  cmpWr: WinRate;
  teamWr: WinRate;
}

export interface H2HSummary {
  sharedCount: number;
  qualifiedCount: number;
  bestEdge: H2HEdge | null;
  worstEdge: H2HEdge | null;
  picks: H2HEdge[];
  bans: H2HEdge[];
}

export interface H2HBarEntry {
  map: string;
  pp: number;
  lowSample: boolean;
  tag: VetoTag;
  cmpWr: WinRate;
  teamWr: WinRate;
  cmpRounds: number;
  teamRounds: number;
}

// Inline pure equivalents of format.ts so this module has zero runtime relative imports
// and runs directly under Node's native TypeScript stripping as well as Next/tsc bundler mode.
const mapTitle = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
const agentTitleInline = (a: string | null | undefined) =>
  !a ? "?" : a.toLowerCase() === "kay/o" ? "KAY/O" : a.charAt(0).toUpperCase() + a.slice(1);
const sideWord = (s: Side) => (s === "attacker" ? "Attack" : "Defence");
const pct = (k: number, n: number) => (n ? `${Math.round((100 * k) / n)}%` : "–");

function mdCell(raw: string): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replaceAll("\\", "\\\\")
    .replace(/([*_`\[\]<>~|])/g, "\\$1")
    .trim();
}

function mdInline(raw: string): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replaceAll("\\", "\\\\")
    .replace(/([*_`\[\]<>~])/g, "\\$1")
    .trim();
}

export function csvEscapeCell(value: string | number | null | undefined, neutralizeFormula = true): string {
  if (value == null) return "";
  let s = String(value);
  if (neutralizeFormula && typeof value === "string") {
    const check = s.replace(/[\u200b-\u200f\ufeff]/g, "");
    if (/^[=+\-@|\t\r]/.test(check) || /^[=+\-@|\t\r]/.test(check.trimStart())) {
      s = "'" + s;
    }
  }
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function buildPrepCsvFilename(teamLabel: string, compareLabel?: string | null): string {
  const slug = (raw: string) =>
    String(raw ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "tells";
  return `tells-${slug(teamLabel)}${compareLabel ? `-vs-${slug(compareLabel)}` : ""}-map-pool.csv`;
}

export function buildPrepCsv(
  team: TeamDoc,
  maps: [string, TeamMap][],
  ctx: NameCtx,
  compareTeam: TeamDoc | null,
): string {
  void team;
  const header = [
    "Map",
    "Rounds",
    "Matches",
    "ATK_WR_Pct",
    "ATK_Wins",
    "ATK_Rounds",
    "DEF_WR_Pct",
    "DEF_Wins",
    "DEF_Rounds",
    "ATK_PI",
    "DEF_PI",
    "Top_Agents",
  ];
  if (compareTeam) {
    header.push(
      "Compare_Team",
      "Compare_WR_Pct",
      "Compare_Wins",
      "Compare_Rounds",
      "Edge_PP",
      "Veto_Lean",
      "Low_Sample",
    );
  }
  const compareName = compareTeam ? teamName(compareTeam, ctx) : "";
  const rows: string[] = [header.map((h) => csvEscapeCell(h, true)).join(",")];
  for (const [m, d] of maps) {
    const atkW = d.evidence.attacker.wins;
    const atkR = d.evidence.attacker.rounds;
    const defW = d.evidence.defender.wins;
    const defR = d.evidence.defender.rounds;
    const cells: string[] = [
      csvEscapeCell(mapTitle(m), true),
      csvEscapeCell(d.evidence.all.rounds, false),
      csvEscapeCell(d.evidence.all.matches, false),
      csvEscapeCell(atkW != null && atkR > 0 ? Math.round((100 * atkW) / atkR) : "", false),
      csvEscapeCell(atkW ?? "", false),
      csvEscapeCell(atkR, false),
      csvEscapeCell(defW != null && defR > 0 ? Math.round((100 * defW) / defR) : "", false),
      csvEscapeCell(defW ?? "", false),
      csvEscapeCell(defR, false),
      csvEscapeCell(d.pi.attacker ? Math.round(d.pi.attacker.value * 100) : "", false),
      csvEscapeCell(d.pi.defender ? Math.round(d.pi.defender.value * 100) : "", false),
      csvEscapeCell(
        d.agents
          .slice(0, 5)
          .map(([ag]) => agentTitleInline(ag))
          .join("; "),
        true,
      ),
    ];
    if (compareTeam) {
      const edge = edgePp(d, compareTeam.maps[m]);
      const tag = vetoTag(edge);
      cells.push(
        csvEscapeCell(compareName, true),
        csvEscapeCell(edge ? Math.round((100 * edge.cmpWr.wins) / edge.cmpWr.rounds) : "", false),
        csvEscapeCell(edge ? edge.cmpWr.wins : "", false),
        csvEscapeCell(edge ? edge.cmpWr.rounds : "", false),
        csvEscapeCell(edge ? edge.pp : "", false),
        csvEscapeCell(tag ?? "", true),
        csvEscapeCell(edge ? (edge.lowSample ? "yes" : "no") : "", true),
      );
    }
    rows.push(cells.join(","));
  }
  return rows.join("\r\n");
}

function teamName(t: { id: string; name: string; isC9: boolean }, ctx: NameCtx): string {
  if (!ctx.demo || t.isC9) return t.name;
  return ctx.aliases.get(t.id) ?? "Opponent";
}

function playerName(team: TeamDoc, idx: number, ctx: NameCtx): string {
  if (idx < 0 || idx >= team.players.length) return "a player";
  if (ctx.demo) return `Player ${idx + 1}`;
  return team.players[idx].name;
}

function fillText(text: string, team: TeamDoc, map: string, ctx: NameCtx): string {
  return text
    .replaceAll("{team}", teamName(team, ctx))
    .replaceAll("{map}", mapTitle(map))
    .replace(/\{player:(-?\d+)\}/g, (_, i) => playerName(team, Number(i), ctx));
}

export function overallWr(d: TeamMap | undefined): WinRate | null {
  if (!d || d.evidence.all.wins == null || d.evidence.all.rounds <= 0) return null;
  return {
    wins: d.evidence.all.wins,
    rounds: d.evidence.all.rounds,
    rate: d.evidence.all.wins / d.evidence.all.rounds,
  };
}

/** Delta in percentage points: compare team WR minus scouted team WR. */
export function edgePp(teamMap: TeamMap, cmpMap: TeamMap | undefined): EdgeResult | null {
  const teamWr = overallWr(teamMap);
  const cmpWr = overallWr(cmpMap);
  if (!teamWr || !cmpWr) return null;
  return {
    pp: Math.round((cmpWr.rate - teamWr.rate) * 100),
    lowSample: teamWr.rounds < 15 || cmpWr.rounds < 15,
    cmpWr,
    teamWr,
  };
}

export function vetoTag(edge: EdgeResult | null | undefined): VetoTag {
  if (!edge || edge.lowSample) return null;
  if (edge.pp >= 8) return "PICK";
  if (edge.pp <= -8) return "BAN";
  return null;
}

export function fmtPp(pp: number): string {
  if (!Number.isFinite(pp) || pp === 0) return "0 pp";
  if (pp > 0) return `+${pp} pp`;
  return `−${Math.abs(pp)} pp`;
}

export function sortMetric(d: TeamMap, key: SortKey, cmpMap?: TeamMap): number | null {
  switch (key) {
    case "rounds":
      return d.evidence.all.rounds;
    case "atkWr":
      return d.evidence.attacker.wins != null && d.evidence.attacker.rounds > 0
        ? d.evidence.attacker.wins / d.evidence.attacker.rounds
        : null;
    case "defWr":
      return d.evidence.defender.wins != null && d.evidence.defender.rounds > 0
        ? d.evidence.defender.wins / d.evidence.defender.rounds
        : null;
    case "atkPi":
      return d.pi.attacker ? d.pi.attacker.value : null;
    case "defPi":
      return d.pi.defender ? d.pi.defender.value : null;
    case "edge":
      return edgePp(d, cmpMap)?.pp ?? null;
  }
}

function tieBreakEdge(a: H2HEdge, b: H2HEdge): number {
  const combinedDiff = b.cmpWr.rounds + b.teamWr.rounds - (a.cmpWr.rounds + a.teamWr.rounds);
  if (combinedDiff !== 0) return combinedDiff;
  return a.map.localeCompare(b.map);
}

export function computeH2HSummary(maps: [string, TeamMap][], compareTeam: TeamDoc): H2HSummary {
  const sharedMaps = maps.filter(([m]) => Boolean(compareTeam.maps[m]));
  const qualifying = sharedMaps
    .map(([m, d]): H2HEdge | null => {
      const edge = edgePp(d, compareTeam.maps[m]);
      if (!edge || edge.lowSample) return null;
      return { map: m, pp: edge.pp, cmpWr: edge.cmpWr, teamWr: edge.teamWr };
    })
    .filter((x): x is H2HEdge => x !== null);
  const bestEdge =
    [...qualifying].filter((x) => x.pp > 0).sort((a, b) => b.pp - a.pp || tieBreakEdge(a, b))[0] ?? null;
  const worstEdge =
    [...qualifying].filter((x) => x.pp < 0).sort((a, b) => a.pp - b.pp || tieBreakEdge(a, b))[0] ?? null;
  const picks = [...qualifying].filter((x) => x.pp >= 8).sort((a, b) => b.pp - a.pp || tieBreakEdge(a, b));
  const bans = [...qualifying].filter((x) => x.pp <= -8).sort((a, b) => a.pp - b.pp || tieBreakEdge(a, b));
  return {
    sharedCount: sharedMaps.length,
    qualifiedCount: qualifying.length,
    bestEdge,
    worstEdge,
    picks,
    bans,
  };
}

export function buildH2HEdgeSeries(
  maps: [string, TeamMap][],
  compareTeam: TeamDoc,
): H2HBarEntry[] {
  const entries: H2HBarEntry[] = [];
  for (const [m, d] of maps) {
    const edge = edgePp(d, compareTeam.maps[m]);
    if (!edge) continue;
    entries.push({
      map: m,
      pp: edge.pp,
      lowSample: edge.lowSample,
      tag: vetoTag(edge),
      cmpWr: edge.cmpWr,
      teamWr: edge.teamWr,
      cmpRounds: edge.cmpWr.rounds,
      teamRounds: edge.teamWr.rounds,
    });
  }
  return entries.sort((a, b) => {
    if (a.lowSample !== b.lowSample) return a.lowSample ? 1 : -1;
    if (b.pp !== a.pp) return b.pp - a.pp;
    const combinedDiff = b.cmpRounds + b.teamRounds - (a.cmpRounds + a.teamRounds);
    if (combinedDiff !== 0) return combinedDiff;
    return a.map.localeCompare(b.map);
  });
}

export function buildPrepMarkdown(
  team: TeamDoc,
  maps: [string, TeamMap][],
  ctx: NameCtx,
  compareTeam: TeamDoc | null,
  vetoMarkdownLines?: string[],
): string {
  const totalRounds = maps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const winMaps = maps.filter(([, d]) => d.evidence.all.wins != null);
  const wrRounds = winMaps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const wrWins = winMaps.reduce((s, [, d]) => s + (d.evidence.all.wins ?? 0), 0);
  const scoutName = teamName(team, ctx);
  const compareName = compareTeam ? teamName(compareTeam, ctx) : "";
  const scoutInline = mdInline(scoutName);
  const compareInline = mdInline(compareName);
  const compareCell = mdCell(compareName);
  const h2h = compareTeam ? computeH2HSummary(maps, compareTeam) : null;

  const lines: string[] = [
    `# Match Prep Dossier: ${scoutInline}${compareTeam ? ` vs ${compareInline}` : ""}`,
    "",
    `${maps.length} ${maps.length === 1 ? "map" : "maps"} scouted · ${totalRounds} rounds analysed${wrRounds > 0 ? ` · ${pct(wrWins, wrRounds)} overall round win rate (${wrWins}/${wrRounds})${winMaps.length < maps.length ? ` across ${winMaps.length} ${winMaps.length === 1 ? "map" : "maps"}` : ""}` : ""}${team.lowRateShare > 0 ? ` · ${Math.round(team.lowRateShare * 100)}% 1 Hz data` : ""}`,
    "",
  ];
  if (compareTeam && h2h) {
    const vetoParts: string[] = [];
    if (h2h.picks.length > 0) {
      vetoParts.push(`Pick ${h2h.picks.map((e) => `${mdInline(mapTitle(e.map))} (${fmtPp(e.pp)})`).join(", ")}`);
    }
    if (h2h.bans.length > 0) {
      vetoParts.push(`Ban ${h2h.bans.map((e) => `${mdInline(mapTitle(e.map))} (${fmtPp(e.pp)})`).join(", ")}`);
    }
    const vetoText =
      h2h.qualifiedCount === 0
        ? "Need ≥15 rds on both teams"
        : vetoParts.length > 0
          ? vetoParts.join(" · ")
          : "Balanced pool (no ±8 pp edges)";
    lines.push(
      `## Head-to-Head Summary (${compareInline} vs ${scoutInline})`,
      "",
      `- **Shared maps:** ${h2h.sharedCount} of ${maps.length} (${h2h.qualifiedCount} with ≥15 rds on both teams)`,
      `- **Best ${compareInline} edge (≥15 rds each):** ${
        h2h.bestEdge
          ? `${mdInline(mapTitle(h2h.bestEdge.map))} ${fmtPp(h2h.bestEdge.pp)} (${compareInline} ${pct(h2h.bestEdge.cmpWr.wins, h2h.bestEdge.cmpWr.rounds)} ${h2h.bestEdge.cmpWr.wins}/${h2h.bestEdge.cmpWr.rounds} vs ${scoutInline} ${pct(h2h.bestEdge.teamWr.wins, h2h.bestEdge.teamWr.rounds)} ${h2h.bestEdge.teamWr.wins}/${h2h.bestEdge.teamWr.rounds})`
          : h2h.qualifiedCount === 0
            ? "Need ≥15 rds on both teams"
            : "None"
      }`,
      `- **Toughest for ${compareInline} (≥15 rds each):** ${
        h2h.worstEdge
          ? `${mdInline(mapTitle(h2h.worstEdge.map))} ${fmtPp(h2h.worstEdge.pp)} (${compareInline} ${pct(h2h.worstEdge.cmpWr.wins, h2h.worstEdge.cmpWr.rounds)} ${h2h.worstEdge.cmpWr.wins}/${h2h.worstEdge.cmpWr.rounds} vs ${scoutInline} ${pct(h2h.worstEdge.teamWr.wins, h2h.worstEdge.teamWr.rounds)} ${h2h.worstEdge.teamWr.wins}/${h2h.worstEdge.teamWr.rounds})`
          : h2h.qualifiedCount === 0
            ? "Need ≥15 rds on both teams"
            : "None"
      }`,
      `- **BO3 Veto lean (±8 pp, ≥15 rds):** ${vetoText}`,
      "",
    );
  }
  if (vetoMarkdownLines && vetoMarkdownLines.length > 0) {
    lines.push(...vetoMarkdownLines, "");
  }
  lines.push(
    "## Map Pool",
    "",
    compareTeam
      ? `| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | ${compareCell} Δ |`
      : "| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI |",
    compareTeam
      ? "| --- | --- | --- | --- | --- | --- | --- |"
      : "| --- | --- | --- | --- | --- | --- |",
  );
  for (const [m, d] of maps) {
    const atkW = d.evidence.attacker.wins;
    const defW = d.evidence.defender.wins;
    const atkStr = atkW != null ? `${pct(atkW, d.evidence.attacker.rounds)} (${atkW}/${d.evidence.attacker.rounds})` : "–";
    const defStr = defW != null ? `${pct(defW, d.evidence.defender.rounds)} (${defW}/${d.evidence.defender.rounds})` : "–";
    let edgeStr = "";
    if (compareTeam) {
      const edge = edgePp(d, compareTeam.maps[m]);
      const tag = vetoTag(edge);
      const suffix = tag ? ` [${tag}]` : edge?.lowSample ? " (low n)" : "";
      edgeStr = edge
        ? ` | ${fmtPp(edge.pp)} (${pct(edge.cmpWr.wins, edge.cmpWr.rounds)} ${edge.cmpWr.wins}/${edge.cmpWr.rounds})${suffix}`
        : " | No shared data";
    }
    lines.push(
      `| ${mdCell(mapTitle(m))} | ${d.evidence.all.rounds} rds · ${d.evidence.all.matches} m | ${atkStr} | ${defStr} | ${d.pi.attacker ? Math.round(d.pi.attacker.value * 100) : "–"} | ${d.pi.defender ? Math.round(d.pi.defender.value * 100) : "–"}${edgeStr} |`,
    );
  }
  lines.push("", "## Top Evidenced Cards", "");
  for (const [m, d] of maps) {
    const top3 = d.cards.filter((c) => c.type !== "predictability").slice(0, 3);
    lines.push(`### ${mdInline(mapTitle(m))} (${d.evidence.all.rounds} rounds · ${d.evidence.all.games} maps)`);
    if (d.agents.length > 0) {
      lines.push(
        `- Core agents: ${d.agents
          .slice(0, 5)
          .map(([ag, cnt]) => `${mdInline(agentTitleInline(ag))} ${pct(cnt, d.evidence.all.rounds)}`)
          .join(", ")}`,
      );
    }
    if (top3.length === 0) {
      lines.push("- Not enough sample for high-confidence cards.");
    } else {
      for (const c of top3) {
        const bt = c.backtest ? ` [Held ${Math.round(c.backtest.rate * 100)}% later · ${c.backtest.k}/${c.backtest.n}]` : "";
        lines.push(`- **${BADGE_LABEL[c.type]} (${sideWord(c.side)} · ${c.k}/${c.n}):** ${mdInline(fillText(c.text, team, m, ctx))}${bt}`);
      }
    }
    lines.push("");
  }
  lines.push("Generated by TELLS · Every stat shows exact k/n evidence.");
  return lines.join("\n");
}
