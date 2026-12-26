"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadTeam } from "@/lib/data";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, sideWord, teamName } from "@/lib/format";
import {
  BADGE_LABEL,
  buildH2HEdgeSeries,
  buildPrepCsv,
  buildPrepCsvFilename,
  buildPrepMarkdown,
  computeH2HSummary,
  edgePp,
  type EdgeResult,
  fmtPp,
  type H2HBarEntry,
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

function shortAxisLabel(label: string, max = 28): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function H2HEdgeChart({
  series,
  compareName,
  scoutName,
  onSelectMap,
}: {
  series: H2HBarEntry[];
  compareName: string;
  scoutName: string;
  onSelectMap: (map: string) => void;
}) {
  const svgW = 720;
  // Reserve left gutter for right-aligned map names (0..72) plus wide negative value labels (72..152).
  const padL = 152;
  const padR = 84;
  const padT = 22;
  const padB = 22;
  const rowH = 26;
  const barH = 14;
  const mapLabelX = 72;
  const plotW = svgW - padL - padR;
  const svgH = padT + series.length * rowH + padB;
  const maxAbs = Math.max(12, Math.ceil(Math.max(...series.map((e) => Math.abs(e.pp))) / 5) * 5);
  const xZero = padL + plotW / 2;
  const sx = (v: number) => xZero + (v / maxAbs) * (plotW / 2);
  const plotBottom = padT + series.length * rowH;
  const showThresholdLines = maxAbs >= 10;
  const showThresholdLabels = showThresholdLines && sx(8) - xZero >= 24;

  return (
    <section
      className="h2h-edge-chart"
      aria-label={`${compareName} vs ${scoutName} map-pool edge chart`}
    >
      <div className="h2h-edge-head">
        <span className="h2h-edge-title">
          {compareName} vs {scoutName} map-pool edge
        </span>
        <span className="h2h-edge-legend">
          <span className="h2h-legend-neg">− {scoutName} lean</span>
          <span aria-hidden="true"> · </span>
          <span className="h2h-legend-pos">+ {compareName} lean</span>
          <span aria-hidden="true"> · </span>
          <span>dashed ±8 pp = PICK/BAN</span>
          <span aria-hidden="true"> · </span>
          <span>* &lt;15 rds</span>
        </span>
      </div>
      <svg
        className="h2h-edge-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="group"
        aria-label="Head-to-head map win-rate edge diverging bar chart. Click or press Enter on a bar to scout that map."
      >
        <text className="h2h-axis-text" x={xZero - 10} y={13} textAnchor="end" aria-hidden="true">
          {`← ${shortAxisLabel(scoutName)}`}
        </text>
        <text className="h2h-axis-text" x={xZero + 10} y={13} textAnchor="start" aria-hidden="true">
          {`${shortAxisLabel(compareName)} →`}
        </text>

        <line className="h2h-grid-line" x1={sx(-maxAbs)} y1={padT} x2={sx(-maxAbs)} y2={plotBottom} aria-hidden="true" />
        <line className="h2h-grid-line" x1={sx(maxAbs)} y1={padT} x2={sx(maxAbs)} y2={plotBottom} aria-hidden="true" />
        {showThresholdLines && (
          <>
            <line className="h2h-thresh-line" x1={sx(-8)} y1={padT} x2={sx(-8)} y2={plotBottom} aria-hidden="true" />
            <line className="h2h-thresh-line" x1={sx(8)} y1={padT} x2={sx(8)} y2={plotBottom} aria-hidden="true" />
          </>
        )}
        <line className="h2h-zero-line" x1={xZero} y1={padT} x2={xZero} y2={plotBottom} aria-hidden="true" />

        {series.map((e, i) => {
          const y = padT + i * rowH;
          const cy = y + rowH / 2;
          const tipX = sx(e.pp);
          const barX = e.pp === 0 ? xZero - 1 : Math.min(xZero, tipX);
          const barW = e.pp === 0 ? 2 : Math.max(2, Math.abs(tipX - xZero));
          const barCls = [
            e.pp > 0 ? "h2h-bar-pos" : e.pp < 0 ? "h2h-bar-neg" : "h2h-bar-zero",
            e.lowSample ? "is-low" : "",
          ]
            .filter(Boolean)
            .join(" ");
          const valX = e.pp >= 0 ? tipX + 6 : tipX - 6;
          const valAnchor = e.pp >= 0 ? "start" : "end";
          const valText = `${fmtPp(e.pp)}${e.lowSample ? " *" : ""}`;
          const cmpStr = `${compareName} ${pct(e.cmpWr.wins, e.cmpWr.rounds)} (${e.cmpWr.wins}/${e.cmpWr.rounds})`;
          const teamStr = `${scoutName} ${pct(e.teamWr.wins, e.teamWr.rounds)} (${e.teamWr.wins}/${e.teamWr.rounds})`;
          const lowNote = e.lowSample ? " (low sample, <15 rds)" : "";
          const tagNote = e.tag ? ` · ${e.tag}` : "";
          const detailText = `${mapTitle(e.map)}: ${fmtPp(e.pp)}${tagNote} — ${cmpStr} vs ${teamStr}${lowNote}`;

          return (
            <g
              key={e.map}
              className="h2h-bar-row"
              role="button"
              tabIndex={0}
              aria-label={`Scout ${mapTitle(e.map)}. ${detailText}`}
              onClick={() => onSelectMap(e.map)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  onSelectMap(e.map);
                }
              }}
            >
              <title>{detailText}</title>
              <rect className="h2h-row-hit" x={1} y={y} width={svgW - 2} height={rowH} rx={3} />
              <text className="h2h-map-label" x={mapLabelX} y={cy} dy="0.35em" textAnchor="end">
                {mapTitle(e.map)}
              </text>
              <rect
                className={barCls}
                x={barX}
                y={cy - barH / 2}
                width={barW}
                height={barH}
                rx={e.pp === 0 ? 1 : 2}
              />
              <text
                className={e.lowSample ? "h2h-val-label is-low" : "h2h-val-label"}
                x={valX}
                y={cy}
                dy="0.35em"
                textAnchor={valAnchor}
              >
                {valText}
              </text>
            </g>
          );
        })}

        <text className="h2h-axis-text" x={sx(-maxAbs)} y={svgH - 6} textAnchor="middle" aria-hidden="true">
          {`−${maxAbs}`}
        </text>
        {showThresholdLabels && (
          <>
            <text className="h2h-axis-text" x={sx(-8)} y={svgH - 6} textAnchor="middle" aria-hidden="true">
              −8
            </text>
            <text className="h2h-axis-text" x={sx(8)} y={svgH - 6} textAnchor="middle" aria-hidden="true">
              +8
            </text>
          </>
        )}
        <text className="h2h-axis-text" x={xZero} y={svgH - 6} textAnchor="middle" aria-hidden="true">
          0 pp
        </text>
        <text className="h2h-axis-text" x={sx(maxAbs)} y={svgH - 6} textAnchor="middle" aria-hidden="true">
          {`+${maxAbs}`}
        </text>
      </svg>
    </section>
  );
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
  const [vetoStatus, setVetoStatus] = useState("");
  const vetoAutoBtnRef = useRef<HTMLButtonElement>(null);
  const vetoPoolBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const vetoFirstSeriesRef = useRef<HTMLButtonElement>(null);
  const pendingVetoFocusRef = useRef<"pool" | "series" | "auto" | null>(null);
  const [printDate, setPrintDate] = useState<string>("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyReqRef = useRef(0);
  const [csvStatus, setCsvStatus] = useState<"idle" | "done" | "error">("idle");
  const csvTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isControlled = onCompareChange !== undefined;
  const activeCompareId = isControlled ? (compareId ?? null) : localCompareId;
  const activeCompareTeam =
    compareTeam && compareTeam.id === activeCompareId ? compareTeam : null;
  const setCompareSelection = (next: string | null) => {
    if (onCompareChange) onCompareChange(next);
    else setLocalCompareId(next);
  };

  useEffect(() => {
    setPrintDate(new Date().toISOString().slice(0, 10));
    return () => {
      copyReqRef.current += 1;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (csvTimerRef.current) clearTimeout(csvTimerRef.current);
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

  const effectiveSortKey: SortKey = sortKey === "edge" && !activeCompareTeam ? "rounds" : sortKey;

  const maps = useMemo(() => {
    return Object.entries(team.maps).sort((a, b) => {
      const av = sortMetric(a[1], effectiveSortKey, activeCompareTeam?.maps[a[0]]);
      const bv = sortMetric(b[1], effectiveSortKey, activeCompareTeam?.maps[b[0]]);
      if (av == null && bv == null) return b[1].evidence.all.rounds - a[1].evidence.all.rounds;
      if (av == null) return 1;
      if (bv == null) return -1;
      const diff = sortDir === "desc" ? bv - av : av - bv;
      return diff !== 0 ? diff : b[1].evidence.all.rounds - a[1].evidence.all.rounds;
    });
  }, [team.maps, effectiveSortKey, sortDir, activeCompareTeam]);

  const h2h = useMemo(() => {
    if (!activeCompareTeam) return null;
    return computeH2HSummary(maps, activeCompareTeam);
  }, [activeCompareTeam, maps]);

  const edgeSeries = useMemo(
    () => (activeCompareTeam ? buildH2HEdgeSeries(maps, activeCompareTeam) : []),
    [activeCompareTeam, maps],
  );

  const vetoPool = useMemo(
    () => (activeCompareTeam ? buildVetoPool(maps, activeCompareTeam) : []),
    [activeCompareTeam, maps],
  );
  const vetoSeq = useMemo(() => vetoSequenceForPoolSize(vetoPool.length), [vetoPool.length]);
  const maxEditable = Math.max(0, vetoSeq.length - 1);

  const vetoPicksKey = vetoPicks.join(",");

  useEffect(() => {
    setVetoStatus("");
    pendingVetoFocusRef.current = null;
  }, [team.id, compareTeam?.id]);

  useEffect(() => {
    setVetoPicks([]);
  }, [team.id, activeCompareId]);

  useEffect(() => {
    if (csvTimerRef.current) {
      clearTimeout(csvTimerRef.current);
      csvTimerRef.current = null;
    }
    setCsvStatus("idle");
  }, [team.id, activeCompareId, ctx.demo]);

  useEffect(() => {
    copyReqRef.current += 1;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyStatus("idle");
  }, [team.id, activeCompareId, vetoPicksKey, effectiveSortKey, sortDir, ctx.demo]);

  useEffect(() => {
    if (!activeCompareTeam) return;
    if (vetoPool.length < 3) {
      setVetoPicks((cur) => (cur.length === 0 ? cur : []));
      if (onVetoParamChange && vetoParam != null) {
        onVetoParamChange(null);
      }
      return;
    }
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
  }, [vetoParam, activeCompareTeam, vetoPool, maxEditable, onVetoParamChange]);

  const resolvedVeto = useMemo(
    () =>
      activeCompareTeam && vetoSeq.length > 0
        ? resolveVetoSteps(vetoPool, vetoPicks, team.maps, activeCompareTeam.maps)
        : [],
    [activeCompareTeam, vetoSeq.length, vetoPool, vetoPicks, team.maps],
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

  useEffect(() => {
    const target = pendingVetoFocusRef.current;
    if (!target) return;
    pendingVetoFocusRef.current = null;
    if (target === "pool") {
      const firstPoolMap = remainingPool[0]?.map;
      const poolBtn = firstPoolMap ? vetoPoolBtnRefs.current[firstPoolMap] : null;
      (poolBtn ?? vetoFirstSeriesRef.current ?? vetoAutoBtnRef.current)?.focus();
    } else if (target === "series") {
      (vetoFirstSeriesRef.current ?? vetoAutoBtnRef.current)?.focus();
    } else {
      vetoAutoBtnRef.current?.focus();
    }
  }, [vetoPicks, remainingPool.length, seriesSteps.length]);

  const totalRounds = maps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const winMaps = maps.filter(([, d]) => d.evidence.all.wins != null);
  const wrRounds = winMaps.reduce((s, [, d]) => s + d.evidence.all.rounds, 0);
  const wrWins = winMaps.reduce((s, [, d]) => s + (d.evidence.all.wins ?? 0), 0);
  const scoutName = teamName(team, ctx);
  const compareName = activeCompareTeam ? teamName(activeCompareTeam, ctx) : "";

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
    const reqId = ++copyReqRef.current;
    const vetoLines =
      activeCompareTeam && resolvedVeto.length > 0
        ? formatVetoMarkdown(resolvedVeto, compareName, scoutName)
        : undefined;
    const markdown = buildPrepMarkdown(team, maps, ctx, activeCompareTeam, vetoLines);

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(markdown);
      if (copyReqRef.current !== reqId) return;
      setCopyStatus("copied");
    } catch {
      if (copyReqRef.current !== reqId) return;
      setCopyStatus("error");
    }
    if (copyReqRef.current !== reqId) return;
    copyTimerRef.current = setTimeout(() => {
      if (copyReqRef.current !== reqId) return;
      copyTimerRef.current = null;
      setCopyStatus("idle");
    }, 2000);
  }

  function exportCsv() {
    if (csvTimerRef.current) clearTimeout(csvTimerRef.current);
    let a: HTMLAnchorElement | null = null;
    try {
      const csv = buildPrepCsv(team, maps, ctx, activeCompareTeam);
      const filename = buildPrepCsvFilename(scoutName, activeCompareTeam ? compareName : null);
      a = document.createElement("a");
      a.download = filename;
      a.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
      document.body.appendChild(a);
      a.click();
      setCsvStatus("done");
    } catch {
      setCsvStatus("error");
    } finally {
      a?.remove();
    }
    csvTimerRef.current = setTimeout(() => {
      csvTimerRef.current = null;
      setCsvStatus("idle");
    }, 2000);
  }

  return (
    <div className="prep-dossier">
      <div className="prep-header">
        <div>
          <h2>Match Prep Dossier: {scoutName}</h2>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            {maps.length} {maps.length === 1 ? "map" : "maps"} scouted · {totalRounds} rounds analysed
            {wrRounds > 0
              ? ` · ${pct(wrWins, wrRounds)} overall round win rate (${wrWins}/${wrRounds})${winMaps.length < maps.length ? ` across ${winMaps.length} ${winMaps.length === 1 ? "map" : "maps"}` : ""}`
              : ""}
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
          <button
            type="button"
            className="btn"
            aria-label="Export map pool as CSV"
            disabled={maps.length === 0 || compareLoading}
            onClick={exportCsv}
          >
            {csvStatus === "done" ? "CSV saved" : csvStatus === "error" ? "CSV failed" : "Export CSV"}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {csvStatus === "done"
              ? "Exported map pool CSV."
              : csvStatus === "error"
                ? "Could not export map pool CSV."
                : ""}
          </span>
          <button
            type="button"
            className="btn"
            disabled={maps.length === 0 || compareLoading}
            onClick={copyMarkdownBrief}
          >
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
          {activeCompareTeam && h2h && (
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

          {activeCompareTeam && edgeSeries.length >= 2 && (
            <H2HEdgeChart
              series={edgeSeries}
              compareName={compareName}
              scoutName={scoutName}
              onSelectMap={(m) => onSelectMap(m)}
            />
          )}

          {activeCompareTeam && vetoSeq.length > 0 && (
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
                <span className="sr-only" role="status" aria-live="polite">{vetoStatus}</span>
                <div className="veto-actions no-print">
                  <button
                    type="button"
                    ref={vetoAutoBtnRef}
                    className="btn primary"
                    onClick={() => {
                      const next = suggestBo3Veto(vetoPool).slice(0, maxEditable);
                      setVetoPicks(next);
                      onVetoParamChange?.("auto");
                      const suggested = resolveVetoSteps(vetoPool, next, team.maps, activeCompareTeam.maps);
                      const summary: string[] = [];
                      let pickIdx = 0;
                      for (const s of suggested) {
                        if ((s.action === "pick" || s.action === "decider") && s.map != null) {
                          summary.push(`${s.action === "decider" ? "Decider" : `Map ${++pickIdx}`} ${mapTitle(s.map)}`);
                        }
                      }
                      setVetoStatus(
                        summary.length > 0
                          ? `Auto-suggested BO3 veto: ${summary.join(", ")}.`
                          : `Auto-suggested BO3 veto. ${next.length} steps filled.`,
                      );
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
                      setVetoStatus(
                        next.length > 0
                          ? "Undid last veto step."
                          : "Undid last veto step; veto board cleared.",
                      );
                      if (next.length === 0) {
                        pendingVetoFocusRef.current = "pool";
                      }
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
                      setVetoStatus("Reset veto board.");
                      pendingVetoFocusRef.current = "auto";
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
                  {seriesSteps.map(({ step: s, map, lbl }, idx) => (
                    <button
                      type="button"
                      key={s.index}
                      ref={idx === 0 ? vetoFirstSeriesRef : undefined}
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
                      ref={(el) => {
                        if (el) vetoPoolBtnRefs.current[e.map] = el;
                        else delete vetoPoolBtnRefs.current[e.map];
                      }}
                      className="chip"
                      title={`${compareName} ${e.cmpRounds} rds vs ${scoutName} ${e.teamRounds} rds${e.lowSample ? " (low sample)" : ""}`}
                      onClick={() => {
                        const actorName = nextSlot.actor === "compare" ? compareName : scoutName;
                        const filled = `${actorName} ${nextSlot.label}: ${mapTitle(e.map)}`;
                        const next = [...vetoPicks, e.map];
                        const remainingAfter = remainingPool.filter((item) => item.map !== e.map);
                        if (remainingPool.length - 1 > 1) {
                          const nextStep = resolvedVeto.find((s) => s.index > nextSlot.index && s.map == null);
                          const nextPrompt =
                            nextStep && nextStep.action !== "decider"
                              ? `Next: ${nextStep.actor === "compare" ? compareName : scoutName} ${nextStep.label}.`
                              : "Choose the next map.";
                          setVetoStatus(`${filled}. ${nextPrompt}`);
                          pendingVetoFocusRef.current = "pool";
                        } else {
                          const decider = remainingAfter[0];
                          setVetoStatus(
                            decider
                              ? `${filled}. Veto complete; Decider auto-filled: ${mapTitle(decider.map)}.`
                              : `${filled}. Veto complete; Decider auto-filled.`,
                          );
                          pendingVetoFocusRef.current = "series";
                        }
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
                <button type="button" className="sort-th no-print" onClick={() => toggleSort("rounds")}>
                  Sample {sortIndicator("rounds")}
                </button>
                <span className="print-only">Sample</span>
              </th>
              <th aria-sort={ariaSortFor("atkWr")}>
                <button type="button" className="sort-th no-print" onClick={() => toggleSort("atkWr")}>
                  ATK WR {sortIndicator("atkWr")}
                </button>
                <span className="print-only">ATK WR</span>
              </th>
              <th aria-sort={ariaSortFor("defWr")}>
                <button type="button" className="sort-th no-print" onClick={() => toggleSort("defWr")}>
                  DEF WR {sortIndicator("defWr")}
                </button>
                <span className="print-only">DEF WR</span>
              </th>
              <th aria-sort={ariaSortFor("atkPi")}>
                <button type="button" className="sort-th no-print" onClick={() => toggleSort("atkPi")}>
                  ATK PI {sortIndicator("atkPi")}
                </button>
                <span className="print-only">ATK PI</span>
              </th>
              <th aria-sort={ariaSortFor("defPi")}>
                <button type="button" className="sort-th no-print" onClick={() => toggleSort("defPi")}>
                  DEF PI {sortIndicator("defPi")}
                </button>
                <span className="print-only">DEF PI</span>
              </th>
              {activeCompareTeam && (
                <th aria-sort={ariaSortFor("edge")}>
                  <button
                    type="button"
                    className="sort-th no-print"
                    onClick={() => toggleSort("edge")}
                    title={`${compareName} overall round WR minus ${scoutName} overall round WR`}
                  >
                    {compareName} Δ {sortIndicator("edge")}
                  </button>
                  <span className="print-only">{compareName} Δ</span>
                </th>
              )}
              <th className="no-print">Action</th>
            </tr>
          </thead>
          <tbody>
            {maps.map(([m, d]) => {
              const atkW = d.evidence.attacker.wins;
              const defW = d.evidence.defender.wins;
              const edge = activeCompareTeam ? edgePp(d, activeCompareTeam.maps[m]) : null;
              const smallSample = Boolean(edge?.lowSample);
              const tag = activeCompareTeam ? vetoTag(edge) : null;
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
                  {activeCompareTeam && (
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
                    <button
                      type="button"
                      className="chip"
                      aria-label={`Open ${mapTitle(m)} scouting view`}
                      onClick={() => onSelectMap(m)}
                    >
                      Open map
                    </button>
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
