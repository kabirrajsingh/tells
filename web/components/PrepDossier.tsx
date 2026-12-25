"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, sideWord, teamName } from "@/lib/format";
import type { Card, TeamDoc, TeamMap } from "@/lib/types";

interface Props {
  team: TeamDoc;
  ctx: NameCtx;
  onSelectMap: (map: string, card?: Card) => void;
}

type SortKey = "rounds" | "atkWr" | "defWr" | "atkPi" | "defPi";

const BADGE_LABEL: Record<Card["type"], string> = {
  placeable: "Placeable",
  antistrat: "Anti-strat",
  op_setup: "Operator",
  op_ownership: "Op buy",
  op_duel: "Op duel",
  tell: "Tell",
  predictability: "PI",
  self_scout: "Self-scout",
};

function sortMetric(d: TeamMap, key: SortKey): number | null {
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
  }
}

function wrClass(wins: number | undefined, rounds: number): string | undefined {
  if (wins == null || rounds < 15) return undefined;
  const r = wins / rounds;
  if (r >= 0.55) return "wr-good";
  if (r <= 0.4) return "wr-bad";
  return undefined;
}

export default function PrepDossier({ team, ctx, onSelectMap }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("rounds");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const maps = useMemo(() => {
    return Object.entries(team.maps).sort((a, b) => {
      const av = sortMetric(a[1], sortKey);
      const bv = sortMetric(b[1], sortKey);
      if (av == null && bv == null) return b[1].evidence.all.rounds - a[1].evidence.all.rounds;
      if (av == null) return 1;
      if (bv == null) return -1;
      const diff = sortDir === "desc" ? bv - av : av - bv;
      return diff !== 0 ? diff : b[1].evidence.all.rounds - a[1].evidence.all.rounds;
    });
  }, [team.maps, sortKey, sortDir]);

  const totalRounds = maps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const totalWins = maps.reduce((s, [, d]) => s + (d.evidence.all.wins ?? 0), 0);
  const hasWins = maps.some(([, d]) => d.evidence.all.wins != null);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function ariaSortFor(key: SortKey): "ascending" | "descending" | "none" {
    if (sortKey !== key) return "none";
    return sortDir === "desc" ? "descending" : "ascending";
  }

  function sortIndicator(key: SortKey) {
    if (sortKey !== key) return null;
    return <span aria-hidden="true">{sortDir === "desc" ? "▼" : "▲"}</span>;
  }

  async function copyMarkdownBrief() {
    const lines: string[] = [
      `# Match Prep Dossier: ${teamName(team, ctx)}`,
      "",
      `${maps.length} maps scouted · ${totalRounds} rounds analysed${hasWins ? ` · ${pct(totalWins, totalRounds)} overall round win rate (${totalWins}/${totalRounds})` : ""}${team.lowRateShare > 0 ? ` · ${Math.round(team.lowRateShare * 100)}% 1 Hz data` : ""}`,
      "",
      "## Map Pool",
      "",
      "| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI |",
      "| --- | --- | --- | --- | --- | --- |",
    ];
    for (const [m, d] of maps) {
      const atkW = d.evidence.attacker.wins;
      const defW = d.evidence.defender.wins;
      const atkStr = atkW != null ? `${pct(atkW, d.evidence.attacker.rounds)} (${atkW}/${d.evidence.attacker.rounds})` : "–";
      const defStr = defW != null ? `${pct(defW, d.evidence.defender.rounds)} (${defW}/${d.evidence.defender.rounds})` : "–";
      lines.push(
        `| ${mapTitle(m)} | ${d.evidence.all.rounds} rds · ${d.evidence.all.matches} m | ${atkStr} | ${defStr} | ${d.pi.attacker ? Math.round(d.pi.attacker.value * 100) : "–"} | ${d.pi.defender ? Math.round(d.pi.defender.value * 100) : "–"} |`,
      );
    }
    lines.push("", "## Top Evidenced Cards", "");
    for (const [m, d] of maps) {
      const top3 = d.cards.filter((c) => c.type !== "predictability").slice(0, 3);
      lines.push(`### ${mapTitle(m)} (${d.evidence.all.rounds} rounds)`);
      if (top3.length === 0) {
        lines.push("- Not enough sample for high-confidence cards.");
      } else {
        for (const c of top3) {
          const bt = c.backtest ? ` [Held ${Math.round(c.backtest.rate * 100)}% later · ${c.backtest.k}/${c.backtest.n}]` : "";
          lines.push(`- **${BADGE_LABEL[c.type]} (${sideWord(c.side)} · ${c.k}/${c.n}):** ${fillText(c.text, team, m, ctx)}${bt}`);
        }
      }
      lines.push("");
    }
    lines.push("Generated by TELLS · Every stat shows exact k/n evidence.");

    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
    copyTimerRef.current = setTimeout(() => setCopyStatus("idle"), 2000);
  }

  return (
    <div className="prep-dossier">
      <div className="prep-header">
        <div>
          <h2>Match Prep Dossier: {teamName(team, ctx)}</h2>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            {maps.length} maps scouted · {totalRounds} rounds analysed
            {hasWins ? ` · ${pct(totalWins, totalRounds)} overall round win rate (${totalWins}/${totalRounds})` : ""}
            {team.lowRateShare > 0 ? ` · ${Math.round(team.lowRateShare * 100)}% 1 Hz data` : ""}
          </p>
        </div>
        <div className="prep-actions no-print">
          <button type="button" className="btn" onClick={copyMarkdownBrief}>
            {copyStatus === "copied" ? "Copied!" : copyStatus === "error" ? "Copy failed" : "Copy Markdown Brief"}
          </button>
          <button type="button" className="btn primary" onClick={() => window.print()}>
            Export Match Prep (PDF / Print)
          </button>
        </div>
      </div>

      {maps.length === 0 ? (
        <p className="empty">No maps recorded for this team yet.</p>
      ) : (
        <>
          <div className="prep-table-wrap">
        <table className="prep-table">
          <thead>
            <tr>
              <th>Map</th>
              <th aria-sort={ariaSortFor("rounds")}>
                <button type="button" className="sort-th" onClick={() => toggleSort("rounds")}>
                  Sample {sortIndicator("rounds")}
                </button>
              </th>
              <th aria-sort={ariaSortFor("atkWr")}>
                <button type="button" className="sort-th" onClick={() => toggleSort("atkWr")}>
                  ATK WR {sortIndicator("atkWr")}
                </button>
              </th>
              <th aria-sort={ariaSortFor("defWr")}>
                <button type="button" className="sort-th" onClick={() => toggleSort("defWr")}>
                  DEF WR {sortIndicator("defWr")}
                </button>
              </th>
              <th aria-sort={ariaSortFor("atkPi")}>
                <button type="button" className="sort-th" onClick={() => toggleSort("atkPi")}>
                  ATK PI {sortIndicator("atkPi")}
                </button>
              </th>
              <th aria-sort={ariaSortFor("defPi")}>
                <button type="button" className="sort-th" onClick={() => toggleSort("defPi")}>
                  DEF PI {sortIndicator("defPi")}
                </button>
              </th>
              <th className="no-print">Action</th>
            </tr>
          </thead>
          <tbody>
            {maps.map(([m, d]) => {
              const atkW = d.evidence.attacker.wins;
              const defW = d.evidence.defender.wins;
              return (
                <tr key={m}>
                  <td><strong>{mapTitle(m)}</strong></td>
                  <td>{d.evidence.all.rounds} rds · {d.evidence.all.matches} m</td>
                  <td className={wrClass(atkW, d.evidence.attacker.rounds)}>
                    {atkW != null ? `${pct(atkW, d.evidence.attacker.rounds)} (${atkW}/${d.evidence.attacker.rounds})` : "–"}
                  </td>
                  <td className={wrClass(defW, d.evidence.defender.rounds)}>
                    {defW != null ? `${pct(defW, d.evidence.defender.rounds)} (${defW}/${d.evidence.defender.rounds})` : "–"}
                  </td>
                  <td>{d.pi.attacker ? <span className="pill">{Math.round(d.pi.attacker.value * 100)}</span> : "–"}</td>
                  <td>{d.pi.defender ? <span className="pill">{Math.round(d.pi.defender.value * 100)}</span> : "–"}</td>
                  <td className="no-print">
                    <button type="button" className="chip" onClick={() => onSelectMap(m)}>Open map</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="prep-cards-grid">
        {maps.map(([m, d]) => {
          const top3 = d.cards
            .filter((c) => c.type !== "predictability")
            .slice(0, 3);
          const coreAgents = d.agents.slice(0, 5);
          return (
            <div key={m} className="prep-map-card">
              <div className="prep-map-head">
                <strong>{mapTitle(m)}</strong>
                <span>{d.evidence.all.rounds} rounds ({d.evidence.all.games} maps)</span>
              </div>
              {coreAgents.length > 0 && (
                <div className="prep-agents" aria-label={`Core agents on ${mapTitle(m)}`}>
                  {coreAgents.map(([ag, cnt]) => (
                    <span key={ag} className="prep-agent-chip">
                      {agentTitle(ag)} <small>{pct(cnt, d.evidence.all.rounds)}</small>
                    </span>
                  ))}
                </div>
              )}
              {top3.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>Not enough sample for high-confidence cards.</p>
              ) : (
                <div className="prep-card-items">
                  {top3.map((c, i) => (
                    <button type="button" key={i} className={`prep-item t-${c.type}`} onClick={() => onSelectMap(m, c)}>
                      <div className="card-head">
                        <span className="card-type">{BADGE_LABEL[c.type]}</span>
                        <span className="card-side">{sideWord(c.side)} · {c.k}/{c.n}</span>
                      </div>
                      <p>{fillText(c.text, team, m, ctx)}</p>
                      {c.backtest && (
                        <div className="bt-chip">
                          Held {Math.round(c.backtest.rate * 100)}% later ({c.backtest.k}/{c.backtest.n})
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
        </>
      )}

      <p className="fine">
        Generated by TELLS · Every stat shows exact k/n evidence. Match data © GRID eSports GmbH &amp; Riot Games;
        ability supplement © Cloud9 Esports. Use demo mode (<code>?demo=1</code>) for public screenshots or video.
      </p>
    </div>
  );
}
