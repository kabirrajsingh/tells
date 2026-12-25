"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, playerName, sideWord } from "@/lib/format";
import { KILL_COLOUR, WINDOW_COLOURS } from "@/lib/style";
import type { Card, DecodedMap, Evidence, Habit, IndexDoc, PlacementRow, Side, TeamDoc, TeamMap } from "@/lib/types";

/** k of n with a proportion bar. The count is always printed: no stat without its sample size. */
export function KBar({ k, n, label, onClick, active }: { k: number; n: number; label?: React.ReactNode; onClick?: () => void; active?: boolean }) {
  const p = n ? k / n : 0;
  const body = (
    <>
      {label && <div className="kbar-label">{label}</div>}
      <div className="kbar-row">
        <div className="kbar-track"><div className="kbar-fill" style={{ width: `${Math.max(p * 100, 1.5)}%` }} /></div>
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
        {shown.slice(0, 16).map((c, i) => (
        <div key={i} className={`card t-${c.type}`}>
          <button type="button" className="card-body-btn" onClick={() => onPick(c)}>
            <div className="card-head">
              <span className="card-type">{CARD_LABEL[c.type]}</span>
              <span className="card-side">{sideWord(c.side)}</span>
            </div>
            <p>{fillText(c.text, team, mapName, ctx)}</p>
            <div className="card-ev">
              <div className="kbar-track"><div className="kbar-fill" style={{ width: `${c.n ? (100 * c.k) / c.n : 0}%` }} /></div>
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
      ))}
      </div>
    </>
  );
}

export function UtilityPanel({
  index, placements, map, evidence, activeZones, onZone,
}: {
  index: IndexDoc;
  placements: PlacementRow[];
  map: DecodedMap;
  evidence: Evidence | null;
  activeZones?: number[];
  onZone: (z: number) => void;
}) {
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
  const n = evidence?.rounds ?? overallRounds.size;
  const byAb = index.placeables.map((pl, i) => ({ pl, k: placements.filter((p) => p[0] === i).length }));
  return (
    <div>
      <h4>Where it lands <small>rounds with ≥1 landing in the zone</small></h4>
      {overallRounds.size > 0 && (
        <p className="muted" style={{ fontSize: 12, margin: "-2px 0 8px", fontVariantNumeric: "tabular-nums" }}>
          Filtered sample: {pct(overallWins, overallRounds.size)} WR ({overallWins}/{overallRounds.size} rounds)
        </p>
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
      <h4>By ability</h4>
      <ul className="plain">
        {byAb.filter((a) => a.k).map(({ pl, k }) => (
          <li key={pl.id}>
            {pl.label} ({pl.agent}): <b>{k}</b>{" "}
            <small>{pl.kind === "thrown" ? "throw model" : pl.kind === "wall" ? "wall ray" : "floor ray"}</small>
          </li>
        ))}
      </ul>
      <p className="fine">
        Placeables use aim-ray marching (trapwires capped at 8 m, floor items capped at 8–10 m); thrown utility uses a
        5-fold CV ridge throw model fitted to damage ground truth. See <Link href="/method">How it works</Link>.
      </p>
    </div>
  );
}

export function OperatorPanel({
  tm, team, map, side, ctx, activeZones, onZone,
}: {
  tm: TeamMap;
  team: TeamDoc;
  map: DecodedMap;
  side: Side;
  ctx: NameCtx;
  activeZones?: number[];
  onZone?: (z: number) => void;
}) {
  const op = tm.op.sides[side];
  if (!op) return <p className="muted">No {sideWord(side).toLowerCase()} rounds on this map.</p>;
  const buys = ["full", "half", "eco"].filter((b) => op.byBuy[b]);
  return (
    <div>
      <h4>Buys an Operator <small>{sideWord(side).toLowerCase()}, by team buy</small></h4>
      {buys.map((b) => (
        <KBar key={b} k={op.byBuy[b].op} n={op.byBuy[b].rounds} label={`${b === "full" ? "Full buy" : b === "half" ? "Half / force" : "Eco"} rounds`} />
      ))}
      <h4>Who holds it <small>{op.opRounds} Operator rounds</small></h4>
      {op.holders.map((h) => (
        <KBar key={h.player} k={h.rounds} n={op.opRounds} label={playerName(team, h.player, ctx)} />
      ))}
      <h4>Where it is <small>first sighting in each window</small></h4>
      <div className="legend">
        <span><i className="dot" style={{ background: WINDOW_COLOURS[0] }} />0–20 s</span>
        <span><i className="dot" style={{ background: WINDOW_COLOURS[1] }} />20–40 s</span>
        <span><i className="dot" style={{ background: "#9aa6b6" }} />filled = aggressive</span>
        <span><i className="ring" />ring = passive</span>
        <span><i className="cross" style={{ color: KILL_COLOUR }}>×</i>Operator kill</span>
      </div>
      {op.windows.map((w, wi) => (
        <div key={w.window} className="window">
          <div className="window-head" style={{ borderColor: WINDOW_COLOURS[wi] }}>
            {w.window} · seen in {w.rounds} rounds · aggressive {pct(w.aggressive, w.rounds)}
          </div>
          {w.zones.slice(0, 3).map((z) => (
            <KBar
              key={z.zone}
              k={z.k}
              n={w.rounds}
              label={map.zones[z.zone]?.name}
              active={activeZones?.includes(z.zone)}
              onClick={onZone ? () => onZone(z.zone) : undefined}
            />
          ))}
        </div>
      ))}
      <h4>Opening duels</h4>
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
  tm, team, map, mapName, ctx, demo, focus, onFocus, onReplay,
}: {
  tm: TeamMap;
  team: TeamDoc;
  map: DecodedMap;
  mapName: string;
  ctx: NameCtx;
  demo: boolean;
  focus?: { zones: number[]; site: number | null } | null;
  onFocus: (f: { zones: number[]; site: number | null }) => void;
  onReplay?: (replayId: string, title: string) => void;
}) {
  const t = tm.tells;
  const plants = Object.entries(t.plants ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div>
      <h4>Where they hit <small>{t.rounds ?? 0} attack rounds</small></h4>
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
            onClick={() => onFocus({ zones: [], site: siteIdx })}
          />
        );
      })}
      <h4>Tells <small>early cue (first 15 s) → plant site</small></h4>
      {!t.tells?.length && <p className="muted">No cue clears the bar here (n ≥ 6, ≥ 60%, and 1.25× the usual rate).</p>}
      {t.tells?.map((tl, i) => (
        <div key={i} className="tell-item">
          <KBar
            k={tl.k}
            n={tl.n}
            label={fillText(tl.text, team, mapName, ctx)}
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
      ))}
      <p className="fine">Cue = an ability cast by that agent from that zone between −3 s and 15 s. “Usually” is the site’s share of all attack rounds.</p>
    </div>
  );
}

function habitLabel(h: Habit, team: TeamDoc, map: DecodedMap, ctx: NameCtx) {
  if (h.kind === "plant") return `Plant site: ${map.sites[h.top]?.name ?? "?"} Site`;
  const who = `${agentTitle(h.agent)} (${playerName(team, h.player, ctx)})`;
  if (h.kind === "placeable") return `${who}: ${h.ability} → ${map.zones[h.top]?.name}`;
  return `${who}: early set-up → ${map.zones[h.top]?.name}`;
}

export function PredictPanel({
  team, tm, map, mapName, ctx, focus, onFocus, onMap,
}: {
  team: TeamDoc;
  tm: TeamMap;
  map: DecodedMap;
  mapName: string;
  ctx: NameCtx;
  focus?: { zones: number[]; site: number | null } | null;
  onFocus: (f: { zones: number[]; site: number | null }) => void;
  onMap: (m: string) => void;
}) {
  const sides: Side[] = ["defender", "attacker"];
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
                    {p.percentile != null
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
      <h4>Habits on {mapTitle(mapName)} <small>most repeated first</small></h4>
      {sides.flatMap((s) =>
        (tm.pi[s]?.channels ?? [])
          .slice()
          .sort((a, b) => b.k / b.n - a.k / a.n)
          .slice(0, 6)
          .map((h, i) => {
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
          }),
      )}
      <h4>Across maps</h4>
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
