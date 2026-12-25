"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadTeam } from "@/lib/data";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, sideWord, teamName } from "@/lib/format";
import {
  BADGE_LABEL,
  buildPrepMarkdown,
  computeH2HSummary,
  edgePp,
  type EdgeResult,
  fmtPp,
  type SortKey,
  sortMetric,
  vetoTag,
} from "@/lib/prep";
import {
  buildVetoPool,
  formatVetoMarkdown,
  resolveVetoSteps,
  suggestBo3Veto,
  vetoSequenceForPoolSize,
} from "@/lib/veto";
import type { Card, TeamDoc, TeamRef } from "@/lib/types";
import type { VetoParam } from "@/lib/urlState";

interface Props {
  team: TeamDoc;
  ctx: NameCtx;
  compareOptions?: TeamRef[];
  allTeams?: TeamRef[];
  defaultCompareId?: string | null;
  compareId?: string | null;
  onCompareChange?: (next: string | null) => void;
  vetoParam?: VetoParam;
  onVetoParamChange?: (next: VetoParam) => void;
  onSelectMap: (map: string, card?: Card) => void;
}

function sameStringList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function wrClass(wins: number | undefined, rounds: number): string | undefined {
  if (wins == null || rounds < 15) return undefined;
  const r = wins / rounds;
  if (r >= 0.55) return "wr-good";
  if (r <= 0.4) return "wr-bad";
  return undefined;
}

function edgeClass(edge: EdgeResult | null): string | undefined {
  if (!edge || edge.lowSample) return undefined;
  if (edge.pp >= 5) return "wr-good";
  if (edge.pp <= -5) return "wr-bad";
  return undefined;
}

export default function PrepDossier({
  team,
  ctx,
  compareOptions,
  allTeams,
  defaultCompareId,
  compareId,
  onCompareChange,
  vetoParam,
  onVetoParamChange,
  onSelectMap,
}: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("rounds");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [localCompareId, setLocalCompareId] = useState<string | null>(defaultCompareId ?? null);
  const [compareTeam, setCompareTeam] = useState<TeamDoc | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [vetoPicks, setVetoPicks] = useState<string[]>([]);
  const [printDate, setPrintDate] = useState<string>("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isControlled = onCompareChange !== undefined;
  const activeCompareId = isControlled ? (compareId ?? null) : localCompareId;
  const setCompareSelection = (next: string | null) => {
    if (onCompareChange) onCompareChange(next);
    else setLocalCompareId(next);
  };

  useEffect(() => {
    setPrintDate(new Date().toISOString().slice(0, 10));
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isControlled) setLocalCompareId(defaultCompareId ?? null);
  }, [isControlled, team.id, defaultCompareId]);

  useEffect(() => {
    if (!activeCompareId || activeCompareId === team.id) {
      setCompareTeam(null);
      setCompareLoading(false);
      setCompareError(null);
      setSortKey((k) => (k === "edge" ? "rounds" : k));
      return;
    }
    let cancelled = false;
    setCompareTeam(null);
    setCompareLoading(true);
    setCompareError(null);
    loadTeam(activeCompareId)
      .then((t) => {
        if (!cancelled) {
          setCompareTeam(t);
          setCompareLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCompareTeam(null);
          setCompareError("Could not load comparison team data.");
          setCompareLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeCompareId, team.id]);

  const activeCompareOptions = useMemo(
    () => (compareOptions ?? []).filter((opt) => opt.id !== team.id),
    [compareOptions, team.id],
  );

  const selectableAllTeams = useMemo(() => {
    const byRounds = (t: TeamRef) => Object.values(t.maps).reduce((s, n) => s + n, 0);
    return (allTeams ?? [])
      .filter((t) => t.id !== team.id)
      .map((t) => ({ team: t, rds: byRounds(t) }))
      .sort((a, b) => b.rds - a.rds || a.team.id.localeCompare(b.team.id));
  }, [allTeams, team.id]);

  const showAllTeamsSelect = (allTeams?.length ?? 0) > 1 && selectableAllTeams.length > 0;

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
    return computeH2HSummary(maps, compareTeam);
  }, [compareTeam, maps]);

  const vetoPool = useMemo(
    () => (compareTeam ? buildVetoPool(maps, compareTeam) : []),
    [compareTeam, maps],
  );
  const vetoSeq = useMemo(() => vetoSequenceForPoolSize(vetoPool.length), [vetoPool.length]);
  const maxEditable = Math.max(0, vetoSeq.length - 1);

  useEffect(() => {
    setVetoPicks([]);
  }, [team.id, activeCompareId]);

  useEffect(() => {
    if (!compareTeam || compareTeam.id !== activeCompareId || vetoPool.length < 3) return;
    if (vetoParam === "auto") {
      const next = suggestBo3Veto(vetoPool).slice(0, maxEditable);
      setVetoPicks((cur) => (sameStringList(cur, next) ? cur : next));
    } else if (Array.isArray(vetoParam)) {
      const poolSet = new Set(vetoPool.map((e) => e.map));
      const seen = new Set<string>();
      const valid: string[] = [];
      for (const m of vetoParam) {
        if (valid.length >= maxEditable) break;
        if (poolSet.has(m) && !seen.has(m)) {
          seen.add(m);
          valid.push(m);
        }
      }
      setVetoPicks((cur) => (sameStringList(cur, valid) ? cur : valid));
      if (onVetoParamChange && !sameStringList(valid, vetoParam)) {
        onVetoParamChange(valid.length > 0 ? valid : null);
      }
    } else if (onVetoParamChange) {
      setVetoPicks((cur) => (cur.length === 0 ? cur : []));
    }
  }, [vetoParam, compareTeam, activeCompareId, vetoPool, maxEditable, onVetoParamChange]);

  const resolvedVeto = useMemo(
    () =>
      compareTeam && vetoSeq.length > 0
        ? resolveVetoSteps(vetoPool, vetoPicks, team.maps, compareTeam.maps)
        : [],
    [compareTeam, vetoSeq.length, vetoPool, vetoPicks, team.maps],
  );
  const seriesSteps = useMemo(() => {
    let pickNum = 0;
    const items: { step: (typeof resolvedVeto)[number]; map: string; lbl: string }[] = [];
    for (const s of resolvedVeto) {
      if ((s.action === "pick" || s.action === "decider") && s.map != null) {
        const lbl = s.action === "decider" ? "Decider" : `Map ${++pickNum}`;
        items.push({ step: s, map: s.map, lbl });
      }
    }
    return items;
  }, [resolvedVeto]);
  const usedMaps = useMemo(
    () => new Set(resolvedVeto.flatMap((s) => (s.map ? [s.map] : []))),
    [resolvedVeto],
  );
  const remainingPool = useMemo(
    () => vetoPool.filter((e) => !usedMaps.has(e.map)),
    [vetoPool, usedMaps],
  );
  const nextSlot = useMemo(
    () => resolvedVeto.find((s) => s.map == null) ?? null,
    [resolvedVeto],
  );
  const hasLowSampleVeto = vetoPool.some((e) => e.lowSample);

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
    return <span className="no-print" aria-hidden="true">{sortDir === "desc" ? "▼" : "▲"}</span>;
  }

  async function copyMarkdownBrief() {
    const vetoLines =
      compareTeam && resolvedVeto.length > 0
        ? formatVetoMarkdown(resolvedVeto, compareName, scoutName)
        : undefined;
    const markdown = buildPrepMarkdown(team, maps, ctx, compareTeam, vetoLines);

    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(markdown);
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
          {(activeCompareOptions.length > 0 || selectableAllTeams.length > 0) && (
            <div className="prep-compare-row no-print" role="group" aria-label="Compare matchup against team">
              <span className="muted">Compare vs:</span>
              <button
                type="button"
                className={activeCompareId == null ? "chip on" : "chip"}
                aria-pressed={activeCompareId == null}
                onClick={() => setCompareSelection(null)}
              >
                Off
              </button>
              {activeCompareOptions.map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  className={activeCompareId === opt.id ? "chip on" : "chip"}
                  aria-pressed={activeCompareId === opt.id}
                  onClick={() => setCompareSelection(opt.id)}
                >
                  {teamName(opt, ctx)}
                </button>
              ))}
              {showAllTeamsSelect && (
                <select
                  className="prep-compare-select"
                  aria-label="Compare against any team"
                  value={activeCompareId ?? ""}
                  onChange={(e) => setCompareSelection(e.target.value || null)}
                >
                  <option value="">Any team…</option>
                  {selectableAllTeams.map(({ team: t, rds }) => (
                    <option key={t.id} value={t.id}>
                      {teamName(t, ctx)} ({rds} rds)
                    </option>
                  ))}
                </select>
              )}
              {compareLoading && <span className="muted" style={{ fontSize: 12 }} role="status">Loading comparison…</span>}
              {!compareLoading && compareError && <span className="muted" style={{ fontSize: 12 }} role="alert">{compareError}</span>}
            </div>
          )}
        </div>
        <div className="prep-actions no-print">
          <button type="button" className="btn" onClick={copyMarkdownBrief}>
            {copyStatus === "copied" ? "Copied!" : copyStatus === "error" ? "Copy failed" : "Copy Markdown Brief"}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copyStatus === "copied"
              ? "Match prep Markdown brief copied to clipboard"
              : copyStatus === "error"
                ? "Could not copy Markdown brief"
                : ""}
          </span>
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
                  {h2h.qualifiedCount} with ≥15 rds on both teams
                </span>
              </div>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">Best {compareName} edge</span>
                {h2h.bestEdge ? (
                  <>
                    <span className="prep-h2h-value wr-good">
                      {mapTitle(h2h.bestEdge.map)} {fmtPp(h2h.bestEdge.pp)}
                    </span>
                    <span className="prep-h2h-sub">
                      {compareName} {pct(h2h.bestEdge.cmpWr.wins, h2h.bestEdge.cmpWr.rounds)} ({h2h.bestEdge.cmpWr.wins}/{h2h.bestEdge.cmpWr.rounds}) vs{" "}
                      {scoutName} {pct(h2h.bestEdge.teamWr.wins, h2h.bestEdge.teamWr.rounds)} ({h2h.bestEdge.teamWr.wins}/{h2h.bestEdge.teamWr.rounds})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="prep-h2h-value muted">{h2h.qualifiedCount === 0 ? "Need ≥15 rds" : "None"}</span>
                    <span className="prep-h2h-sub">Min 15 rds on both teams</span>
                  </>
                )}
              </div>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">Toughest for {compareName}</span>
                {h2h.worstEdge ? (
                  <>
                    <span className="prep-h2h-value wr-bad">
                      {mapTitle(h2h.worstEdge.map)} {fmtPp(h2h.worstEdge.pp)}
                    </span>
                    <span className="prep-h2h-sub">
                      {compareName} {pct(h2h.worstEdge.cmpWr.wins, h2h.worstEdge.cmpWr.rounds)} ({h2h.worstEdge.cmpWr.wins}/{h2h.worstEdge.cmpWr.rounds}) vs{" "}
                      {scoutName} {pct(h2h.worstEdge.teamWr.wins, h2h.worstEdge.teamWr.rounds)} ({h2h.worstEdge.teamWr.wins}/{h2h.worstEdge.teamWr.rounds})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="prep-h2h-value muted">{h2h.qualifiedCount === 0 ? "Need ≥15 rds" : "None"}</span>
                    <span className="prep-h2h-sub">Min 15 rds on both teams</span>
                  </>
                )}
              </div>
              <div className="prep-h2h-item">
                <span className="prep-h2h-label">BO3 Veto lean</span>
                {h2h.qualifiedCount === 0 ? (
                  <>
                    <span className="prep-h2h-value muted">Need ≥15 rds</span>
                    <span className="prep-h2h-sub">Min 15 rds on both teams</span>
                  </>
                ) : h2h.picks.length > 0 || h2h.bans.length > 0 ? (
                  <>
                    <div className="prep-h2h-veto">
                      {h2h.picks.length > 0 && (
                        <div className="wr-good">
                          Pick: {h2h.picks.map((e) => `${mapTitle(e.map)} ${fmtPp(e.pp)}`).join(", ")}
                        </div>
                      )}
                      {h2h.bans.length > 0 && (
                        <div className="wr-bad">
                          Ban: {h2h.bans.map((e) => `${mapTitle(e.map)} ${fmtPp(e.pp)}`).join(", ")}
                        </div>
                      )}
                    </div>
                    <span className="prep-h2h-sub">±8 pp · ≥15 rds each</span>
                  </>
                ) : (
                  <>
                    <span className="prep-h2h-value muted">Balanced pool</span>
                    <span className="prep-h2h-sub">No ≥8 pp map edges</span>
                  </>
                )}
              </div>
            </div>
          )}

          {compareTeam && vetoSeq.length > 0 && (
            <section
              className={vetoPicks.length === 0 ? "veto-board no-print" : "veto-board"}
              aria-label={`BO3 Veto Simulator: ${compareName} vs ${scoutName}`}
            >
              <div className="veto-head">
                <div>
                  <div className="veto-title">BO3 Veto Simulator</div>
                  <div className="veto-sub">
                    {vetoPool.length}-map sequence · {compareName} vs {scoutName}
                  </div>
                </div>
                <div className="veto-actions no-print">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      const next = suggestBo3Veto(vetoPool).slice(0, maxEditable);
                      setVetoPicks(next);
                      onVetoParamChange?.("auto");
                    }}
                  >
                    Auto-suggest BO3
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={vetoPicks.length === 0}
                    onClick={() => {
                      const next = vetoPicks.slice(0, -1);
                      setVetoPicks(next);
                      onVetoParamChange?.(next.length > 0 ? next : null);
                    }}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={vetoPicks.length === 0}
                    onClick={() => {
                      setVetoPicks([]);
                      onVetoParamChange?.(null);
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="veto-steps">
                {resolvedVeto.map((step) => {
                  const slotLabel =
                    step.action === "decider"
                      ? "Decider"
                      : `${step.actor === "compare" ? compareName : scoutName} ${step.label}`;
                  const edgeCls =
                    step.entry && !step.entry.lowSample
                      ? step.entry.pp >= 5
                        ? "wr-good"
                        : step.entry.pp <= -5
                          ? "wr-bad"
                          : undefined
                      : undefined;
                  return (
                    <div
                      key={step.index}
                      className={`veto-slot is-${step.action}${nextSlot?.index === step.index ? " is-next" : ""}`}
                    >
                      <div className="veto-slot-label">{slotLabel}</div>
                      <div className="veto-slot-map">
                        {step.map ? (
                          <button
                            type="button"
                            className="veto-map-btn"
                            onClick={() => onSelectMap(step.map!)}
                            title={`Scout ${mapTitle(step.map)}`}
                          >
                            {mapTitle(step.map)}
                          </button>
                        ) : (
                          "—"
                        )}
                      </div>
                      <div
                        className={edgeCls ? `veto-slot-edge ${edgeCls}` : "veto-slot-edge"}
                        title={
                          step.entry
                            ? `${compareName} ${step.entry.cmpRounds} rds vs ${scoutName} ${step.entry.teamRounds} rds${step.entry.lowSample ? " (low sample)" : ""}`
                            : undefined
                        }
                      >
                        {step.entry ? `${fmtPp(step.entry.pp)}${step.entry.lowSample ? " *" : ""}` : ""}
                      </div>
                      {step.sideRec && (
                        <div className="veto-side-note" title={step.sideRec.rationale}>
                          {`${step.sideRec.chooser === "compare" ? compareName : scoutName} starts ${step.sideRec.side}`}
                          <span className="veto-side-sub">{step.sideRec.rationale}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {seriesSteps.length > 0 && (
                <div className="veto-series-row">
                  <span className="veto-pool-label">Series maps:</span>
                  {seriesSteps.map(({ step: s, map, lbl }) => (
                    <button
                      type="button"
                      key={s.index}
                      className={s.action === "decider" ? "veto-series-pill is-decider" : "veto-series-pill is-pick"}
                      onClick={() => onSelectMap(map)}
                      title={`Open scouting view for ${mapTitle(map)}`}
                    >
                      {lbl} {mapTitle(map)}{s.entry ? ` (${fmtPp(s.entry.pp)})` : ""}
                    </button>
                  ))}
                </div>
              )}
              {nextSlot && nextSlot.action !== "decider" && remainingPool.length > 0 && (
                <div className="veto-pool-row no-print">
                  <span className="veto-pool-label">
                    Next: {nextSlot.actor === "compare" ? compareName : scoutName} {nextSlot.label}
                  </span>
                  {remainingPool.map((e) => (
                    <button
                      type="button"
                      key={e.map}
                      className="chip"
                      title={`${compareName} ${e.cmpRounds} rds vs ${scoutName} ${e.teamRounds} rds${e.lowSample ? " (low sample)" : ""}`}
                      onClick={() => {
                        const next = [...vetoPicks, e.map];
                        setVetoPicks(next);
                        onVetoParamChange?.(next);
                      }}
                    >
                      {mapTitle(e.map)} {fmtPp(e.pp)}{e.lowSample ? " *" : ""}
                    </button>
                  ))}
                  {hasLowSampleVeto && <span className="muted veto-low-note">* &lt;15 rds on one team</span>}
                </div>
              )}
            </section>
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
              const edge = compareTeam ? edgePp(d, compareTeam.maps[m]) : null;
              const smallSample = Boolean(edge?.lowSample);
              const tag = compareTeam ? vetoTag(edge) : null;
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
                      className={edgeClass(edge)}
                      title={smallSample ? "Small sample (<15 rounds on one team)" : undefined}
                    >
                      {edge ? (
                        <>
                          {fmtPp(edge.pp)}
                          {tag === "PICK" && <> <span className="veto-badge veto-pick">PICK</span></>}
                          {tag === "BAN" && <> <span className="veto-badge veto-ban">BAN</span></>}
                          <small className="edge-sub">
                            {compareName} {pct(edge.cmpWr.wins, edge.cmpWr.rounds)} ({edge.cmpWr.wins}/{edge.cmpWr.rounds}){smallSample ? " · low n" : ""}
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
