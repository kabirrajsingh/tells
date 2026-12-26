"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, playerName, sideWord, teamName } from "@/lib/format";
import {
  buildOperatorBrief,
  buildPredictBrief,
  buildTellCallouts,
  buildUtilityBrief,
  filterTellsBySite,
  formatSignedPp,
  summarizeOperatorKills,
  summarizeOperatorSide,
  summarizeUtilityByAbility,
  summarizeUtilityTiming,
  summarizeZoneImpact,
  tellLiftPp,
} from "@/lib/scouting";
import { KILL_COLOUR, WINDOW_COLOURS } from "@/lib/style";
import type { Card, DecodedMap, Evidence, Habit, IndexDoc, PlacementRow, Side, TeamDoc, TeamMap } from "@/lib/types";

/** k of n with a proportion bar. The count is always printed: no stat without its sample size. */
export function KBar({
  k, n, label, marker, markerTitle, onClick, active,
}: {
  k: number;
  n: number;
  label?: React.ReactNode;
  marker?: number;
  markerTitle?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const p = n ? k / n : 0;
  const fillWidth = k <= 0 || n <= 0 ? 0 : Math.min(100, Math.max(p * 100, 1.5));
  const markerLeft = marker != null ? Math.max(0, Math.min(100, marker * 100)) : null;
  const body = (
    <>
      {label && <div className="kbar-label">{label}</div>}
      <div className="kbar-row">
        <div className="kbar-track">
          <div className="kbar-fill" style={{ width: `${fillWidth}%` }} />
          {markerLeft != null && (
            <div
              className="kbar-marker"
              style={{ left: `${markerLeft}%` }}
              title={markerTitle}
              aria-hidden="true"
            />
          )}
        </div>
        <div className="kbar-num">{k}/{n} <span>{pct(k, n)}</span></div>
      </div>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={`kbar clickable${active ? " active" : ""}`} onClick={onClick} aria-pressed={active}>
        {body}
      </button>
    );
  }
  return <div className={`kbar${active ? " active" : ""}`}>{body}</div>;
}

const CARD_LABEL: Record<Card["type"], string> = {
  placeable: "Placeable hotspot",
  antistrat: "Anti-strat",
  op_setup: "Operator set-up",
  op_ownership: "Operator ownership",
  op_duel: "Operator duels",
  tell: "Tell",
  predictability: "Predictability",
  self_scout: "Self-scout",
};

type CardGroup = "all" | "placeable" | "antistrat" | "tell" | "operator" | "pi";

const CARD_GROUP_LABEL: Record<CardGroup, string> = {
  all: "All",
  placeable: "Placeable",
  antistrat: "Anti-strat",
  tell: "Tell",
  operator: "Operator",
  pi: "PI / Self-scout",
};

const CARD_GROUP_ORDER: Exclude<CardGroup, "all">[] = ["placeable", "antistrat", "tell", "operator", "pi"];

function cardGroupOf(type: Card["type"]): Exclude<CardGroup, "all"> {
  if (type === "op_setup" || type === "op_ownership" || type === "op_duel") return "operator";
  if (type === "predictability" || type === "self_scout") return "pi";
  return type;
}

export function Cards({
  cards, team, mapName, ctx, demo, onPick, onReplay,
}: {
  cards: Card[];
  team: TeamDoc;
  mapName: string;
  ctx: NameCtx;
  demo: boolean;
  onPick: (c: Card) => void;
  onReplay?: (replayId: string, title: string) => void;
}) {
  const [group, setGroup] = useState<CardGroup>("all");

  const counts = useMemo(() => {
    const c: Record<Exclude<CardGroup, "all">, number> = {
      placeable: 0,
      antistrat: 0,
      tell: 0,
      operator: 0,
      pi: 0,
    };
    for (const card of cards) c[cardGroupOf(card.type)] += 1;
    return c;
  }, [cards]);

  const presentGroups = CARD_GROUP_ORDER.filter((g) => counts[g] > 0);
  const activeGroup: CardGroup = group === "all" || counts[group] > 0 ? group : "all";

  useEffect(() => {
    if (group !== "all" && counts[group] === 0) setGroup("all");
  }, [group, counts]);

  if (!cards.length) return <p className="muted">Not enough rounds on this side for a confident card. Try “Both” or another map.</p>;

  const shown = activeGroup === "all" ? cards : cards.filter((c) => cardGroupOf(c.type) === activeGroup);

  return (
    <>
      {presentGroups.length >= 2 && (
        <div className="card-filters" role="group" aria-label="Filter insight cards by category">
          <button
            type="button"
            className={activeGroup === "all" ? "chip on" : "chip"}
            aria-pressed={activeGroup === "all"}
            onClick={() => setGroup("all")}
          >
            {CARD_GROUP_LABEL.all} <small>{cards.length}</small>
          </button>
          {presentGroups.map((g) => (
            <button
              type="button"
              key={g}
              className={activeGroup === g ? "chip on" : "chip"}
              aria-pressed={activeGroup === g}
              onClick={() => setGroup(g)}
            >
              {CARD_GROUP_LABEL[g]} <small>{counts[g]}</small>
            </button>
          ))}
        </div>
      )}
      <div className="card-list">
        {shown.slice(0, 16).map((c, i) => {
        const rawBar = c.type === "predictability" && c.pi != null ? c.pi * 100 : c.n ? (100 * c.k) / c.n : 0;
        const barW = Math.max(0, Math.min(100, rawBar));
        return (
        <div key={i} className={`card t-${c.type}`}>
          <button type="button" className="card-body-btn" onClick={() => onPick(c)}>
            <div className="card-head">
              <span className="card-type">{CARD_LABEL[c.type]}</span>
              <span className="card-side">{sideWord(c.side)}</span>
            </div>
            <p>{fillText(c.text, team, mapName, ctx)}</p>
            <div className="card-ev">
              <div className="kbar-track"><div className="kbar-fill" style={{ width: `${barW}%` }} /></div>
              <span>n={c.n}{c.type !== "predictability" ? ` · ${c.k}/${c.n}` : " rounds"}</span>
            </div>
          </button>
          {(c.backtest || c.replayId) && (
            <div className="card-meta-row">
              {c.backtest && (
                <span className="bt-chip" title="Discovered in early matches, verified on held-out later matches">
                  Held {Math.round(c.backtest.rate * 100)}% later · {c.backtest.k}/{c.backtest.n}
                </span>
              )}
              {c.replayId && onReplay && (
                demo ? (
                  <>
                    <button
                      type="button"
                      className="replay-btn"
                      onClick={() => onReplay(c.replayId!, fillText(c.text, team, mapName, ctx))}
                    >
                      Watch 2D demo replay
                    </button>
                    <span className="replay-note">synthetic preview</span>
                  </>
                ) : (
                  <button
                    type="button"
                    className="replay-btn"
                    onClick={() => onReplay(c.replayId!, fillText(c.text, team, mapName, ctx))}
                  >
                    Watch 2D replay
                  </button>
                )
              )}
            </div>
          )}
        </div>
        );
      })}
      </div>
      {shown.length > 16 && (
        <p className="fine">
          Showing top 16 of {shown.length} cards ranked by Wilson lower bound. Filter by category above to view more.
        </p>
      )}
    </>
  );
}

export function UtilityPanel({
  index, placements, map, evidence, demo = false, outcomeFilter = "all", canComputeZoneImpact = false, activeZones, onZone,
  team, side, ctx, utilCat, activeFilterTags,
}: {
  index: IndexDoc;
  placements: PlacementRow[];
  map: DecodedMap;
  evidence: Evidence | null;
  demo?: boolean;
  outcomeFilter?: "all" | "won" | "lost";
  canComputeZoneImpact?: boolean;
  activeZones?: number[];
  onZone: (z: number) => void;
  team?: TeamDoc;
  side?: Side | "both";
  ctx?: NameCtx;
  utilCat?: "placeable" | "thrown";
  activeFilterTags?: string[];
}) {
  const [utilCopyState, setUtilCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const utilCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const utilCopyReqRef = useRef(0);
  const filterKey = activeFilterTags?.join("|") ?? "";
  const zoneKey = activeZones?.join(",") ?? "";
  const totalPlacements = placements.length;

  useEffect(() => {
    utilCopyReqRef.current += 1;
    if (utilCopyTimerRef.current != null) {
      clearTimeout(utilCopyTimerRef.current);
      utilCopyTimerRef.current = null;
    }
    setUtilCopyState("idle");
  }, [team?.id, map.map, side, utilCat, outcomeFilter, totalPlacements, zoneKey, filterKey, Boolean(ctx?.demo)]);

  useEffect(() => () => {
    utilCopyReqRef.current += 1;
    if (utilCopyTimerRef.current != null) clearTimeout(utilCopyTimerRef.current);
  }, []);

  const overallRounds = new Map<number, number>();
  const byZone = new Map<number, Map<number, number>>();
  for (const p of placements) {
    overallRounds.set(p[11], p[12]);
    let zm = byZone.get(p[8]);
    if (!zm) {
      zm = new Map<number, number>();
      byZone.set(p[8], zm);
    }
    zm.set(p[11], p[12]);
  }
  const overallWins = [...overallRounds.values()].filter((w) => w === 1).length;
  const zones = [...byZone.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 8);
  const n = evidence
    ? outcomeFilter === "won" && evidence.wins != null
      ? evidence.wins
      : outcomeFilter === "lost" && evidence.wins != null
        ? Math.max(0, evidence.rounds - evidence.wins)
        : evidence.rounds
    : overallRounds.size;
  const abilities = summarizeUtilityByAbility(placements, index.placeables);
  const timing = summarizeUtilityTiming(placements);
  const whereSub =
    outcomeFilter === "won"
      ? "won rounds with ≥1 landing"
      : outcomeFilter === "lost"
        ? "lost rounds with ≥1 landing"
        : "rounds with ≥1 landing in the zone";
  const zoneImpact =
    canComputeZoneImpact && activeZones?.length === 1 && evidence?.wins != null
      ? summarizeZoneImpact(placements, activeZones[0], evidence.rounds, evidence.wins)
      : null;

  async function handleCopyUtility() {
    if (!team || !ctx) return;
    const reqId = ++utilCopyReqRef.current;
    if (utilCopyTimerRef.current != null) {
      clearTimeout(utilCopyTimerRef.current);
      utilCopyTimerRef.current = null;
    }
    const sideLabel = side === "both" || !side ? "Both sides" : sideWord(side);
    const catLabel = utilCat === "thrown" ? "Thrown" : "Placeables";
    const tagSuffix = activeFilterTags?.length ? ` (${activeFilterTags.join(", ")})` : "";
    const text = buildUtilityBrief({
      headerLabel: `${teamName(team, ctx)} · ${mapTitle(map.map)} ${sideLabel} · ${catLabel}${tagSuffix}`,
      placements: totalPlacements,
      sampleRounds: overallRounds.size,
      sampleWins: overallWins,
      denomRounds: n,
      denomLabel: outcomeFilter === "won" ? "won rounds" : outcomeFilter === "lost" ? "lost rounds" : "rounds",
      topZones: zones.slice(0, 4).map(([z, rs]) => ({
        name: map.zones[z]?.name ?? `Zone ${z}`,
        rounds: rs.size,
        wins: [...rs.values()].filter((w) => w === 1).length,
      })),
      zoneImpact: zoneImpact
        ? {
            zoneName: map.zones[zoneImpact.zoneId]?.name ?? `Zone ${zoneImpact.zoneId}`,
            deltaPp: zoneImpact.deltaPp,
            withWins: zoneImpact.withWins,
            withRounds: zoneImpact.withRounds,
            withoutWins: zoneImpact.withoutWins,
            withoutRounds: zoneImpact.withoutRounds,
          }
        : null,
      abilities: abilities.slice(0, 4).map((a) => ({
        label: a.label,
        agent: a.agent,
        casts: a.casts,
        rounds: a.rounds,
        wins: a.wins,
      })),
      timing: timing.map((ph) => ({ label: ph.label, casts: ph.casts })),
    });
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(text);
      if (utilCopyReqRef.current !== reqId) return;
      setUtilCopyState("copied");
    } catch {
      if (utilCopyReqRef.current !== reqId) return;
      setUtilCopyState("failed");
    }
    utilCopyTimerRef.current = setTimeout(() => {
      if (utilCopyReqRef.current !== reqId) return;
      utilCopyTimerRef.current = null;
      setUtilCopyState("idle");
    }, 2000);
  }

  return (
    <div>
      <div className="panel-head-row">
        <h4>Where it lands <small>{whereSub}</small></h4>
        {totalPlacements > 0 && team && ctx && (
          <button type="button" className="chip copy-tells-btn" onClick={handleCopyUtility}>
            {utilCopyState === "copied" ? "Copied!" : utilCopyState === "failed" ? "Copy failed" : "Copy utility brief"}
          </button>
        )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {utilCopyState === "copied"
          ? "Copied utility brief to clipboard."
          : utilCopyState === "failed"
            ? "Failed to copy utility brief."
            : ""}
      </span>
      {overallRounds.size > 0 && (
        <p className="muted" style={{ fontSize: 12, margin: "-2px 0 8px", fontVariantNumeric: "tabular-nums" }}>
          Filtered sample: {pct(overallWins, overallRounds.size)} WR ({overallWins}/{overallRounds.size} rounds)
        </p>
      )}
      {zoneImpact && (
        <div className="zone-impact-box">
          <div className="zone-impact-head">
            <strong>{map.zones[zoneImpact.zoneId]?.name ?? `Zone ${zoneImpact.zoneId}`} WR impact</strong>
            <span className={zoneImpact.deltaPp > 0 ? "wr-good" : zoneImpact.deltaPp < 0 ? "wr-bad" : "muted"}>
              {formatSignedPp(zoneImpact.deltaPp)}
            </span>
          </div>
          <div>
            {pct(zoneImpact.withWins, zoneImpact.withRounds)} WR with utility ({zoneImpact.withWins}/{zoneImpact.withRounds}) vs{" "}
            {pct(zoneImpact.withoutWins, zoneImpact.withoutRounds)} without ({zoneImpact.withoutWins}/{zoneImpact.withoutRounds})
          </div>
        </div>
      )}
      {zones.length === 0 && <p className="muted">No utility for this filter.</p>}
      {zones.map(([z, rs]) => {
        const zWins = [...rs.values()].filter((w) => w === 1).length;
        return (
          <KBar
            key={z}
            k={rs.size}
            n={n}
            active={activeZones?.includes(z)}
            label={
              <>
                {map.zones[z]?.name ?? `Zone ${z}`}
                {rs.size >= 3 && (
                  <span className="zone-wr">{pct(zWins, rs.size)} WR ({zWins}/{rs.size})</span>
                )}
              </>
            }
            onClick={() => onZone(z)}
          />
        );
      })}
      {abilities.length > 0 && (
        <>
          <h4>By ability</h4>
          <ul className="plain">
            {abilities.map((a) => {
              const kindLabel = a.kind === "thrown" ? "throw model" : a.kind === "wall" ? "wall ray" : "floor ray";
              return (
                <li key={a.id}>
                  {a.label} ({a.agent}): <b>{a.casts}</b>
                  {a.rounds >= 3 ? <span className="ab-wr">{pct(a.wins, a.rounds)} WR ({a.wins}/{a.rounds})</span> : null}{" "}
                  <small>{kindLabel}</small>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {totalPlacements > 0 && (
        <>
          <h4>Timing profile <small>{totalPlacements} landings</small></h4>
          <div className="timing-bars" aria-label="Placement timing across round phases">
            {timing.map((ph) => (
              <div key={ph.id} className="timing-row">
                <span className="timing-label">{ph.label}</span>
                <div className="timing-track" aria-hidden="true">
                  <div
                    className="timing-fill"
                    style={{ width: `${ph.casts > 0 ? Math.max(ph.share * 100, 2) : 0}%` }}
                  />
                </div>
                <span className="timing-num">{ph.casts}/{totalPlacements} <span>{pct(ph.casts, totalPlacements)}</span></span>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="fine">
        Placeables use aim-ray marching (trapwires capped at 8 m, floor items capped at 8–10 m); thrown utility uses a
        5-fold CV ridge throw model fitted to damage ground truth. See <Link href={demo ? "/method?demo=1" : "/method"}>How it works</Link>.
      </p>
    </div>
  );
}

function formatOpWindow(raw: string): string {
  return raw.replace(/\s*-\s*/g, "–").replace(/(\d)\s*s$/i, "$1 s");
}

export function OperatorPanel({
  tm, team, map, side, ctx, activeZones, onZone, onFocusZones,
}: {
  tm: TeamMap;
  team: TeamDoc;
  map: DecodedMap;
  side: Side;
  ctx: NameCtx;
  activeZones?: number[];
  onZone?: (z: number) => void;
  onFocusZones?: (zones: number[]) => void;
}) {
  const op = tm.op.sides[side];
  const [opCopyState, setOpCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const opCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opCopyReqRef = useRef(0);

  useEffect(() => {
    opCopyReqRef.current += 1;
    if (opCopyTimerRef.current != null) {
      clearTimeout(opCopyTimerRef.current);
      opCopyTimerRef.current = null;
    }
    setOpCopyState("idle");
  }, [team.id, map.map, side, Boolean(ctx.demo)]);

  useEffect(() => () => {
    opCopyReqRef.current += 1;
    if (opCopyTimerRef.current != null) clearTimeout(opCopyTimerRef.current);
  }, []);

  if (!op) return <p className="muted">No {sideWord(side).toLowerCase()} rounds on this map.</p>;
  const opSum = summarizeOperatorSide(op);
  const killTiming = summarizeOperatorKills(op.kills ?? []);
  const hasAnySightings = op.windows.some((w) => w.rounds > 0);
  const canCopyOp = opSum.totalRounds > 0 || opSum.opRounds > 0 || op.firstDuels.n > 0 || killTiming.total > 0;
  const duelCls =
    op.firstDuels.n >= 5 && opSum.duelWinRate != null
      ? opSum.duelWinRate >= 0.6
        ? " wr-good"
        : opSum.duelWinRate <= 0.4
          ? " wr-bad"
          : ""
      : "";
  const shift = opSum.shift;
  const fromName = shift ? (map.zones[shift.fromZone]?.name ?? `Zone ${shift.fromZone}`) : "";
  const toName = shift ? (map.zones[shift.toZone]?.name ?? `Zone ${shift.toZone}`) : "";
  const shiftZones = shift ? (shift.kind === "anchor" ? [shift.fromZone] : [shift.fromZone, shift.toZone]) : [];
  const shiftActive =
    shiftZones.length > 0 &&
    (activeZones?.length ?? 0) === shiftZones.length &&
    shiftZones.every((z, i) => activeZones?.[i] === z);
  const buys = ["full", "half", "eco"].filter((b) => op.byBuy[b]);

  async function handleCopyOp() {
    if (!op) return;
    const reqId = ++opCopyReqRef.current;
    if (opCopyTimerRef.current != null) {
      clearTimeout(opCopyTimerRef.current);
      opCopyTimerRef.current = null;
    }
    const shiftLabel = shift
      ? (shift.kind === "anchor" ? `Holds ${fromName}` : `Rotates ${fromName} → ${toName}`)
      : null;
    const buyLines = buys.map((b) => ({
      label: b === "full" ? "Full buy" : b === "half" ? "Half / force" : "Eco",
      op: op.byBuy[b].op,
      rounds: op.byBuy[b].rounds,
    }));
    const text = buildOperatorBrief({
      headerLabel: `${teamName(team, ctx)} · ${mapTitle(map.map)} ${sideWord(side)}`,
      opRounds: opSum.opRounds,
      totalRounds: opSum.totalRounds,
      totalHolds: op.opRounds,
      duelWon: op.firstDuels.won,
      duelTotal: op.firstDuels.n,
      shiftLabel,
      buyLines,
      holders: op.opRounds > 0
        ? op.holders.slice(0, 3).map((h) => ({
            name: playerName(team, h.player, ctx),
            rounds: h.rounds,
            totalHolds: op.opRounds,
          }))
        : [],
      killTotal: killTiming.total,
      killMedianSec: killTiming.medianSec,
      killBuckets: killTiming.buckets.map((b) => ({ label: b.label, count: b.count })),
    });
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(text);
      if (opCopyReqRef.current !== reqId) return;
      setOpCopyState("copied");
    } catch {
      if (opCopyReqRef.current !== reqId) return;
      setOpCopyState("failed");
    }
    opCopyTimerRef.current = setTimeout(() => {
      if (opCopyReqRef.current !== reqId) return;
      opCopyTimerRef.current = null;
      setOpCopyState("idle");
    }, 2000);
  }
  return (
    <div>
      <div className="op-summary">
        <div className="op-stat">
          <div className="op-stat-k">Op presence</div>
          <div className="op-stat-v">{opSum.totalRounds > 0 ? pct(opSum.opRounds, opSum.totalRounds) : "–"}</div>
          <div className="op-stat-sub">{opSum.opRounds}/{opSum.totalRounds} rds</div>
        </div>
        <div className="op-stat">
          <div className="op-stat-k">Opening duels</div>
          <div className={`op-stat-v${duelCls}`}>
            {op.firstDuels.n > 0 ? pct(op.firstDuels.won, op.firstDuels.n) : "–"}
          </div>
          <div className="op-stat-sub">
            {op.firstDuels.n > 0 ? `${op.firstDuels.won}/${op.firstDuels.n} won` : "No Op duels"}
          </div>
        </div>
        {shift ? (
          <button
            type="button"
            className={`op-stat op-stat-wide${shiftActive ? " active" : ""}`}
            aria-pressed={shiftActive}
            onClick={() => onFocusZones?.(shiftZones)}
          >
            <div className="op-stat-k">0–20 → 20–40 s</div>
            <div className="op-stat-v">{shift.kind === "anchor" ? "Holds" : "Rotates"}</div>
            <div className="op-stat-sub">{shift.kind === "anchor" ? fromName : `${fromName} → ${toName}`}</div>
            <div className="op-stat-hint">{shiftActive ? "Click to clear highlight" : "Click to highlight zones"}</div>
          </button>
        ) : (
          <div className="op-stat op-stat-wide">
            <div className="op-stat-k">0–20 → 20–40 s</div>
            <div className="op-stat-v">–</div>
            <div className="op-stat-sub">Need ≥3 rds/window</div>
          </div>
        )}
      </div>
      <div className="panel-head-row">
        <h4>Buys an Operator <small>{sideWord(side).toLowerCase()}, by team buy</small></h4>
        {canCopyOp && (
          <button type="button" className="chip copy-tells-btn" onClick={handleCopyOp}>
            {opCopyState === "copied" ? "Copied!" : opCopyState === "failed" ? "Copy failed" : "Copy Op brief"}
          </button>
        )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {opCopyState === "copied"
          ? "Copied Operator brief to clipboard."
          : opCopyState === "failed"
            ? "Failed to copy Operator brief."
            : ""}
      </span>
      {buys.length === 0 ? (
        <p className="muted">No buy-tier rounds recorded.</p>
      ) : (
        buys.map((b) => (
          <KBar key={b} k={op.byBuy[b].op} n={op.byBuy[b].rounds} label={`${b === "full" ? "Full buy" : b === "half" ? "Half / force" : "Eco"} rounds`} />
        ))
      )}
      <h4>
        Who holds it{" "}
        <small>
          {op.opRounds > opSum.opRounds
            ? `${op.opRounds} Op ${op.opRounds === 1 ? "hold" : "holds"} across ${opSum.opRounds} Op ${opSum.opRounds === 1 ? "round" : "rounds"}`
            : op.opRounds < opSum.opRounds
              ? `${op.opRounds} Op ${op.opRounds === 1 ? "hold" : "holds"}`
              : `${opSum.opRounds} Operator ${opSum.opRounds === 1 ? "round" : "rounds"}`}
        </small>
      </h4>
      {op.opRounds === 0 || op.holders.length === 0 ? (
        <p className="muted">No Operator rounds recorded on this side.</p>
      ) : (
        op.holders.map((h) => (
          <KBar key={h.player} k={h.rounds} n={op.opRounds} label={playerName(team, h.player, ctx)} />
        ))
      )}
      <h4>Where it is <small>first sighting in each window</small></h4>
      {(hasAnySightings || killTiming.total > 0) && (
        <div className="legend">
          <span><i className="dot" style={{ background: WINDOW_COLOURS[0] }} />0–20 s</span>
          <span><i className="dot" style={{ background: WINDOW_COLOURS[1] }} />20–40 s</span>
          <span><i className="dot" style={{ background: "#9aa6b6" }} />filled = aggressive</span>
          <span><i className="ring" />ring = passive</span>
          <span><i className="cross" style={{ color: KILL_COLOUR }}>×</i>Operator kill</span>
        </div>
      )}
      {!hasAnySightings ? (
        <p className="muted">No Operator sightings recorded on this side.</p>
      ) : (
        op.windows.map((w, wi) => (
          <div key={w.window} className="window">
            <div className="window-head" style={{ borderColor: WINDOW_COLOURS[wi] }}>
              {w.rounds === 0
                ? `${formatOpWindow(w.window)} · no sightings`
                : `${formatOpWindow(w.window)} · seen in ${w.rounds} ${w.rounds === 1 ? "round" : "rounds"} · aggressive ${pct(w.aggressive, w.rounds)}`}
            </div>
            {w.zones.slice(0, 3).map((z) => (
              <KBar
                key={z.zone}
                k={z.k}
                n={w.rounds}
                label={map.zones[z.zone]?.name ?? `Zone ${z.zone}`}
                active={activeZones?.includes(z.zone)}
                onClick={onZone ? () => onZone(z.zone) : undefined}
              />
            ))}
          </div>
        ))
      )}
      {killTiming.total > 0 && (
        <>
          <h4>
            Kill timing{" "}
            <small>
              Op-weapon kills · {killTiming.total} {killTiming.total === 1 ? "kill" : "kills"}
              {killTiming.medianSec != null ? ` · median ${killTiming.medianSec} s` : ""}
            </small>
          </h4>
          <div className="timing-bars" aria-label="Operator kill timing across round phases">
            {killTiming.buckets.map((b) => (
              <div key={b.id} className="timing-row">
                <span className="timing-label">{b.label}</span>
                <div className="timing-track" aria-hidden="true">
                  <div
                    className="timing-fill"
                    style={{ width: `${b.count > 0 ? Math.max(b.share * 100, 2) : 0}%` }}
                  />
                </div>
                <span className="timing-num">
                  {b.count}/{killTiming.total} <span>{pct(b.count, killTiming.total)}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <h4>Opening duels <small>Op holder in first duel · any weapon</small></h4>
      {op.firstDuels.n ? (
        <KBar k={op.firstDuels.won} n={op.firstDuels.n} label="Operator holder in first duel: won" />
      ) : (
        <p className="muted">No opening duels involving the Operator holder.</p>
      )}
      <p className="fine">“Aggressive” = further toward the enemy spawn than 75% of all players on this map, side and time window.</p>
    </div>
  );
}

export function TellsPanel({
  tm, team, map, mapName, ctx, demo, focus, onFocus, siteFilter, onSiteFilter, onReplay,
}: {
  tm: TeamMap;
  team: TeamDoc;
  map: DecodedMap;
  mapName: string;
  ctx: NameCtx;
  demo: boolean;
  focus?: { zones: number[]; site: number | null } | null;
  onFocus: (f: { zones: number[]; site: number | null }) => void;
  siteFilter?: number | null;
  onSiteFilter?: (site: number | null) => void;
  onReplay?: (replayId: string, title: string) => void;
}) {
  const t = tm.tells;
  const attackRounds = t.rounds ?? tm.evidence.attacker.rounds;
  const plants = Object.entries(t.plants ?? {}).sort((a, b) => b[1] - a[1]);
  const allTells = t.tells ?? [];
  const activeSite = siteFilter ?? null;
  const visibleTells = filterTellsBySite(t.tells, activeSite);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyReqRef = useRef(0);

  useEffect(() => {
    copyReqRef.current += 1;
    if (copyTimerRef.current != null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyState("idle");
  }, [team.id, mapName, activeSite, Boolean(ctx.demo)]);

  useEffect(() => () => {
    copyReqRef.current += 1;
    if (copyTimerRef.current != null) clearTimeout(copyTimerRef.current);
  }, []);

  async function handleCopyTells() {
    const reqId = ++copyReqRef.current;
    if (copyTimerRef.current != null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const siteSuffix =
      activeSite != null ? ` · ${map.sites[activeSite]?.name ?? "Selected"} Site` : "";
    const text = buildTellCallouts(
      visibleTells,
      `${teamName(team, ctx)} · ${mapTitle(mapName)} Attack${siteSuffix}`,
      (tl) => fillText(tl.text, team, mapName, ctx),
    );
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(text);
      if (copyReqRef.current !== reqId) return;
      setCopyState("copied");
    } catch {
      if (copyReqRef.current !== reqId) return;
      setCopyState("failed");
    }
    copyTimerRef.current = setTimeout(() => {
      if (copyReqRef.current !== reqId) return;
      copyTimerRef.current = null;
      setCopyState("idle");
    }, 2000);
  }

  return (
    <div>
      <h4>Where they hit <small>{attackRounds} attack {attackRounds === 1 ? "round" : "rounds"}</small></h4>
      {plants.length === 0 && (
        <p className="muted">
          {attackRounds < 12
            ? `Need ≥12 attack rounds to compute plant-site distribution and tells (${attackRounds} recorded).`
            : "No plant-site data recorded."}
        </p>
      )}
      {plants.map(([s, k]) => {
        const siteIdx = map.sites.findIndex((x) => x.name === s);
        const active = siteIdx >= 0 && focus?.site === siteIdx && focus.zones.length === 0;
        return (
          <KBar
            key={s}
            k={k}
            n={t.rounds ?? 0}
            label={s === "No plant" ? s : `${s} Site`}
            active={active}
            onClick={siteIdx >= 0 ? () => onFocus({ zones: [], site: siteIdx }) : undefined}
          />
        );
      })}
      <div className="panel-head-row">
        <h4>Tells <small>early cue (first 15 s) → plant site</small></h4>
        {visibleTells.length > 0 && (
          <button type="button" className="chip copy-tells-btn" onClick={handleCopyTells}>
            {copyState === "copied" ? "Copied!" : copyState === "failed" ? "Copy failed" : "Copy IGL callouts"}
          </button>
        )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copyState === "copied"
          ? `Copied ${visibleTells.length} IGL ${visibleTells.length === 1 ? "callout" : "callouts"} to clipboard.`
          : copyState === "failed"
            ? "Failed to copy IGL callouts."
            : ""}
      </span>
      {map.sites.length > 0 && allTells.length > 0 && (
        <div className="tell-site-filter" role="group" aria-label="Filter tells by target site">
          <button
            type="button"
            className={activeSite == null ? "chip on" : "chip"}
            aria-pressed={activeSite == null}
            onClick={() => onSiteFilter?.(null)}
          >
            All <small>{allTells.length}</small>
          </button>
          {map.sites.map((s, idx) => {
            const count = filterTellsBySite(allTells, idx).length;
            const active = activeSite === idx;
            return (
              <button
                key={s.name}
                type="button"
                className={active ? "chip on" : "chip"}
                aria-pressed={active}
                onClick={() => onSiteFilter?.(active ? null : idx)}
              >
                {s.name} <small>{count}</small>
              </button>
            );
          })}
        </div>
      )}
      {!allTells.length && (
        <p className="muted">
          {attackRounds < 12
            ? `Need ≥12 attack rounds to compute tells (${attackRounds} recorded).`
            : "No cue clears the bar here (n ≥ 6, ≥ 60%, and 1.25× the usual rate)."}
        </p>
      )}
      {allTells.length > 0 && !visibleTells.length && activeSite != null && (
        <p className="muted">No tells for {map.sites[activeSite]?.name ?? "this"} Site.</p>
      )}
      {visibleTells.map((tl, i) => {
        const liftPp = tellLiftPp(tl.k, tl.n, tl.base);
        const liftText = `${formatSignedPp(liftPp)} vs usual`;
        return (
          <div key={i} className="tell-item">
            <KBar
              k={tl.k}
              n={tl.n}
              marker={tl.base}
              markerTitle={`Usual site rate: ${Math.round(tl.base * 100)}%`}
              label={
                <>
                  {fillText(tl.text, team, mapName, ctx)}
                  {tl.n > 0 && (
                    <span className={`tell-lift${liftPp <= 0 ? " flat" : ""}`}>{liftText}</span>
                  )}
                </>
              }
              active={Boolean(focus?.zones.includes(tl.zone) && focus.site === tl.site)}
              onClick={() => onFocus({ zones: [tl.zone], site: tl.site })}
            />
            {tl.replayId && onReplay && (
              demo ? (
                <div className="tell-replay-row">
                  <button type="button" className="replay-btn" onClick={() => onReplay(tl.replayId!, fillText(tl.text, team, mapName, ctx))}>
                    Watch 2D demo replay
                  </button>
                  <span className="replay-note">synthetic preview</span>
                </div>
              ) : (
                <button type="button" className="replay-btn" onClick={() => onReplay(tl.replayId!, fillText(tl.text, team, mapName, ctx))}>
                  Watch 2D replay
                </button>
              )
            )}
          </div>
        );
      })}
      <p className="fine">Cue = an ability cast by that agent from that zone between −3 s and 15 s. Gold tick = usual site rate across all attack rounds.</p>
    </div>
  );
}

function habitLabel(h: Habit, team: TeamDoc, map: DecodedMap, ctx: NameCtx) {
  if (h.kind === "plant") return `Plant site: ${map.sites[h.top]?.name ?? "?"} Site`;
  const who = `${agentTitle(h.agent)} (${playerName(team, h.player, ctx)})`;
  if (h.kind === "placeable") return `${who}: ${h.ability} → ${map.zones[h.top]?.name ?? `Zone ${h.top}`}`;
  return `${who}: early set-up → ${map.zones[h.top]?.name ?? `Zone ${h.top}`}`;
}

interface ScatterPoint {
  map: string;
  pi: number;
  wr: number;
  wins: number;
  rounds: number;
}

function paddedBounds(vals: number[], pad: number, minSpan: number): [number, number] {
  let lo = Math.max(0, Math.floor((Math.min(...vals) - pad) / 5) * 5);
  let hi = Math.min(100, Math.ceil((Math.max(...vals) + pad) / 5) * 5);
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = Math.max(0, Math.floor(mid - minSpan / 2));
    hi = Math.min(100, lo + minSpan);
    if (hi - lo < minSpan) lo = Math.max(0, hi - minSpan);
  }
  return [lo, hi];
}

function MapPIChart({
  points, mapName, onMap,
}: {
  points: ScatterPoint[];
  mapName: string;
  onMap: (m: string) => void;
}) {
  const W = 260;
  const H = 138;
  const padL = 28;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const [xLo, xHi] = paddedBounds(points.map((p) => p.pi * 100), 5, 20);
  const [yLo, yHi] = paddedBounds(points.map((p) => p.wr * 100), 5, 25);

  const toX = (piPct: number) => padL + ((piPct - xLo) / (xHi - xLo)) * pw;
  const toY = (wrPct: number) => padT + ph - ((wrPct - yLo) / (yHi - yLo)) * ph;

  const xMid = Math.round((xLo + xHi) / 2);
  const yMid = Math.round((yLo + yHi) / 2);
  const show50 = yLo <= 50 && 50 <= yHi;
  const y50 = toY(50);

  const highWR = [...points].sort((a, b) => b.wr - a.wr)[0];
  const lowWR = [...points].sort((a, b) => a.wr - b.wr)[0];
  const mostPI = [...points].sort((a, b) => b.pi - a.pi)[0];
  const labeled = new Set<string>([mapName, highWR.map, lowWR.map, mostPI.map]);

  const ordered = [...points].sort((a, b) => (a.map === mapName ? 1 : b.map === mapName ? -1 : 0));

  return (
    <div className="pi-scatter">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label="Map predictability versus win rate scatter plot. Click or press Enter on a map dot to switch maps."
      >
        <rect x={padL} y={padT} width={pw} height={ph} fill="#0d1117" stroke="#1e2733" strokeWidth={0.75} />
        {[xLo, xMid, xHi].map((xv) => (
          <line key={`vx-${xv}`} x1={toX(xv)} y1={padT} x2={toX(xv)} y2={padT + ph} stroke="#1a222d" strokeWidth={0.75} />
        ))}
        {[yLo, yMid, yHi].map((yv) => (
          <line key={`hy-${yv}`} x1={padL} y1={toY(yv)} x2={padL + pw} y2={toY(yv)} stroke="#1a222d" strokeWidth={0.75} />
        ))}
        {show50 && (
          <line
            x1={padL}
            y1={y50}
            x2={padL + pw}
            y2={y50}
            stroke="#5a687c"
            strokeWidth={0.9}
            strokeDasharray="3 3"
          />
        )}
        <text x={padL + 4} y={padT + 9} fill="#5fd3b8" fontSize="7" fontWeight="600">
          Hard to read · Winning
        </text>
        <text x={padL + pw - 4} y={padT + ph - 4} fill="#e15b79" fontSize="7" fontWeight="600" textAnchor="end">
          Predictable · Losing
        </text>
        <text x={padL - 4} y={padT + 5} fill="#8794a6" fontSize="7" textAnchor="end">{yHi}%</text>
        {show50 && Math.abs(y50 - (padT + 3)) > 11 && Math.abs(y50 - (padT + ph - 2)) > 11 && (
          <text x={padL - 4} y={y50 + 2.5} fill="#9aa6b6" fontSize="7" textAnchor="end">50%</text>
        )}
        <text x={padL - 4} y={padT + ph} fill="#8794a6" fontSize="7" textAnchor="end">{yLo}%</text>
        <text x={padL} y={padT + ph + 10} fill="#8794a6" fontSize="7">{xLo}</text>
        <text x={padL + pw / 2} y={padT + ph + 18} fill="#9aa6b6" fontSize="7" textAnchor="middle">
          Predictability (PI) →
        </text>
        <text x={padL + pw} y={padT + ph + 10} fill="#8794a6" fontSize="7" textAnchor="end">{xHi}</text>
        {ordered.map((p) => {
          const cx = toX(p.pi * 100);
          const cy = toY(p.wr * 100);
          const isActive = p.map === mapName;
          const fullTitle = mapTitle(p.map);
          const short = fullTitle.slice(0, 3);
          const dotColor = p.wr >= 0.5 ? "#5fd3b8" : "#e15b79";
          const anchor = cx > padL + pw - 26 ? "end" : "start";
          const lx = anchor === "end" ? cx - 6 : cx + 6;
          const ly = cy < padT + 14 ? cy + 9 : cy > padT + ph - 10 ? cy - 5 : cy + 2.5;
          const summary = `${fullTitle} · PI ${Math.round(p.pi * 100)} · ${pct(p.wins, p.rounds)} WR (${p.wins}/${p.rounds})`;
          return (
            <g
              key={p.map}
              className="pi-dot"
              role="button"
              tabIndex={0}
              aria-label={`Switch to ${summary}`}
              onClick={() => onMap(p.map)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onMap(p.map);
                }
              }}
            >
              <title>{summary}</title>
              <circle cx={cx} cy={cy} r={8} fill="transparent" />
              <circle
                className="pi-ring"
                cx={cx}
                cy={cy}
                r={isActive ? 4.8 : 3.6}
                fill={dotColor}
                stroke={isActive ? "#ffffff" : "#0d1117"}
                strokeWidth={isActive ? 1.6 : 1}
              />
              {labeled.has(p.map) && (
                <text
                  x={lx}
                  y={ly}
                  textAnchor={anchor}
                  fill={isActive ? "#ffffff" : "#c9d2dd"}
                  fontSize="7.2"
                  fontWeight={isActive ? "700" : "500"}
                  stroke="#0d1117"
                  strokeWidth={2.5}
                  paintOrder="stroke"
                >
                  {short}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function PredictPanel({
  team, tm, map, mapName, ctx, side = "both", focus, onFocus, onMap,
}: {
  team: TeamDoc;
  tm: TeamMap;
  map: DecodedMap;
  mapName: string;
  ctx: NameCtx;
  side?: Side | "both";
  focus?: { zones: number[]; site: number | null } | null;
  onFocus: (f: { zones: number[]; site: number | null }) => void;
  onMap: (m: string) => void;
}) {
  const sides: Side[] = ["defender", "attacker"];
  const habitSides: Side[] = side !== "both" ? [side] : sides;
  const habitRows = habitSides
    .flatMap((s) => (tm.pi[s]?.channels ?? []).map((h, i) => ({ s, h, i })))
    .sort((a, b) => {
      const ra = a.h.n > 0 ? a.h.k / a.h.n : 0;
      const rb = b.h.n > 0 ? b.h.k / b.h.n : 0;
      return rb - ra || b.h.n - a.h.n;
    })
    .slice(0, side === "both" ? 8 : 6);
  const canCopyPi = Boolean(tm.pi.defender || tm.pi.attacker || habitRows.length > 0);
  const [piCopyState, setPiCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const piCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const piCopyReqRef = useRef(0);

  useEffect(() => {
    piCopyReqRef.current += 1;
    if (piCopyTimerRef.current != null) {
      clearTimeout(piCopyTimerRef.current);
      piCopyTimerRef.current = null;
    }
    setPiCopyState("idle");
  }, [team.id, mapName, side, Boolean(ctx.demo)]);

  useEffect(() => () => {
    piCopyReqRef.current += 1;
    if (piCopyTimerRef.current != null) clearTimeout(piCopyTimerRef.current);
  }, []);

  async function handleCopyPi() {
    const reqId = ++piCopyReqRef.current;
    if (piCopyTimerRef.current != null) {
      clearTimeout(piCopyTimerRef.current);
      piCopyTimerRef.current = null;
    }
    const headerLabel = `${teamName(team, ctx)} · ${mapTitle(mapName)}${
      side !== "both" && habitRows.length > 0 ? ` · ${sideWord(side)} habits` : ""
    }${side === "both" && habitRows.length > 6 ? " (top 6 habits)" : ""}`;
    const text = buildPredictBrief({
      headerLabel,
      defPi: tm.pi.defender ?? null,
      atkPi: tm.pi.attacker ?? null,
      habits: habitRows.slice(0, 6).map(({ s, h }) => ({
        sideLabel: sideWord(s),
        label: habitLabel(h, team, map, ctx),
        k: h.k,
        n: h.n,
      })),
    });
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(text);
      if (piCopyReqRef.current !== reqId) return;
      setPiCopyState("copied");
    } catch {
      if (piCopyReqRef.current !== reqId) return;
      setPiCopyState("failed");
    }
    piCopyTimerRef.current = setTimeout(() => {
      if (piCopyReqRef.current !== reqId) return;
      piCopyTimerRef.current = null;
      setPiCopyState("idle");
    }, 2000);
  }

  return (
    <div>
      <div className="pi-row">
        {sides.map((s) => {
          const p = tm.pi[s];
          return (
            <div key={s} className="pi">
              <div className="pi-side">{sideWord(s)}</div>
              {p ? (
                <>
                  <div className="pi-value">{Math.round(p.value * 100)}</div>
                  <div className="pi-scale">
                    <div className="pi-track" />
                    {p.percentile != null && <div className="pi-marker" style={{ left: `${p.percentile * 100}%` }} />}
                  </div>
                  <div className="pi-note">
                    {p.percentile != null && p.of != null
                      ? p.percentile >= 0.5
                        ? `more predictable than ${Math.floor(p.percentile * 100)}% of ${p.of} profiles`
                        : `less predictable than ${Math.floor((1 - p.percentile) * 100)}% of ${p.of} profiles`
                      : ""}
                    <br />n = {p.rounds} rounds · {p.channels.length} habits
                  </div>
                </>
              ) : (
                <div className="muted">Too few rounds</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="panel-head-row">
        <h4>
          Habits on {mapTitle(mapName)}{" "}
          <small>most repeated first{side !== "both" ? ` · ${sideWord(side).toLowerCase()}` : ""}</small>
        </h4>
        {canCopyPi && (
          <button type="button" className="chip copy-tells-btn" onClick={handleCopyPi}>
            {piCopyState === "copied" ? "Copied!" : piCopyState === "failed" ? "Copy failed" : "Copy PI brief"}
          </button>
        )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {piCopyState === "copied"
          ? "Copied predictability brief to clipboard."
          : piCopyState === "failed"
            ? "Failed to copy predictability brief."
            : ""}
      </span>
      {habitRows.length === 0 ? (
        <p className="muted">Not enough rounds on this side to list repeated habits.</p>
      ) : (
        habitRows.map(({ s, h, i }) => {
          const active =
            h.kind === "plant"
              ? focus?.zones.length === 0 && focus?.site === h.top
              : Boolean(focus?.site == null && focus?.zones.includes(h.top));
          return (
            <KBar
              key={`${s}${i}`}
              k={h.k}
              n={h.n}
              active={active}
              label={<><span className="side-tag">{sideWord(s)}</span> {habitLabel(h, team, map, ctx)}</>}
              onClick={() => onFocus(h.kind === "plant" ? { zones: [], site: h.top } : { zones: [h.top], site: null })}
            />
          );
        })
      )}
      <h4>Across maps</h4>
      {(() => {
        const pts: ScatterPoint[] = [];
        for (const [m, d] of Object.entries(team.maps)) {
          const def = d.pi.defender?.value;
          const atk = d.pi.attacker?.value;
          const pi = def != null && atk != null ? (def + atk) / 2 : def ?? atk ?? null;
          const r = d.evidence.all.rounds;
          const w = d.evidence.all.wins;
          if (pi != null && w != null && r > 0) pts.push({ map: m, pi, wr: w / r, wins: w, rounds: r });
        }
        return pts.length >= 2 ? <MapPIChart points={pts} mapName={mapName} onMap={onMap} /> : null;
      })()}
      <table className="mini">
        <thead><tr><th>Map</th><th>Defence</th><th>Attack</th><th>WR</th><th>Rounds</th></tr></thead>
        <tbody>
          {Object.entries(team.maps)
            .sort((a, b) => b[1].evidence.all.rounds - a[1].evidence.all.rounds)
            .map(([m, d]) => (
              <tr key={m} className={m === mapName ? "on" : ""} onClick={() => onMap(m)}>
                <td>
                  <button type="button" className="table-link" onClick={(e) => { e.stopPropagation(); onMap(m); }} aria-current={m === mapName ? "true" : undefined}>
                    {mapTitle(m)}
                  </button>
                </td>
                <td>{d.pi.defender ? Math.round(d.pi.defender.value * 100) : "–"}</td>
                <td>{d.pi.attacker ? Math.round(d.pi.attacker.value * 100) : "–"}</td>
                <td>{d.evidence.all.wins != null ? pct(d.evidence.all.wins, d.evidence.all.rounds) : "–"}</td>
                <td>{d.evidence.all.rounds}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="fine">
        Predictability = 1 − the average normalised entropy of a team’s habits (each player’s early set-up zone, each
        placeable’s landing zone, plant site), weighted by sample size. 100 = they do the same thing every round.
      </p>
    </div>
  );
}
