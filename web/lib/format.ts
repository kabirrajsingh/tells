import type { IndexDoc, Side, TeamDoc } from "./types";

export const mapTitle = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
export const agentTitle = (a: string | null | undefined) =>
  !a ? "?" : a.toLowerCase() === "kay/o" ? "KAY/O" : a.charAt(0).toUpperCase() + a.slice(1);
export const sideWord = (s: Side) => (s === "attacker" ? "Attack" : "Defence");
export const pct = (k: number, n: number) => (n ? `${Math.round((100 * k) / n)}%` : "–");

function alphaLabel(i: number): string {
  let s = "";
  i += 1;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

/** Demo mode hides every non-Cloud9 team name (the rules ban third-party trademarks in the video). */
export function teamAliases(index: IndexDoc): Map<string, string> {
  const m = new Map<string, string>();
  let i = 0;
  for (const t of index.teams) {
    if (t.isC9) continue;
    m.set(t.id, `Opponent ${alphaLabel(i++)}`);
  }
  return m;
}

export interface NameCtx {
  demo: boolean;
  aliases: Map<string, string>;
}

export function teamName(t: { id: string; name: string; isC9: boolean }, ctx: NameCtx): string {
  if (!ctx.demo || t.isC9) return t.name;
  return ctx.aliases.get(t.id) ?? "Opponent";
}

export function playerName(team: TeamDoc, idx: number, ctx: NameCtx): string {
  if (idx < 0 || idx >= team.players.length) return "a player";
  if (ctx.demo) return `Player ${idx + 1}`;
  return team.players[idx].name;
}

/** Fill the {team}, {map} and {player:i} tokens that the pipeline leaves in card sentences. */
export function fillText(text: string, team: TeamDoc, map: string, ctx: NameCtx): string {
  return text
    .replaceAll("{team}", teamName(team, ctx))
    .replaceAll("{map}", mapTitle(map))
    .replace(/\{player:(-?\d+)\}/g, (_, i) => playerName(team, Number(i), ctx));
}
