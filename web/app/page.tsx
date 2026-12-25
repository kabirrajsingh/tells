"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import MapCanvas, { type Mark } from "@/components/MapCanvas";
import { Cards, OperatorPanel, PredictPanel, TellsPanel, UtilityPanel } from "@/components/Panels";
import PrepDossier from "@/components/PrepDossier";
import RoundReplay from "@/components/RoundReplay";
import { loadIndex, loadMap, loadTeam } from "@/lib/data";
import { buildSyntheticDemoReplay } from "@/lib/demoReplay";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, teamAliases, teamName } from "@/lib/format";
import { buildHeat } from "@/lib/heat";
import { ABILITY_COLOURS, ABILITY_SHAPES, HEAT_RGB, KILL_COLOUR, WINDOW_COLOURS } from "@/lib/style";
import type { Card, DecodedMap, IndexDoc, Side, TeamDoc } from "@/lib/types";

const WINDOWS = [
  { id: "buy", label: "Buy phase", lo: -999, hi: 0 },
  { id: "0-20", label: "0–20 s", lo: 0, hi: 20 },
  { id: "20-40", label: "20–40 s", lo: 20, hi: 40 },
  { id: "40+", label: "40 s +", lo: 40, hi: 999 },
];
type Tab = "utility" | "operator" | "tells" | "predict" | "prep";
type SideSel = Side | "both";
type UtilCat = "placeable" | "thrown";

export default function Home() {
  const [index, setIndex] = useState<IndexDoc | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamDoc | null>(null);
  const [mapName, setMapName] = useState<string | null>(null);
  const [map, setMap] = useState<DecodedMap | null>(null);
  const [tab, setTab] = useState<Tab>("utility");
  const [side, setSide] = useState<SideSel>("defender");
  const [utilCat, setUtilCat] = useState<UtilCat>("placeable");
  const [abilities, setAbilities] = useState<Set<number>>(new Set());
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [patchFilter, setPatchFilter] = useState<string>("all");
  const [compFilter, setCompFilter] = useState<string>("all");
  const [windows, setWindows] = useState<Set<string>>(new Set(["buy", "0-20", "20-40"]));
  const [player, setPlayer] = useState<number>(-1);
  const [showRays, setShowRays] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const [demo, setDemo] = useState(false);
  const [focus, setFocus] = useState<{ zones: number[]; site: number | null } | null>(null);
  const [activeReplay, setActiveReplay] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadIndex()
      .then((ix) => {
        setIndex(ix);
        const defAb = new Set<number>();
        ix.placeables.forEach((p, i) => {
          if (p.category === "placeable") defAb.add(i);
        });
        setAbilities(defAb);
        const params = new URLSearchParams(window.location.search);
        setDemo(params.get("demo") === "1");
        const tabP = params.get("tab");
        if (tabP === "utility" || tabP === "operator" || tabP === "tells" || tabP === "predict" || tabP === "prep") {
          setTab(tabP);
        }
        const sideP = params.get("side");
        if (sideP === "attacker" || sideP === "defender" || sideP === "both") setSide(sideP);
        if (params.get("map")) setMapName(params.get("map"));
        const want = params.get("team");
        const opp = ix.teams.filter((t) => t.c9gcOpponent);
        const byRounds = (t: { maps: Record<string, number> }) => Object.values(t.maps).reduce((a, b) => a + b, 0);
        const def = [...opp].sort((a, b) => byRounds(b) - byRounds(a))[0] ?? ix.teams[0];
        setTeamId(want && ix.teams.some((t) => t.id === want) ? want : def.id);
      })
      .catch(() => setError("No data yet. Run the pipeline (see README) to generate web/public/data."));
  }, []);

  useEffect(() => {
    if (!teamId) return;
    setTeam(null);
    loadTeam(teamId).then((t) => {
      setTeam(t);
      const maps = Object.entries(t.maps).sort((a, b) => b[1].evidence.all.rounds - a[1].evidence.all.rounds);
      setMapName((cur) => (cur && t.maps[cur] ? cur : maps[0]?.[0] ?? null));
      setPlayer(-1);
      setAgentFilter("all");
      setPatchFilter("all");
      setCompFilter("all");
      setFocus(null);
      setActiveReplay(null);
    });
  }, [teamId]);

  useEffect(() => {
    if (!mapName) return;
    loadMap(mapName).then(setMap);
    setFocus(null);
    setPatchFilter("all");
    setCompFilter("all");
    setActiveReplay(null);
  }, [mapName]);

  const ctx: NameCtx = useMemo(
    () => ({ demo, aliases: index ? teamAliases(index) : new Map() }),
    [demo, index],
  );

  const tm = team && mapName ? team.maps[mapName] : null;

  const availableAgents = useMemo(() => {
    if (!index) return [];
    const s = new Set<string>();
    index.placeables.forEach((p) => {
      if (p.category === utilCat) s.add(p.agent);
    });
    return [...s].sort();
  }, [index, utilCat]);

  const filtered = useMemo(() => {
    if (!tm || !index) return [];
    const wins = WINDOWS.filter((w) => windows.has(w.id));
    const patches = tm.patches ?? [];
    const wantPatchIdx = patchFilter === "all" ? -1 : patches.indexOf(patchFilter);
    const comps = tm.comps ?? [];
    const wantCompIdx = compFilter === "all" ? -1 : comps.indexOf(compFilter);
    return tm.placements.filter((p) => {
      const pl = index.placeables[p[0]];
      if (!pl || pl.category !== utilCat) return false;
      if (!abilities.has(p[0])) return false;
      if (agentFilter !== "all" && pl.agent !== agentFilter) return false;
      if (wantPatchIdx >= 0 && p[13] !== wantPatchIdx) return false;
      if (wantCompIdx >= 0 && p[14] !== wantCompIdx) return false;
      if (side !== "both" && p[1] !== (side === "attacker" ? 0 : 1)) return false;
      if (player >= 0 && p[3] !== player) return false;
      return wins.some((w) => p[2] >= w.lo && p[2] < w.hi);
    });
  }, [tm, index, utilCat, abilities, agentFilter, patchFilter, compFilter, side, player, windows]);

  function switchCategory(cat: UtilCat) {
    setUtilCat(cat);
    setAgentFilter("all");
    if (!index) return;
    const next = new Set<number>();
    index.placeables.forEach((p, i) => {
      if (p.category === cat) next.add(i);
    });
    setAbilities(next);
  }

  const { marks, heat } = useMemo(() => {
    if (!tm || !map || !team || !index) return { marks: [] as Mark[], heat: null };
    if (tab === "utility") {
      const marks: Mark[] = filtered.map((p) => {
        const pl = index.placeables[p[0]];
        const patchLabel = p[13] != null && tm.patches?.[p[13]] ? ` · Patch ${tm.patches[p[13]]}` : "";
        return {
          x: p[4], y: p[5], x2: p[6], y2: p[7], ax: p[9], ay: p[10],
          color: ABILITY_COLOURS[p[0]], shape: ABILITY_SHAPES[p[0]], r: pl.kind === "thrown" ? 2.6 : 3,
          tip: `${pl.label} (${pl.agent}) · ${p[1] ? "defence" : "attack"}${patchLabel}\n` +
            `${p[2] < 0 ? "Buy phase" : `${p[2].toFixed(0)} s`} · ${map.zones[p[8]]?.name ?? ""}\n` +
            `${team.players[p[3]] ? (demo ? `Player ${p[3] + 1}` : team.players[p[3]].name) : ""} · round ${p[12] ? "won" : "lost"}`,
        };
      });
      const heat = buildHeat(filtered.map((p) => [p[4], p[5]]), map, HEAT_RGB);
      return { marks, heat };
    }
    if (tab === "operator") {
      const s: Side = side === "both" ? "defender" : side;
      const op = tm.op.sides[s];
      if (!op) return { marks: [], heat: null };
      const marks: Mark[] = [];
      op.windows.forEach((w, wi) =>
        w.points.forEach(([x, y, aggr]) =>
          marks.push({
            x, y, color: WINDOW_COLOURS[wi], shape: aggr ? "dot" : "ring", r: 4,
            tip: `Operator holder at ${w.window}\n${aggr ? "Aggressive (further forward than 75% of players)" : "Passive"}`,
          }),
        ),
      );
      op.kills.forEach(([x, y, t]) =>
        marks.push({ x, y, color: KILL_COLOUR, shape: "cross", r: 4, tip: `Operator kill at ${t.toFixed(0)} s` }),
      );
      return { marks, heat: null };
    }
    if (tab === "tells") {
      const marks: Mark[] = (tm.tells.tells ?? []).map((tl) => {
        const z = map.zones[tl.zone];
        const st = map.sites[tl.site];
        return {
          x: z.x, y: z.y, x2: st?.x, y2: st?.y, color: "#e76624", shape: "dot" as const, r: 5,
          tip: `${fillText(tl.text, team, mapName!, ctx)}\n${tl.k}/${tl.n} rounds`,
        };
      });
      return { marks, heat: null };
    }
    if (tab === "predict") {
      const sides: Side[] = side === "both" ? ["defender", "attacker"] : [side];
      const marks: Mark[] = [];
      for (const s of sides) {
        for (const h of tm.pi[s]?.channels ?? []) {
          const at = h.kind === "plant" ? map.sites[h.top] : map.zones[h.top];
          if (!at) continue;
          marks.push({
            x: at.x, y: at.y, color: s === "defender" ? "#338ced" : "#e76624", shape: "ring",
            r: 4 + 14 * (h.k / h.n),
            tip: `${s === "defender" ? "Defence" : "Attack"} habit: ${h.kind === "plant" ? "plant site" : `${agentTitle(h.agent)} ${h.kind === "placeable" ? h.ability : "early set-up"}`}\n` +
              `${h.k}/${h.n} rounds at ${h.kind === "plant" ? `${at.name} Site` : at.name}`,
          });
        }
      }
      return { marks, heat: null };
    }
    return { marks: [], heat: null };
  }, [tab, tm, map, filtered, side, team, index, demo, ctx, mapName]);

  function onCard(c: Card) {
    if (c.type === "tell") setTab("tells");
    else if (c.type.startsWith("op_")) setTab("operator");
    else if (c.type === "predictability" || c.type === "self_scout") setTab("predict");
    else setTab("utility");
    setSide(c.side);
    if (c.ability && index) {
      const i = index.placeables.findIndex((p) => p.id === c.ability);
      if (i >= 0) {
        setUtilCat(index.placeables[i].category);
        setAbilities(new Set([i]));
        setAgentFilter("all");
      }
    }
    setFocus({ zones: c.zone != null ? [c.zone] : [], site: c.site ?? null });
  }

  function onPrepSelect(m: string, c?: Card) {
    setMapName(m);
    if (c) onCard(c);
    else setTab("utility");
  }

  const activeReplayClips = useMemo(() => {
    if (!activeReplay || !tm || !map) return null;
    if (!demo) return tm.tells.replays?.[activeReplay.id] ?? null;
    const matched = tm.tells.tells?.find((tl) => tl.replayId === activeReplay.id) ?? tm.tells.tells?.[0];
    const spec = matched
      ? { agent: matched.agent, ability: matched.ability, zone: matched.zone, site: matched.site }
      : { agent: "omen", ability: "dark cover", zone: 0, site: 0 };
    return buildSyntheticDemoReplay(map, spec);
  }, [activeReplay, demo, map, tm]);

  if (error) return <main className="empty">{error}</main>;
  if (!index || !teamId) return <main className="empty">Loading TELLS…</main>;

  const teamRef = index.teams.find((t) => t.id === teamId)!;
  const ev = tm ? tm.evidence[side === "both" ? "all" : side] : null;
  const cards = tm ? tm.cards.filter((c) => side === "both" || c.side === side || tab === "predict") : [];

  const groups: [string, typeof index.teams][] = [
    ["Cloud9 (self-scout)", index.teams.filter((t) => t.isC9)],
    ["Cloud9 GC opponents", index.teams.filter((t) => !t.isC9 && t.c9gcOpponent)],
    ["Game Changers", index.teams.filter((t) => !t.isC9 && !t.c9gcOpponent && t.gc)],
    ["VCT", index.teams.filter((t) => !t.isC9 && !t.c9gcOpponent && !t.gc)],
  ];

  const visiblePlaceables = index.placeables
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.category === utilCat && (agentFilter === "all" || p.agent === agentFilter));

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          <span className="logo">TELLS</span>
          <span className="tag">See the habit before the round starts.</span>
        </div>
        <div className="dataset">
          {index.dataset.matches} matches · {index.dataset.rounds.toLocaleString()} rounds ·{" "}
          {index.dataset.placements.toLocaleString()} landings modeled
        </div>
        <div className="top-actions">
          <label className="toggle" title="Hide non-Cloud9 team and player names (for public video and screenshots)">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} /> Demo names
          </label>
          <Link href="/label" className="link">Callouts</Link>
          <Link href="/method" className="link">How it works</Link>
        </div>
      </header>

      <aside className="filters no-print">
        <section>
          <h3>Team</h3>
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {groups.map(([label, ts]) =>
              ts.length ? (
                <optgroup key={label} label={label}>
                  {ts.map((t) => (
                    <option key={t.id} value={t.id}>
                      {teamName(t, ctx)} ({Object.values(t.maps).reduce((a, b) => a + b, 0)} rds)
                    </option>
                  ))}
                </optgroup>
              ) : null,
            )}
          </select>
          {teamRef.isC9 && <div className="badge c9">Self-scout: this is Cloud9</div>}
          {teamRef.lowRateShare > 0 && (
            <div className="badge warn" title="VCT Americas 2025 positions were sampled once per second">
              {Math.round(teamRef.lowRateShare * 100)}% of maps are 1 Hz data: lower precision
            </div>
          )}
        </section>
        {team && tab !== "prep" && (
          <section>
            <h3>Map</h3>
            <div className="chips">
              {Object.entries(team.maps)
                .sort((a, b) => b[1].evidence.all.rounds - a[1].evidence.all.rounds)
                .map(([m, d]) => (
                  <button key={m} className={m === mapName ? "chip on" : "chip"} onClick={() => setMapName(m)}>
                    {mapTitle(m)} <small>{d.evidence.all.rounds}</small>
                  </button>
                ))}
            </div>
          </section>
        )}
        {tab !== "prep" && (
          <section>
            <h3>Side</h3>
            <div className="seg">
              {(["defender", "attacker", "both"] as SideSel[]).map((s) => (
                <button key={s} className={side === s ? "on" : ""} onClick={() => setSide(s)}>
                  {s === "both" ? "Both" : s === "attacker" ? "Attack" : "Defence"}
                </button>
              ))}
            </div>
          </section>
        )}
        {tab === "utility" && (
          <>
            <section>
              <h3>Utility category</h3>
              <div className="seg">
                <button className={utilCat === "placeable" ? "on" : ""} onClick={() => switchCategory("placeable")}>
                  Sentinel (8)
                </button>
                <button className={utilCat === "thrown" ? "on" : ""} onClick={() => switchCategory("thrown")}>
                  Thrown (7)
                </button>
              </div>
            </section>
            <section>
              <h3>Agent</h3>
              <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
                <option value="all">All agents</option>
                {availableAgents.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </section>
            <section>
              <h3>Abilities</h3>
              {visiblePlaceables.map(({ p, i }) => (
                <label key={p.id} className="check">
                  <input
                    type="checkbox"
                    checked={abilities.has(i)}
                    onChange={() => {
                      const n = new Set(abilities);
                      if (n.has(i)) n.delete(i);
                      else n.add(i);
                      setAbilities(n);
                    }}
                  />
                  <span className={`swatch shape-${ABILITY_SHAPES[i]}`} style={{ background: ABILITY_COLOURS[i], borderColor: ABILITY_COLOURS[i] }} />
                  {p.label} <small>{p.agent}</small>
                </label>
              ))}
            </section>
            <section>
              <h3>Round time</h3>
              <div className="chips">
                {WINDOWS.map((w) => (
                  <button
                    key={w.id}
                    className={windows.has(w.id) ? "chip on" : "chip"}
                    onClick={() => {
                      const n = new Set(windows);
                      if (n.has(w.id)) n.delete(w.id);
                      else n.add(w.id);
                      setWindows(n);
                    }}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </section>
            {tm && (tm.patches?.length ?? 0) > 1 && (
              <section>
                <h3>Patch</h3>
                <select value={patchFilter} onChange={(e) => setPatchFilter(e.target.value)}>
                  <option value="all">All patches ({tm.patches!.length})</option>
                  {tm.patches!.map((pt) => (
                    <option key={pt} value={pt}>Patch {pt}</option>
                  ))}
                </select>
              </section>
            )}
            {tm && (tm.comps?.length ?? 0) > 1 && (
              <section>
                <h3>Composition</h3>
                <select value={compFilter} onChange={(e) => setCompFilter(e.target.value)}>
                  <option value="all">All comps ({tm.comps!.length})</option>
                  {tm.comps!.map((cp) => (
                    <option key={cp} value={cp}>{cp}</option>
                  ))}
                </select>
              </section>
            )}
            {team && (
              <section>
                <h3>Player</h3>
                <select value={player} onChange={(e) => setPlayer(Number(e.target.value))}>
                  <option value={-1}>All players</option>
                  {team.players.slice(0, 10).map((p, i) => (
                    <option key={i} value={i}>
                      {demo ? `Player ${i + 1}` : p.name} · {p.agents.slice(0, 3).map(agentTitle).join(", ")}
                    </option>
                  ))}
                </select>
              </section>
            )}
          </>
        )}
        {tab !== "prep" && (
          <section>
            <h3>Layers</h3>
            {tab === "utility" && <label className="check"><input type="checkbox" checked={showRays} onChange={(e) => setShowRays(e.target.checked)} /> Aim rays (cast → landing)</label>}
            <label className="check"><input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} /> Zone names</label>
          </section>
        )}
      </aside>

      <main className="centre">
        <nav className="tabs no-print">
          {([
            ["utility", "Utility placement"],
            ["operator", "Operator profile"],
            ["tells", "Tells"],
            ["predict", teamRef.isC9 ? "Self-scout & predictability" : "Predictability"],
            ["prep", "Match Prep"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        {!team ? (
          <div className="empty">Loading…</div>
        ) : tab === "prep" ? (
          <PrepDossier team={team} ctx={ctx} onSelectMap={onPrepSelect} />
        ) : !tm || !map ? (
          <div className="empty">Loading…</div>
        ) : (
          <>
            <div className="evidence">
              <strong>{teamName(team, ctx)}</strong> on <strong>{mapTitle(mapName!)}</strong>
              {ev && (
                <span>
                  {" "}· {ev.rounds} {side === "both" ? "" : side === "attacker" ? "attack " : "defence "}rounds
                  {ev.wins != null ? ` (${pct(ev.wins, ev.rounds)} WR)` : ""} · {ev.games} maps · {ev.matches} matches analysed
                </span>
              )}
              {tab === "utility" && (
                <span className="n">
                  n = {filtered.length} landings in {new Set(filtered.map((p) => p[11])).size} rounds
                  {ev ? ` (${pct(new Set(filtered.map((p) => p[11])).size, ev.rounds)} of rounds)` : ""}
                </span>
              )}
            </div>
            <div className="stage">
              <MapCanvas
                map={map}
                marks={marks}
                heat={heat}
                showRays={showRays}
                showZones={showZones}
                highlightZones={focus?.zones ?? []}
                highlightSite={focus?.site ?? null}
              />
              <div className="panel">
                {tab === "utility" && (
                  <UtilityPanel index={index} placements={filtered} map={map} evidence={ev} onZone={(z) => setFocus({ zones: [z], site: null })} />
                )}
                {tab === "operator" && (
                  <OperatorPanel tm={tm} team={team} map={map} side={side === "both" ? "defender" : side} ctx={ctx} />
                )}
                {tab === "tells" && (
                  <TellsPanel
                    tm={tm} team={team} map={map} mapName={mapName!} ctx={ctx} demo={demo}
                    onFocus={setFocus}
                    onReplay={(id, title) => setActiveReplay({ id, title })}
                  />
                )}
                {tab === "predict" && (
                  <PredictPanel team={team} tm={tm} map={map} mapName={mapName!} ctx={ctx} onFocus={setFocus} onMap={setMapName} />
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {tab !== "prep" && (
        <aside className="cards no-print">
          <h3>Insight cards <small>ranked by strength of evidence</small></h3>
          {team && tm && mapName ? (
            <Cards
              cards={cards} team={team} mapName={mapName} ctx={ctx} demo={demo}
              onPick={onCard}
              onReplay={(id, title) => setActiveReplay({ id, title })}
            />
          ) : null}
        </aside>
      )}

      {activeReplayClips && map && activeReplay && (
        <RoundReplay
          map={map}
          clips={activeReplayClips}
          title={activeReplay.title}
          demoNote={demo ? "Synthetic demo preview · judge login unlocks real match replays" : undefined}
          onClose={() => setActiveReplay(null)}
        />
      )}
    </div>
  );
}
