"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadTeam } from "@/lib/data";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, sideWord, teamName } from "@/lib/format";
import type { Card, TeamDoc, TeamMap, TeamRef } from "@/lib/types";

interface Props {
  team: TeamDoc;
  ctx: NameCtx;
  compareOptions?: TeamRef[];
  defaultCompareId?: string | null;
  onSelectMap: (map: string, card?: Card) => void;
}

type SortKey = "rounds" | "atkWr" | "defWr" | "atkPi" | "defPi" | "edge";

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

function overallWr(d: TeamMap | undefined): { wins: number; rounds: number; rate: number } | null {
  if (!d || d.evidence.all.wins == null || d.evidence.all.rounds <= 0) return null;
  return {
    wins: d.evidence.all.wins,
    rounds: d.evidence.all.rounds,
    rate: d.evidence.all.wins / d.evidence.all.rounds,
  };
}

/** Delta in percentage points: teamMap WR minus cmpMap WR. */
function edgePp(teamMap: TeamMap | undefined, cmpMap: TeamMap | undefined): number | null {
  const tWr = overallWr(teamMap);
  const cWr = overallWr(cmpMap);
  if (!tWr || !cWr) return null;
  return Math.round((tWr.rate - cWr.rate) * 100);
}

function fmtPp(pp: number): string {
  if (pp > 0) return `+${pp} pp`;
  if (pp < 0) return `−${Math.abs(pp)} pp`;
  return "0 pp";
}

function sortMetric(d: TeamMap, key: SortKey, cmpMap?: TeamMap): number | null {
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
      return edgePp(cmpMap, d);
  }
}

function wrClass(wins: number | undefined, rounds: number): string | undefined {
  if (wins == null || rounds < 15) return undefined;
  const r = wins / rounds;
  if (r >= 0.55) return "wr-good";
  if (r <= 0.4) return "wr-bad";
  return undefined;
}

function edgeClass(delta: number | null, teamMap: TeamMap, cmpMap: TeamMap | undefined): string | undefined {
  if (delta == null) return undefined;
  if (teamMap.evidence.all.rounds < 15 || (cmpMap?.evidence.all.rounds ?? 0) < 15) return undefined;
  if (delta >= 5) return "wr-good";
  if (delta <= -5) return "wr-bad";
  return undefined;
}

export default function PrepDossier({ team, ctx, compareOptions, defaultCompareId, onSelectMap }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("rounds");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [compareId, setCompareId] = useState<string | null>(defaultCompareId ?? null);
  const [compareTeam, setCompareTeam] = useState<TeamDoc | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [printDate, setPrintDate] = useState<string>("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPrintDate(new Date().toISOString().slice(0, 10));
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setCompareId(defaultCompareId ?? null);
  }, [team.id, defaultCompareId]);

  useEffect(() => {
    if (!compareId || compareId === team.id) {
      setCompareTeam(null);
      setCompareError(null);
      setSortKey((k) => (k === "edge" ? "rounds" : k));
      return;
    }
    let cancelled = false;
    setCompareTeam(null);
    setCompareError(null);
    loadTeam(compareId)
      .then((t) => {
        if (!cancelled) setCompareTeam(t);
      })
      .catch(() => {
        if (!cancelled) {
          setCompareTeam(null);
          setCompareError("Could not load comparison team data.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [compareId, team.id]);

  const activeCompareOptions = useMemo(
    () => (compareOptions ?? []).filter((opt) => opt.id !== team.id),
    [compareOptions, team.id],
  );

  const effectiveSortKey: SortKey = sortKey === "edge" && !compareTeam ? "rounds" : sortKey;

  const maps = useMemo(() => {
    return Object.entries(team.maps).sort((a, b) => {
      const av = sortMetric(a[1], effectiveSortKey, compareTeam?.maps[a[0]]);
      const bv = sortMetric(b[1], effectiveSortKey, compareTeam?.maps[b[0]]);
      if (av == null && bv == null) return b[1].evidence.all.rounds - a[1].evidence.all.rounds;
      if (av == null) return 1;
      if (bv == null) return -1;
      const diff = sortDir === "desc" ? bv - av : av - bv;
      return diff !== 0 ? diff : b[1].evidence.all.rounds - a[1].evidence.all.rounds;
    });
  }, [team.maps, effectiveSortKey, sortDir, compareTeam]);

  const h2h = useMemo(() => {
    if (!compareTeam) return null;
    const sharedMaps = maps.filter(([m]) => Boolean(compareTeam.maps[m]));
    const qualifying = sharedMaps
      .map(([m, d]) => {
        const cmpMap = compareTeam.maps[m];
        const tWr = overallWr(d);
        const cWr = overallWr(cmpMap);
        const delta = edgePp(cmpMap, d);
        if (!tWr || !cWr || delta == null || tWr.rounds < 15 || cWr.rounds < 15) return null;
        return { map: m, delta, tWr, cWr };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const bestEdge = [...qualifying].filter((x) => x.delta > 0).sort((a, b) => b.delta - a.delta)[0] ?? null;
    const toughest = [...qualifying].filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta)[0] ?? null;
    return { sharedCount: sharedMaps.length, qualifyingCount: qualifying.length, bestEdge, toughest };
  }, [compareTeam, maps]);

  const totalRounds = maps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const totalWins = maps.reduce((s, [, d]) => s + (d.evidence.all.wins ?? 0), 0);
  const hasWins = maps.some(([, d]) => d.evidence.all.wins != null);
  const scoutName = teamName(team, ctx);
  const compareName = compareTeam ? teamName(compareTeam, ctx) : "";

  function toggleSort(key: SortKey) {
    if (effectiveSortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  function ariaSortFor(key: SortKey): "ascending" | "descending" | "none" {
    if (effectiveSortKey !== key) return "none";
    return sortDir === "desc" ? "descending" : "ascending";
  }

  function sortIndicator(key: SortKey) {
    if (effectiveSortKey !== key) return null;
    return <span aria-hidden="true">{sortDir === "desc" ? "▼" : "▲"}</span>;
  }

  async function copyMarkdownBrief() {
    const lines: string[] = [
      `# Match Prep Dossier: ${scoutName}${compareTeam ? ` vs ${compareName}` : ""}`,
      "",
      `${maps.length} maps scouted · ${totalRounds} rounds analysed${hasWins ? ` · ${pct(totalWins, totalRounds)} overall round win rate (${totalWins}/${totalRounds})` : ""}${team.lowRateShare > 0 ? ` · ${Math.round(team.lowRateShare * 100)}% 1 Hz data` : ""}`,
      "",
    ];
    if (compareTeam && h2h) {
      lines.push(
        `## Head-to-Head Summary (${compareName} vs ${scoutName})`,
        "",
        `- **Shared maps:** ${h2h.sharedCount} of ${maps.length}`,
        `- **Best ${compareName} edge (≥15 rds each):** ${
          h2h.bestEdge
            ? `${mapTitle(h2h.bestEdge.map)} ${fmtPp(h2h.bestEdge.delta)} (${compareName} ${pct(h2h.bestEdge.cWr.wins, h2h.bestEdge.cWr.rounds)} ${h2h.bestEdge.cWr.wins}/${h2h.bestEdge.cWr.rounds} vs ${scoutName} ${pct(h2h.bestEdge.tWr.wins, h2h.bestEdge.tWr.rounds)} ${h2h.bestEdge.tWr.wins}/${h2h.bestEdge.tWr.rounds})`
            : h2h.qualifyingCount === 0
              ? "Need ≥15 rds on both teams"
              : "None"
        }`,
        `- **Toughest for ${compareName} (≥15 rds each):** ${
          h2h.toughest
            ? `${mapTitle(h2h.toughest.map)} ${fmtPp(h2h.toughest.delta)} (${compareName} ${pct(h2h.toughest.cWr.wins, h2h.toughest.cWr.rounds)} ${h2h.toughest.cWr.wins}/${h2h.toughest.cWr.rounds} vs ${scoutName} ${pct(h2h.toughest.tWr.wins, h2h.toughest.tWr.rounds)} ${h2h.toughest.tWr.wins}/${h2h.toughest.tWr.rounds})`
            : h2h.qualifyingCount === 0
              ? "Need ≥15 rds on both teams"
              : "None"
        }`,
        "",
      );
    }
    lines.push(
      "## Map Pool",
      "",
      compareTeam
        ? `| Map | Sample | ATK WR | DEF WR | ATK PI | DEF PI | ${compareName} Δ |`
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
        const cmpMap = compareTeam.maps[m];
        const cWr = overallWr(cmpMap);
        const delta = edgePp(cmpMap, d);
        edgeStr = delta != null && cWr
          ? ` | ${fmtPp(delta)} (${pct(cWr.wins, cWr.rounds)} ${cWr.wins}/${cWr.rounds})`
          : " | No shared data";
      }
      lines.push(
        `| ${mapTitle(m)} | ${d.evidence.all.rounds} rds · ${d.evidence.all.matches} m | ${atkStr} | ${defStr} | ${d.pi.attacker ? Math.round(d.pi.attacker.value * 100) : "–"} | ${d.pi.defender ? Math.round(d.pi.defender.value * 100) : "–"}${edgeStr} |`,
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
          <h2>Match Prep Dossier: {scoutName}</h2>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            {maps.length} maps scouted · {totalRounds} rounds analysed
            {hasWins ? ` · ${pct(totalWins, totalRounds)} overall round win rate (${totalWins}/${totalRounds})` : ""}
            {team.lowRateShare > 0 ? ` · ${Math.round(team.lowRateShare * 100)}% 1 Hz data` : ""}
          </p>
          <div className="print-only muted">
            Prepared by TELLS{printDate ? ` · ${printDate}` : ""} · Demo names {ctx.demo ? "ON" : "OFF"}
          </div>
          {activeCompareOptions.length > 0 && (
            <div className="prep-compare-row no-print" role="group" aria-label="Compare matchup against team">
              <span className="muted">Compare vs:</span>
              <button
                type="button"
                className={compareId == null ? "chip on" : "chip"}
                aria-pressed={compareId == null}
                onClick={() => setCompareId(null)}
              >
                Off
              </button>
              {activeCompareOptions.map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  className={compareId === opt.id ? "chip on" : "chip"}
                  aria-pressed={compareId === opt.id}
                  onClick={() => setCompareId(opt.id)}
                >
                  {teamName(opt, ctx)}
                </button>
              ))}
              {compareError && <span className="muted" style={{ fontSize: 12 }}>{compareError}</span>}
            </div>
          )}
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
          {compareTeam && h2h && (
            <div className="prep-h2h-strip" aria-label={`Head-to-head summary: ${compareName} vs ${scoutName}`}>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">Shared maps</span>
                <span className="prep-h2h-value">{h2h.sharedCount} of {maps.length}</span>
                <span className="prep-h2h-sub">
                  {h2h.qualifyingCount} with ≥15 rds on both teams
                </span>
              </div>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">Best {compareName} edge</span>
                {h2h.bestEdge ? (
                  <>
                    <span className="prep-h2h-value wr-good">
                      {mapTitle(h2h.bestEdge.map)} {fmtPp(h2h.bestEdge.delta)}
                    </span>
                    <span className="prep-h2h-sub">
                      {compareName} {pct(h2h.bestEdge.cWr.wins, h2h.bestEdge.cWr.rounds)} ({h2h.bestEdge.cWr.wins}/{h2h.bestEdge.cWr.rounds}) vs{" "}
                      {scoutName} {pct(h2h.bestEdge.tWr.wins, h2h.bestEdge.tWr.rounds)} ({h2h.bestEdge.tWr.wins}/{h2h.bestEdge.tWr.rounds})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="prep-h2h-value muted">{h2h.qualifyingCount === 0 ? "Need ≥15 rds" : "None"}</span>
                    <span className="prep-h2h-sub">Min 15 rds on both teams</span>
                  </>
                )}
              </div>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">Toughest for {compareName}</span>
                {h2h.toughest ? (
                  <>
                    <span className="prep-h2h-value wr-bad">
                      {mapTitle(h2h.toughest.map)} {fmtPp(h2h.toughest.delta)}
                    </span>
                    <span className="prep-h2h-sub">
                      {compareName} {pct(h2h.toughest.cWr.wins, h2h.toughest.cWr.rounds)} ({h2h.toughest.cWr.wins}/{h2h.toughest.cWr.rounds}) vs{" "}
                      {scoutName} {pct(h2h.toughest.tWr.wins, h2h.toughest.tWr.rounds)} ({h2h.toughest.tWr.wins}/{h2h.toughest.tWr.rounds})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="prep-h2h-value muted">{h2h.qualifyingCount === 0 ? "Need ≥15 rds" : "None"}</span>
                    <span className="prep-h2h-sub">Min 15 rds on both teams</span>
                  </>
                )}
              </div>
            </div>
          )}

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
              {compareTeam && (
                <th aria-sort={ariaSortFor("edge")}>
                  <button
                    type="button"
                    className="sort-th"
                    onClick={() => toggleSort("edge")}
                    title={`${compareName} overall round WR minus ${scoutName} overall round WR`}
                  >
                    {compareName} Δ {sortIndicator("edge")}
                  </button>
                </th>
              )}
              <th className="no-print">Action</th>
            </tr>
          </thead>
          <tbody>
            {maps.map(([m, d]) => {
              const atkW = d.evidence.attacker.wins;
              const defW = d.evidence.defender.wins;
              const cmpMap = compareTeam?.maps[m];
              const cWr = overallWr(cmpMap);
              const delta = compareTeam ? edgePp(cmpMap, d) : null;
              const smallSample =
                compareTeam && delta != null && (d.evidence.all.rounds < 15 || (cmpMap?.evidence.all.rounds ?? 0) < 15);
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
                  {compareTeam && (
                    <td
                      className={edgeClass(delta, d, cmpMap)}
                      title={smallSample ? "Small sample (<15 rounds on one team)" : undefined}
                    >
                      {delta != null && cWr ? (
                        <>
                          {fmtPp(delta)}
                          <small className="edge-sub">
                            {compareName} {pct(cWr.wins, cWr.rounds)} ({cWr.wins}/{cWr.rounds}){smallSample ? " · low n" : ""}
                          </small>
                        </>
                      ) : (
                        <small className="edge-sub">No shared data</small>
                      )}
                    </td>
                  )}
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
