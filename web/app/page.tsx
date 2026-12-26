"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import MapCanvas, { type Mark } from "@/components/MapCanvas";
import { Cards, OperatorPanel, PredictPanel, TellsPanel, UtilityPanel } from "@/components/Panels";
import PrepDossier from "@/components/PrepDossier";
import RoundReplay from "@/components/RoundReplay";
import { loadIndex, loadMap, loadTeam } from "@/lib/data";
import { buildSyntheticDemoReplay } from "@/lib/demoReplay";
import { buildMapExportFilename } from "@/lib/exportMap";
import { agentTitle, fillText, mapTitle, type NameCtx, pct, playerName, sideWord, teamAliases, teamName } from "@/lib/format";
import { buildHeat } from "@/lib/heat";
import { filterTellsBySite, formatSignedPp, tellLiftPp } from "@/lib/scouting";
import { resolveGlobalShortcut } from "@/lib/shortcuts";
import { ABILITY_COLOURS, ABILITY_SHAPES, HEAT_RGB, KILL_COLOUR, WINDOW_COLOURS } from "@/lib/style";
import type { Card, DecodedMap, IndexDoc, Side, TeamDoc } from "@/lib/types";
import { buildUrlSearch, parseUrlState, type CmpChoice, type SideSel, type Tab, type UtilCat, type VetoParam } from "@/lib/urlState";

const WINDOWS = [
  { id: "buy", label: "Buy phase", lo: -999, hi: 0 },
  { id: "0-20", label: "0–20 s", lo: 0, hi: 20 },
  { id: "20-40", label: "20–40 s", lo: 20, hi: 40 },
  { id: "40+", label: "40 s +", lo: 40, hi: 999 },
];

const byTotalRounds = (t: { maps: Record<string, number> }) => Object.values(t.maps).reduce((a, b) => a + b, 0);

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
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | "won" | "lost">("all");
  const [player, setPlayer] = useState<number>(-1);
  const [showHeat, setShowHeat] = useState(true);
  const [showPoints, setShowPoints] = useState(true);
  const [showRays, setShowRays] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const [opWin020, setOpWin020] = useState(true);
  const [opWin2040, setOpWin2040] = useState(true);
  const [opStyle, setOpStyle] = useState<"all" | "aggressive" | "passive">("all");
  const [opShowKills, setOpShowKills] = useState(true);
  const [opShowHeat, setOpShowHeat] = useState(false);
  const [demo, setDemo] = useState(false);
  const [compareChoice, setCompareChoice] = useState<CmpChoice>(undefined);
  const [vetoParam, setVetoParam] = useState<VetoParam>(null);
  const [linkStatus, setLinkStatus] = useState<"idle" | "copied" | "error">("idle");
  const [focus, setFocus] = useState<{ zones: number[]; site: number | null } | null>(null);
  const [tellSiteFilter, setTellSiteFilter] = useState<number | null>(null);
  const [activeReplay, setActiveReplay] = useState<{ id: string; title: string; initialT?: number } | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const loadError = teamError ?? mapError;
  const [ready, setReady] = useState(false);
  const wantReplayRef = useRef(false);
  const wantReplayTimeRef = useRef<number | undefined>(undefined);
  const wantZoneRef = useRef<number | null>(null);
  const mapNameRef = useRef<string | null>(null);
  const preserveFocusOnceRef = useRef(false);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const tabsNavRef = useRef<HTMLElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const shortcutsCloseBtnRef = useRef<HTMLButtonElement>(null);
  const wasShortcutsOpenRef = useRef(false);
  const selectTabRef = useRef<(next: Tab) => void>(() => {});
  const linkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkReqRef = useRef(0);

  useEffect(() => {
    mapNameRef.current = mapName;
  }, [mapName]);

  useEffect(() => {
    return () => {
      linkReqRef.current += 1;
      if (linkTimerRef.current) {
        clearTimeout(linkTimerRef.current);
        linkTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const revealActiveTab = () => {
      const nav = tabsNavRef.current;
      const btn = tabRefs.current[tab];
      if (!nav || !btn || nav.scrollWidth <= nav.clientWidth) return;
      const navRect = nav.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      if (btnRect.left < navRect.left) {
        nav.scrollLeft -= navRect.left - btnRect.left;
      } else if (btnRect.right > navRect.right) {
        nav.scrollLeft += btnRect.right - navRect.right;
      }
    };
    revealActiveTab();
    window.addEventListener("resize", revealActiveTab);
    return () => window.removeEventListener("resize", revealActiveTab);
  }, [tab, ready]);

  useEffect(() => {
    loadIndex()
      .then((ix) => {
        setIndex(ix);
        const parsed = parseUrlState(window.location.search);
        setUtilCat(parsed.utilCat);
        const defAb = new Set<number>();
        ix.placeables.forEach((p, i) => {
          if (p.category === parsed.utilCat) defAb.add(i);
        });
        setAbilities(defAb);
        if (parsed.showRays) setShowRays(true);
        setDemo(parsed.demo);
        wantReplayRef.current = parsed.tab === "tells" && parsed.replay;
        if (parsed.rt !== undefined) wantReplayTimeRef.current = parsed.rt;
        if (parsed.tab) setTab(parsed.tab);
        if (parsed.side) setSide(parsed.side);
        if (parsed.map && ix.maps.some((m) => m.name === parsed.map)) setMapName(parsed.map);
        const opp = ix.teams.filter((t) => !t.isC9 && t.c9gcOpponent);
        const def = [...opp].sort((a, b) => byTotalRounds(b) - byTotalRounds(a))[0] ?? ix.teams[0];
        if (!def) {
          setError("No teams found in web/public/data/index.json.");
          return;
        }
        setTeamId(parsed.team && ix.teams.some((t) => t.id === parsed.team) ? parsed.team : def.id);
        setCompareChoice(
          parsed.cmp === null
            ? null
            : parsed.cmp && ix.teams.some((t) => t.id === parsed.cmp)
              ? parsed.cmp
              : undefined,
        );
        setVetoParam(parsed.veto);
        wantZoneRef.current = parsed.tab == null || parsed.tab === "utility" ? parsed.zone : null;
        setReady(true);
      })
      .catch(() => setError("No data yet. Run the pipeline (see README) to generate web/public/data."));
  }, []);

  const teamRef = useMemo(
    () => (index && teamId ? index.teams.find((t) => t.id === teamId) ?? null : null),
    [index, teamId],
  );
  const hasC9GC = useMemo(
    () => (index ? index.teams.some((t) => t.id === "3429") : false),
    [index],
  );
  const hasC9Main = useMemo(() => (index ? index.teams.some((t) => t.id === "79") : false), [index]);
  const prepCompare = useMemo(() => {
    if (!index || !teamRef) {
      return { options: [] as IndexDoc["teams"], defaultId: null as string | null };
    }
    return teamRef.isC9
      ? {
          options: [...index.teams.filter((t) => !t.isC9 && t.c9gcOpponent)]
            .sort((a, b) => byTotalRounds(b) - byTotalRounds(a))
            .slice(0, 2),
          defaultId: null as string | null,
        }
      : {
          options: [...index.teams.filter((t) => t.isC9)].sort((a, b) => {
            if (a.id === "3429") return -1;
            if (b.id === "3429") return 1;
            return byTotalRounds(b) - byTotalRounds(a);
          }),
          defaultId: teamRef.c9gcOpponent && hasC9GC ? "3429" : null,
        };
  }, [index, teamRef, hasC9GC]);
  const activeCompareId =
    compareChoice === undefined
      ? prepCompare.defaultId
      : compareChoice === teamId
        ? null
        : compareChoice;

  const focusedZone =
    tab === "utility" && focus && focus.zones.length === 1
      ? focus.zones[0]
      : null;

  useEffect(() => {
    if (!ready || !index || !teamId) return;
    const qs = buildUrlSearch({
      teamId,
      mapName,
      tab,
      side,
      utilCat,
      showRays,
      demo,
      compareId: activeCompareId,
      defaultCompareId: prepCompare.defaultId,
      veto: vetoParam,
      zone: focusedZone ?? (tab === "utility" ? wantZoneRef.current : null),
    });
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }, [ready, index, teamId, mapName, tab, side, utilCat, showRays, demo, activeCompareId, prepCompare.defaultId, vetoParam, focusedZone]);

  useEffect(() => {
    linkReqRef.current += 1;
    if (linkTimerRef.current) {
      clearTimeout(linkTimerRef.current);
      linkTimerRef.current = null;
    }
    setLinkStatus((cur) => (cur === "idle" ? cur : "idle"));
  }, [teamId, mapName, tab, side, utilCat, showRays, demo, activeCompareId, vetoParam, focusedZone]);

  useEffect(() => {
    if (!teamId) return;
    let cancelled = false;
    setTeam(null);
    setTeamError(null);
    loadTeam(teamId)
      .then((t) => {
        if (cancelled) return;
        setTeam(t);
        const maps = Object.entries(t.maps).sort((a, b) => b[1].evidence.all.rounds - a[1].evidence.all.rounds);
        if (mapNameRef.current && !t.maps[mapNameRef.current]) {
          wantZoneRef.current = null;
          wantReplayRef.current = false;
        }
        setMapName((cur) => (cur && t.maps[cur] ? cur : maps[0]?.[0] ?? null));
        setPlayer(-1);
        setAgentFilter("all");
        setPatchFilter("all");
        setCompFilter("all");
        setOutcomeFilter("all");
        setFocus(null);
        setTellSiteFilter(null);
        setActiveReplay(null);
      })
      .catch(() => {
        if (!cancelled) setTeamError("Could not load team data. Try another team or refresh.");
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  useEffect(() => {
    if (!mapName) return;
    let cancelled = false;
    setMapError(null);
    loadMap(mapName)
      .then((m) => {
        if (!cancelled) setMap(m);
      })
      .catch(() => {
        if (!cancelled) setMapError(`Could not load map geometry for ${mapTitle(mapName)}.`);
      });
    if (preserveFocusOnceRef.current) {
      preserveFocusOnceRef.current = false;
    } else {
      setFocus(null);
    }
    setTellSiteFilter(null);
    setPatchFilter("all");
    setCompFilter("all");
    setActiveReplay(null);
    return () => {
      cancelled = true;
    };
  }, [mapName]);

  const ctx: NameCtx = useMemo(
    () => ({ demo, aliases: index ? teamAliases(index) : new Map() }),
    [demo, index],
  );

  const tm = team && mapName ? team.maps[mapName] : null;
  const activeMap = map && mapName && map.map === mapName ? map : null;
  const effectiveSide: SideSel =
    tab === "tells" ? "attacker" : tab === "operator" && side === "both" ? "defender" : side;

  useEffect(() => {
    if (!team || !activeMap || tab !== "utility" || wantZoneRef.current == null) return;
    const z = wantZoneRef.current;
    wantZoneRef.current = null;
    if (activeMap.zones[z]) setFocus({ zones: [z], site: null });
  }, [team, activeMap, tab]);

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
      if (effectiveSide !== "both" && p[1] !== (effectiveSide === "attacker" ? 0 : 1)) return false;
      if (player >= 0 && p[3] !== player) return false;
      if (outcomeFilter === "won" && p[12] !== 1) return false;
      if (outcomeFilter === "lost" && p[12] !== 0) return false;
      return wins.some((w) => p[2] >= w.lo && p[2] < w.hi);
    });
  }, [tm, index, utilCat, abilities, agentFilter, patchFilter, compFilter, effectiveSide, player, outcomeFilter, windows]);

  useEffect(() => {
    if (!wantReplayRef.current || !team || !tm || !activeMap || tab !== "tells") return;
    wantReplayRef.current = false;
    const firstTell = tm.tells.tells?.find((tl) => Boolean(tl.replayId));
    if (firstTell?.replayId) {
      const initT = wantReplayTimeRef.current;
      wantReplayTimeRef.current = undefined;
      openReplay({
        id: firstTell.replayId,
        title: fillText(firstTell.text, team, mapName!, ctx),
        initialT: initT,
      });
    }
  }, [team, tm, activeMap, tab, mapName, ctx]);

  function selectTeam(nextId: string) {
    if (nextId === teamId) return;
    wantZoneRef.current = null;
    wantReplayRef.current = false;
    setTeamId(nextId);
    setCompareChoice(undefined);
    setVetoParam(null);
    if (index) {
      const defAb = new Set<number>();
      index.placeables.forEach((p, i) => {
        if (p.category === utilCat) defAb.add(i);
      });
      setAbilities(defAb);
    }
    setWindows(new Set(["buy", "0-20", "20-40"]));
    setOpWin020(true);
    setOpWin2040(true);
    setOpStyle("all");
    setOpShowKills(true);
    setShowShortcuts(false);
  }

  async function copyCurrentLink() {
    const reqId = ++linkReqRef.current;
    if (linkTimerRef.current) {
      clearTimeout(linkTimerRef.current);
      linkTimerRef.current = null;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(window.location.href);
      if (linkReqRef.current !== reqId) return;
      setLinkStatus("copied");
    } catch {
      if (linkReqRef.current !== reqId) return;
      setLinkStatus("error");
    }
    linkTimerRef.current = setTimeout(() => {
      if (linkReqRef.current !== reqId) return;
      linkTimerRef.current = null;
      setLinkStatus("idle");
    }, 2000);
  }

  function openReplay(next: { id: string; title: string; initialT?: number }) {
    setShowShortcuts(false);
    setActiveReplay(next);
  }

  function selectTab(next: Tab) {
    if (next !== tab) {
      setFocus(null);
      wantZoneRef.current = null;
      wantReplayRef.current = false;
    }
    if (next === "tells") setSide("attacker");
    else if (next === "operator" && side === "both") setSide("defender");
    setTab(next);
  }
  selectTabRef.current = selectTab;

  function changeAgentFilter(nextAgent: string) {
    setAgentFilter(nextAgent);
    if (nextAgent === "all" || !index) return;
    const matching = index.placeables
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.category === utilCat && p.agent === nextAgent);
    if (matching.length > 0 && matching.every(({ i }) => !abilities.has(i))) {
      const next = new Set(abilities);
      for (const { i } of matching) next.add(i);
      setAbilities(next);
    }
  }

  function changeTellSiteFilter(nextSite: number | null) {
    setTellSiteFilter(nextSite);
    setFocus((cur) => (cur && nextSite != null && cur.site !== nextSite ? null : cur));
  }

  function toggleZoneFocus(z: number) {
    setFocus((cur) =>
      cur && cur.zones.length === 1 && cur.zones[0] === z
        ? null
        : { zones: [z], site: null },
    );
  }

  function toggleFocus(next: { zones: number[]; site: number | null }) {
    setFocus((cur) => {
      if (
        cur &&
        cur.site === next.site &&
        cur.zones.length === next.zones.length &&
        cur.zones.every((z, i) => z === next.zones[i])
      ) {
        return null;
      }
      return next;
    });
  }

  function resetUtilityFilters() {
    setAgentFilter("all");
    setPatchFilter("all");
    setCompFilter("all");
    setPlayer(-1);
    setOutcomeFilter("all");
    setWindows(new Set(["buy", "0-20", "20-40"]));
    if (!index) return;
    const next = new Set<number>();
    index.placeables.forEach((p, i) => {
      if (p.category === utilCat) next.add(i);
    });
    setAbilities(next);
  }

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

  const { marks, heat, opCounts } = useMemo(() => {
    const emptyOp = { sightings: 0, kills: 0 };
    if (!tm || !activeMap || !team || !index) return { marks: [] as Mark[], heat: null, opCounts: emptyOp };
    if (tab === "utility") {
      const hasZoneFocus = Boolean(focus && focus.zones.length > 0);
      const marks: Mark[] = filtered.map((p) => {
        const pl = index.placeables[p[0]];
        const patchLabel = p[13] != null && tm.patches?.[p[13]] ? ` · Patch ${tm.patches[p[13]]}` : "";
        return {
          x: p[4], y: p[5], x2: p[6], y2: p[7], ax: p[9], ay: p[10],
          color: ABILITY_COLOURS[p[0]], shape: ABILITY_SHAPES[p[0]], r: pl.kind === "thrown" ? 2.6 : 3,
          dim: hasZoneFocus ? !focus!.zones.includes(p[8]) : false,
          tip: `${pl.label} (${pl.agent}) · ${p[1] ? "defence" : "attack"}${patchLabel}\n` +
            `${p[2] < 0 ? "Buy phase" : `${p[2].toFixed(0)} s`} · ${activeMap.zones[p[8]]?.name ?? ""}\n` +
            `${playerName(team, p[3], ctx)} · round ${p[12] ? "won" : "lost"}`,
        };
      });
      const heat = buildHeat(filtered.map((p) => [p[4], p[5]]), activeMap, HEAT_RGB);
      return { marks, heat, opCounts: emptyOp };
    }
    if (tab === "operator") {
      const s: Side = effectiveSide === "both" ? "defender" : effectiveSide;
      const op = tm.op.sides[s];
      if (!op) return { marks: [], heat: null, opCounts: emptyOp };
      const marks: Mark[] = [];
      const heatPts: [number, number][] = [];
      let sightings = 0;
      op.windows.forEach((w, wi) => {
        if (!(wi === 0 ? opWin020 : opWin2040)) return;
        w.points.forEach(([x, y, aggr]) => {
          if (opStyle === "aggressive" && aggr !== 1) return;
          if (opStyle === "passive" && aggr !== 0) return;
          sightings += 1;
          heatPts.push([x, y]);
          marks.push({
            x, y, color: WINDOW_COLOURS[wi], shape: aggr ? "dot" : "ring", r: 4,
            tip: `Operator holder at ${w.window}\n${aggr ? "Aggressive (further forward than 75% of players)" : "Passive"}`,
          });
        });
      });
      const kills = opShowKills ? op.kills.length : 0;
      if (opShowKills) {
        op.kills.forEach(([x, y, t]) =>
          marks.push({ x, y, color: KILL_COLOUR, shape: "cross", r: 4, tip: `Operator kill at ${t.toFixed(0)} s` }),
        );
      }
      const opHeat = opShowHeat ? buildHeat(heatPts, activeMap, HEAT_RGB) : null;
      return { marks, heat: opHeat, opCounts: { sightings, kills } };
    }
    if (tab === "tells") {
      const tellsList = filterTellsBySite(tm.tells.tells, tellSiteFilter).filter((tl) => Boolean(activeMap.zones[tl.zone]));
      const tipsByZone = new Map<number, string[]>();
      const tellEntries = tellsList.map((tl) => {
        const liftTag = tl.n > 0 ? ` (${formatSignedPp(tellLiftPp(tl.k, tl.n, tl.base))} vs usual)` : "";
        const line = `${fillText(tl.text, team, mapName!, ctx)} (${tl.k}/${tl.n})${liftTag}`;
        if (!tipsByZone.has(tl.zone)) tipsByZone.set(tl.zone, []);
        tipsByZone.get(tl.zone)!.push(line);
        return { tl, liftTag };
      });
      const hasFocus = Boolean(focus && (focus.zones.length > 0 || focus.site != null));
      const marks: Mark[] = tellEntries.map(({ tl, liftTag }) => {
        const z = activeMap.zones[tl.zone];
        const st = activeMap.sites[tl.site];
        const matchesFocus = !hasFocus || (
          focus!.zones.length > 0 && focus!.site != null
            ? focus!.zones.includes(tl.zone) && focus!.site === tl.site
            : focus!.zones.length > 0
              ? focus!.zones.includes(tl.zone)
              : focus!.site === tl.site
        );
        const zoneLines = tipsByZone.get(tl.zone) ?? [];
        const tip = zoneLines.length > 1
          ? `${z.name} (${zoneLines.length} tells)\n${zoneLines.join("\n")}`
          : `${fillText(tl.text, team, mapName!, ctx)}\n${tl.k}/${tl.n} rounds${liftTag}`;
        return {
          x: z.x, y: z.y, x2: st?.x, y2: st?.y, color: "#e76624", shape: "dot" as const, r: 5,
          arrow: true,
          dim: !matchesFocus,
          tip,
        };
      });
      return { marks, heat: null, opCounts: emptyOp };
    }
    if (tab === "predict") {
      const sides: Side[] = effectiveSide === "both" ? ["defender", "attacker"] : [effectiveSide];
      const hasFocus = Boolean(focus && (focus.zones.length > 0 || focus.site != null));
      const marks: Mark[] = [];
      for (const s of sides) {
        for (const h of tm.pi[s]?.channels ?? []) {
          const at = h.kind === "plant" ? activeMap.sites[h.top] : activeMap.zones[h.top];
          if (!at) continue;
          const matchesFocus = !hasFocus || (h.kind === "plant" ? focus!.site === h.top : focus!.zones.includes(h.top));
          marks.push({
            x: at.x, y: at.y, color: s === "defender" ? "#338ced" : "#e76624", shape: "ring",
            r: 4 + 14 * (h.k / h.n),
            dim: !matchesFocus,
            tip: `${s === "defender" ? "Defence" : "Attack"} habit: ${h.kind === "plant" ? "plant site" : `${agentTitle(h.agent)} ${h.kind === "placeable" ? h.ability : "early set-up"}`}\n` +
              `${h.k}/${h.n} rounds at ${h.kind === "plant" ? `${at.name} Site` : at.name}`,
          });
        }
      }
      return { marks, heat: null, opCounts: emptyOp };
    }
    return { marks: [], heat: null, opCounts: emptyOp };
  }, [tab, tm, activeMap, filtered, effectiveSide, team, index, ctx, mapName, focus, tellSiteFilter, opWin020, opWin2040, opStyle, opShowKills, opShowHeat]);

  function onCard(c: Card, targetMap?: string) {
    setOutcomeFilter("all");
    if (c.type === "tell") {
      setTellSiteFilter(null);
      setTab("tells");
    } else if (c.type.startsWith("op_")) {
      setOpWin020(true);
      setOpWin2040(true);
      setOpStyle("all");
      setOpShowKills(true);
      setTab("operator");
    } else if (c.type === "predictability" || c.type === "self_scout") {
      setTab("predict");
    } else {
      setTab("utility");
    }
    setSide(c.type === "tell" ? "attacker" : c.side);
    if (c.ability && index) {
      const i = index.placeables.findIndex((p) => p.id === c.ability);
      if (i >= 0) {
        setUtilCat(index.placeables[i].category);
        setAbilities(new Set([i]));
        setAgentFilter("all");
        setPlayer(-1);
        setPatchFilter("all");
        setCompFilter("all");
        setWindows(new Set(["buy", "0-20", "20-40", "40+"]));
      }
    }
    let resolvedSite = c.site ?? null;
    if (c.type === "self_scout" && c.zone == null && resolvedSite == null) {
      const mapKey = targetMap ?? mapName;
      const targetTm = team && mapKey ? team.maps[mapKey] : tm;
      const channels = targetTm?.pi[c.side]?.channels ?? [];
      const matched =
        channels.find((h) => h.kind === "plant" && h.k === c.k && h.n === c.n) ??
        channels.find((h) => h.kind === "plant");
      if (matched) resolvedSite = matched.top;
    }
    setFocus({ zones: c.zone != null ? [c.zone] : [], site: resolvedSite });
  }

  function onPrepSelect(m: string, c?: Card) {
    if (c) {
      if (m !== mapName) preserveFocusOnceRef.current = true;
      setMapName(m);
      onCard(c, m);
    } else {
      setFocus(null);
      setMapName(m);
      selectTab("utility");
    }
  }

  const activeReplayClips = useMemo(() => {
    if (!activeReplay || !tm || !activeMap) return null;
    if (!demo) return tm.tells.replays?.[activeReplay.id] ?? null;
    const matched = tm.tells.tells?.find((tl) => tl.replayId === activeReplay.id) ?? tm.tells.tells?.[0];
    const spec = matched
      ? { agent: matched.agent, ability: matched.ability, zone: matched.zone, site: matched.site }
      : { agent: "omen", ability: "dark cover", zone: 0, site: 0 };
    return buildSyntheticDemoReplay(activeMap, spec);
  }, [activeReplay, demo, activeMap, tm]);

  const replayOpen = Boolean(activeReplayClips?.length && activeMap && activeReplay);
  const shortcutsOpen = showShortcuts && !replayOpen && ready && !error;

  useEffect(() => {
    if (shortcutsOpen) {
      wasShortcutsOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      shortcutsCloseBtnRef.current?.focus();
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
    if (wasShortcutsOpenRef.current) {
      wasShortcutsOpenRef.current = false;
      if (!replayOpen && ready && !error) helpBtnRef.current?.focus();
    }
  }, [shortcutsOpen, replayOpen, ready, error]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!ready || Boolean(error) || e.isComposing || e.repeat) return;
      if (shortcutsOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          setShowShortcuts(false);
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          shortcutsCloseBtnRef.current?.focus();
          return;
        }
      }
      const target =
        typeof HTMLElement !== "undefined" && e.target instanceof HTMLElement
          ? { tagName: e.target.tagName, isContentEditable: e.target.isContentEditable }
          : null;
      const action = resolveGlobalShortcut(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          target,
        },
        shortcutsOpen || replayOpen,
      );
      if (!action) return;
      if (action.kind === "help") {
        if (replayOpen) return;
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (action.kind === "tab") {
        e.preventDefault();
        selectTabRef.current(action.tab);
      } else if (action.kind === "toggleDemo") {
        e.preventDefault();
        setDemo((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, error, shortcutsOpen, replayOpen]);

  useEffect(() => {
    if (!ready || !teamRef) {
      document.title = "TELLS · visual VALORANT scouting";
      return;
    }
    const tabLabels: Record<Tab, string> = {
      utility: "Utility placement",
      operator: "Operator profile",
      tells: "Tells",
      predict: teamRef.isC9 ? "Self-scout & predictability" : "Predictability",
      prep: "Match Prep",
    };
    const tabLabel = tabLabels[tab];
    const tName = teamName(teamRef, ctx);
    const titleMap = mapName && teamRef.maps[mapName] ? mapName : null;
    document.title =
      tab === "prep" || !titleMap
        ? `${tName} · ${tabLabel} · TELLS`
        : `${tName} on ${mapTitle(titleMap)} · ${tabLabel} · TELLS`;
  }, [ready, teamRef, tab, mapName, ctx]);

  if (error) return <main className="empty">{error}</main>;
  if (!index || !teamId || !teamRef) return <main className="empty">Loading TELLS…</main>;

  const ev = tm ? tm.evidence[effectiveSide === "both" ? "all" : effectiveSide] : null;
  const cards = tm ? tm.cards.filter((c) => effectiveSide === "both" || c.side === effectiveSide || tab === "predict") : [];

  const groups: [string, typeof index.teams][] = [
    ["Cloud9 (self-scout)", index.teams.filter((t) => t.isC9)],
    ["Cloud9 GC opponents", index.teams.filter((t) => !t.isC9 && t.c9gcOpponent)],
    ["Game Changers", index.teams.filter((t) => !t.isC9 && !t.c9gcOpponent && t.gc)],
    ["VCT", index.teams.filter((t) => !t.isC9 && !t.c9gcOpponent && !t.gc)],
  ];

  const visiblePlaceables = index.placeables
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.category === utilCat && (agentFilter === "all" || p.agent === agentFilter));

  const topOpponent = [...index.teams.filter((t) => !t.isC9 && t.c9gcOpponent)].sort((a, b) => byTotalRounds(b) - byTotalRounds(a))[0] ?? null;
  const catPlaceables = index.placeables
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.category === utilCat);
  const catPlaceablesCount = catPlaceables.length;
  const catSelectedCount = catPlaceables.filter(({ i }) => abilities.has(i)).length;
  const catAllChecked = catSelectedCount === catPlaceablesCount;
  const isDefaultWindows =
    windows.size === 3 &&
    windows.has("buy") &&
    windows.has("0-20") &&
    windows.has("20-40");
  const hasNonDefaultUtilFilters =
    agentFilter !== "all" ||
    patchFilter !== "all" ||
    compFilter !== "all" ||
    player !== -1 ||
    outcomeFilter !== "all" ||
    !isDefaultWindows ||
    !catAllChecked;
  const hasNonDefaultOpFilters = !opWin020 || !opWin2040 || opStyle !== "all";
  const hasFocus = Boolean(focus && (focus.zones.length > 0 || focus.site != null));
  const tabItems: [Tab, string][] = [
    ["utility", "Utility placement"],
    ["operator", "Operator profile"],
    ["tells", "Tells"],
    ["predict", teamRef.isC9 ? "Self-scout & predictability" : "Predictability"],
    ["prep", "Match Prep"],
  ];
  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabItems.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabItems.length) % tabItems.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabItems.length - 1;
    if (nextIdx == null) return;
    e.preventDefault();
    const [nextId] = tabItems[nextIdx];
    selectTab(nextId);
    tabRefs.current[nextId]?.focus();
  }
  const activeTabLabel = tabItems.find(([id]) => id === tab)?.[1] ?? tab;
  const activeSideLabel = effectiveSide === "both" ? "both sides" : effectiveSide === "attacker" ? "attack" : "defence";
  const titleMap = mapName && teamRef.maps[mapName] ? mapName : null;
  const liveStatus =
    tab === "prep"
      ? `${teamName(teamRef, ctx)} · ${activeTabLabel}`
      : `${teamName(teamRef, ctx)}${titleMap ? ` on ${mapTitle(titleMap)}` : ""} · ${activeTabLabel} · ${activeSideLabel}`;

  return (
    <div className={tab === "prep" ? "app is-prep" : "app"}>
      <a href="#main-workspace" className="skip-link">Skip to scouting workspace</a>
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
          <button
            type="button"
            className="copy-link-btn"
            onClick={copyCurrentLink}
            title="Copy shareable link to the current view"
          >
            {linkStatus === "copied" ? "Copied link!" : linkStatus === "error" ? "Copy failed" : "Copy link"}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {linkStatus === "copied"
              ? "Link copied to clipboard"
              : linkStatus === "error"
                ? "Could not copy link"
                : ""}
          </span>
          <button
            ref={helpBtnRef}
            type="button"
            className="chip help-btn"
            aria-label="Keyboard shortcuts"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            title="Keyboard shortcuts (?)"
            onClick={() => setShowShortcuts((v) => !v)}
          >
            ?
          </button>
          <Link href={demo ? "/label?demo=1" : "/label"} className="link">Callouts</Link>
          <Link href={demo ? "/method?demo=1" : "/method"} className="link">How it works</Link>
        </div>
      </header>

      <aside className="filters no-print">
        <section>
          <h3>Team</h3>
          <select aria-label="Select team" value={teamId} onChange={(e) => selectTeam(e.target.value)}>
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
          {(hasC9GC || hasC9Main || topOpponent) && (
            <div className="quick-team-row" role="group" aria-label="Quick team shortcuts">
              {hasC9GC && (
                <button
                  type="button"
                  className={teamId === "3429" ? "quick-pill on" : "quick-pill"}
                  aria-pressed={teamId === "3429"}
                  onClick={() => selectTeam("3429")}
                >
                  Cloud9 GC
                </button>
              )}
              {hasC9Main && (
                <button
                  type="button"
                  className={teamId === "79" ? "quick-pill on" : "quick-pill"}
                  aria-pressed={teamId === "79"}
                  onClick={() => selectTeam("79")}
                >
                  Cloud9
                </button>
              )}
              {topOpponent && topOpponent.id !== "3429" && topOpponent.id !== "79" && (
                <button
                  type="button"
                  className={teamId === topOpponent.id ? "quick-pill on" : "quick-pill"}
                  aria-pressed={teamId === topOpponent.id}
                  onClick={() => selectTeam(topOpponent.id)}
                >
                  Top Opponent
                </button>
              )}
            </div>
          )}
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
                  <button type="button" key={m} className={m === mapName ? "chip on" : "chip"} aria-pressed={m === mapName} onClick={() => setMapName(m)}>
                    {mapTitle(m)} <small>{d.evidence.all.rounds}</small>
                  </button>
                ))}
            </div>
          </section>
        )}
        {tab !== "prep" && (
          <section>
            <h3>Side</h3>
            <div className="seg" role="group" aria-label="Side filter">
              {(["defender", "attacker", "both"] as SideSel[]).map((s) => (
                <button
                  type="button"
                  key={s}
                  className={effectiveSide === s ? "on" : ""}
                  aria-pressed={effectiveSide === s}
                  disabled={(tab === "operator" && s === "both") || (tab === "tells" && s !== "attacker")}
                  title={
                    tab === "operator" && s === "both"
                      ? "Operator profile is split by Attack or Defence"
                      : tab === "tells" && s !== "attacker"
                        ? "Tells analyse attack-side early cues → plant site"
                        : undefined
                  }
                  onClick={() => setSide(s)}
                >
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
              <div className="seg" role="group" aria-label="Utility category">
                <button type="button" className={utilCat === "placeable" ? "on" : ""} aria-pressed={utilCat === "placeable"} onClick={() => switchCategory("placeable")}>
                  Sentinel (8)
                </button>
                <button type="button" className={utilCat === "thrown" ? "on" : ""} aria-pressed={utilCat === "thrown"} onClick={() => switchCategory("thrown")}>
                  Thrown (7)
                </button>
              </div>
            </section>
            <section>
              <h3>Agent</h3>
              <select aria-label="Filter by agent" value={agentFilter} onChange={(e) => changeAgentFilter(e.target.value)}>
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
                    type="button"
                    key={w.id}
                    className={windows.has(w.id) ? "chip on" : "chip"}
                    aria-pressed={windows.has(w.id)}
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
                <select aria-label="Filter by patch" value={patchFilter} onChange={(e) => setPatchFilter(e.target.value)}>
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
                <select aria-label="Filter by team composition" value={compFilter} onChange={(e) => setCompFilter(e.target.value)}>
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
                <select aria-label="Filter by player" value={player} onChange={(e) => setPlayer(Number(e.target.value))}>
                  <option value={-1}>All players</option>
                  {team.players.map((p, i) => (
                    <option key={i} value={i}>
                      {demo ? `Player ${i + 1}` : p.name} · {p.agents.slice(0, 3).map(agentTitle).join(", ")}
                    </option>
                  ))}
                </select>
              </section>
            )}
            <section>
              <h3>Round outcome</h3>
              <div className="seg" role="group" aria-label="Filter by round outcome">
                {([["all", "All"], ["won", "Won"], ["lost", "Lost"]] as ["all" | "won" | "lost", string][]).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={outcomeFilter === val ? "on" : ""}
                    aria-pressed={outcomeFilter === val}
                    onClick={() => setOutcomeFilter(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </section>
            {hasNonDefaultUtilFilters && (
              <div className="filter-reset-row">
                <button type="button" className="chip" onClick={resetUtilityFilters}>Reset filters</button>
              </div>
            )}
          </>
        )}
        {tab === "operator" && (
          <>
            <section>
              <h3>Sighting windows</h3>
              <div className="chips">
                <button
                  type="button"
                  className={opWin020 ? "chip on" : "chip"}
                  aria-pressed={opWin020}
                  onClick={() => setOpWin020((v) => !v)}
                >
                  0–20 s
                </button>
                <button
                  type="button"
                  className={opWin2040 ? "chip on" : "chip"}
                  aria-pressed={opWin2040}
                  onClick={() => setOpWin2040((v) => !v)}
                >
                  20–40 s
                </button>
              </div>
            </section>
            <section>
              <h3>Positioning</h3>
              <div className="seg" role="group" aria-label="Operator positioning style">
                {([["all", "All"], ["aggressive", "Aggressive"], ["passive", "Passive"]] as ["all" | "aggressive" | "passive", string][]).map(([val, lbl]) => (
                  <button
                    type="button"
                    key={val}
                    className={opStyle === val ? "on" : ""}
                    aria-pressed={opStyle === val}
                    onClick={() => setOpStyle(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </section>
            {hasNonDefaultOpFilters && (
              <div className="filter-reset-row">
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setOpWin020(true);
                    setOpWin2040(true);
                    setOpStyle("all");
                  }}
                >
                  Reset filters
                </button>
              </div>
            )}
          </>
        )}
        {tab !== "prep" && (
          <section>
            <h3>Layers</h3>
            {tab === "utility" && (
              <>
                <label className="check"><input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} /> Heatmap</label>
                <label className="check"><input type="checkbox" checked={showPoints} onChange={(e) => setShowPoints(e.target.checked)} /> Landings</label>
                <label className="check"><input type="checkbox" checked={showRays} onChange={(e) => setShowRays(e.target.checked)} /> Aim rays (cast → landing)</label>
              </>
            )}
            {tab === "operator" && (
              <>
                <label className="check"><input type="checkbox" checked={opShowKills} onChange={(e) => setOpShowKills(e.target.checked)} /> Operator kills (×)</label>
                <label className="check"><input type="checkbox" checked={opShowHeat} onChange={(e) => setOpShowHeat(e.target.checked)} /> Sighting heatmap</label>
              </>
            )}
            <label className="check"><input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} /> Zone names</label>
          </section>
        )}
      </aside>

      <main id="main-workspace" className="centre" tabIndex={-1}>
        <nav ref={tabsNavRef} className="tabs no-print" role="tablist" aria-label="Scouting views">
          {tabItems.map(([id, label], idx) => (
            <button
              ref={(el) => { tabRefs.current[id] = el; }}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              key={id}
              className={tab === id ? "on" : ""}
              onClick={() => selectTab(id)}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="sr-only" aria-live="polite" aria-atomic="true">{liveStatus}</div>
        {loadError && <div className="error-banner" role="alert">{loadError}</div>}
        <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!team ? (
          loadError ? null : <div className="empty">Loading…</div>
        ) : tab === "prep" ? (
          <PrepDossier
            team={team}
            ctx={ctx}
            compareOptions={prepCompare.options}
            allTeams={index.teams}
            defaultCompareId={prepCompare.defaultId}
            compareId={activeCompareId}
            onCompareChange={(next) => { setCompareChoice(next); setVetoParam(null); }}
            vetoParam={vetoParam}
            onVetoParamChange={setVetoParam}
            onSelectMap={onPrepSelect}
          />
        ) : !tm || !activeMap ? (
          loadError ? null : <div className="empty">Loading…</div>
        ) : (
          <>
            <div className="evidence">
              <strong>{teamName(team, ctx)}</strong> on <strong>{mapTitle(mapName!)}</strong>
              {ev && (
                <span>
                  {" "}· {ev.rounds} {effectiveSide === "both" ? "" : effectiveSide === "attacker" ? "attack " : "defence "}rounds
                  {ev.wins != null ? ` (${pct(ev.wins, ev.rounds)} WR)` : ""} · {ev.games} maps · {ev.matches} matches analysed
                </span>
              )}
              {hasFocus && (
                <button type="button" className="chip clear-focus" onClick={() => setFocus(null)}>
                  Clear focus ×
                </button>
              )}
              {tab === "utility" && (() => {
                const utilRounds = new Set(filtered.map((p) => p[11])).size;
                const utilDenom = ev
                  ? ev.wins != null && outcomeFilter === "won"
                    ? ev.wins
                    : ev.wins != null && outcomeFilter === "lost"
                      ? Math.max(0, ev.rounds - ev.wins)
                      : ev.rounds
                  : null;
                const utilLabel =
                  ev && ev.wins != null && outcomeFilter === "won"
                    ? "of won rounds"
                    : ev && ev.wins != null && outcomeFilter === "lost"
                      ? "of lost rounds"
                      : "of rounds";
                return (
                  <span className="n">
                    n = {filtered.length} landings in {utilRounds} rounds
                    {utilDenom != null ? ` (${pct(utilRounds, utilDenom)} ${utilLabel})` : ""}
                  </span>
                );
              })()}
              {tab === "operator" && (
                <span className="n">
                  n = {opCounts.sightings} sightings · {opCounts.kills} kills
                </span>
              )}
              {tab === "tells" && (tm.tells.tells?.length ?? 0) > 0 && (
                <span className="n">
                  n = {filterTellsBySite(tm.tells.tells, tellSiteFilter).length} tells
                  {tellSiteFilter != null && activeMap.sites[tellSiteFilter]
                    ? ` · ${activeMap.sites[tellSiteFilter].name} Site`
                    : ""}
                </span>
              )}
            </div>
            <div className="stage">
              <MapCanvas
                map={activeMap}
                marks={marks}
                heat={(tab === "utility" && showHeat) || (tab === "operator" && opShowHeat) ? heat : null}
                showRays={showRays}
                showPoints={tab === "utility" ? showPoints : true}
                showZones={showZones}
                highlightZones={focus?.zones ?? []}
                highlightSite={focus?.site ?? null}
                exportMeta={{
                  filename: buildMapExportFilename(
                    teamName(team, ctx),
                    mapName!,
                    tab,
                    effectiveSide === "both" ? "both" : sideWord(effectiveSide).toLowerCase(),
                  ),
                  title: `${teamName(team, ctx)} · ${mapTitle(mapName!)} · ${activeTabLabel}`,
                  subtitle: (() => {
                    const parts = [effectiveSide === "both" ? "Both sides" : sideWord(effectiveSide)];
                    if (tab === "utility") {
                      const utilRds = new Set(filtered.map((p) => p[11])).size;
                      parts.push(`n=${filtered.length} landings (${utilRds} rds)`);
                      if (utilCat === "thrown") parts.push("Thrown");
                      if (outcomeFilter !== "all") parts.push(outcomeFilter === "won" ? "Won" : "Lost");
                    } else if (tab === "operator") {
                      parts.push(`n=${opCounts.sightings} sightings · ${opCounts.kills} kills`);
                    } else if (tab === "tells") {
                      const visTells = filterTellsBySite(tm.tells.tells, tellSiteFilter).length;
                      parts.push(`n=${visTells} tells`);
                      if (tellSiteFilter != null && activeMap.sites[tellSiteFilter]) {
                        parts.push(`${activeMap.sites[tellSiteFilter].name} Site`);
                      }
                    } else if (ev) {
                      parts.push(`${ev.rounds} rds`);
                    }
                    if (demo) parts.push("Demo names");
                    return parts.join(" · ");
                  })(),
                }}
              />
              <div className="panel">
                {tab === "utility" && (
                  <UtilityPanel
                    index={index}
                    placements={filtered}
                    map={activeMap}
                    evidence={ev}
                    demo={demo}
                    outcomeFilter={outcomeFilter}
                    canComputeZoneImpact={outcomeFilter === "all" && patchFilter === "all" && compFilter === "all"}
                    activeZones={focus?.zones ?? []}
                    onZone={toggleZoneFocus}
                    team={team}
                    side={effectiveSide}
                    ctx={ctx}
                    utilCat={utilCat}
                    activeFilterTags={[
                      agentFilter !== "all" ? agentTitle(agentFilter) : "",
                      catSelectedCount < catPlaceablesCount ? `${catSelectedCount}/${catPlaceablesCount} abilities` : "",
                      !isDefaultWindows
                        ? (() => {
                            const selectedWinLabels = WINDOWS.filter((w) => windows.has(w.id)).map((w) => w.label);
                            return selectedWinLabels.length > 0 ? `Time: ${selectedWinLabels.join(", ")}` : "Time: none";
                          })()
                        : "",
                      patchFilter !== "all" ? `Patch ${patchFilter}` : "",
                      compFilter !== "all" ? compFilter : "",
                      player >= 0 ? playerName(team, player, ctx) : "",
                      outcomeFilter !== "all" ? (outcomeFilter === "won" ? "Won rounds" : "Lost rounds") : "",
                    ].filter(Boolean)}
                  />
                )}
                {tab === "operator" && (
                  <OperatorPanel
                    tm={tm}
                    team={team}
                    map={activeMap}
                    side={effectiveSide === "both" ? "defender" : effectiveSide}
                    ctx={ctx}
                    activeZones={focus?.zones ?? []}
                    onZone={toggleZoneFocus}
                    onFocusZones={(zs) => toggleFocus({ zones: zs, site: null })}
                  />
                )}
                {tab === "tells" && (
                  <TellsPanel
                    tm={tm} team={team} map={activeMap} mapName={mapName!} ctx={ctx} demo={demo}
                    focus={focus}
                    onFocus={toggleFocus}
                    siteFilter={tellSiteFilter}
                    onSiteFilter={changeTellSiteFilter}
                    onReplay={(id, title) => openReplay({ id, title })}
                  />
                )}
                {tab === "predict" && (
                  <PredictPanel
                    team={team}
                    tm={tm}
                    map={activeMap}
                    mapName={mapName!}
                    ctx={ctx}
                    side={effectiveSide}
                    focus={focus}
                    onFocus={toggleFocus}
                    onMap={setMapName}
                  />
                )}
              </div>
            </div>
          </>
        )}
        </div>
      </main>

      {tab !== "prep" && (
        <aside className="cards no-print">
          <h3>Insight cards <small>ranked by strength of evidence</small></h3>
          {team && tm && mapName ? (
            <Cards
              cards={cards} team={team} mapName={mapName} ctx={ctx} demo={demo}
              onPick={onCard}
              onReplay={(id, title) => openReplay({ id, title })}
            />
          ) : null}
        </aside>
      )}

      {replayOpen && activeReplayClips && activeMap && activeReplay && (
        <RoundReplay
          map={activeMap}
          clips={activeReplayClips}
          title={activeReplay.title}
          initialT={activeReplay.initialT}
          demoNote={demo ? "Synthetic demo preview · judge login unlocks real match replays" : undefined}
          onClose={() => setActiveReplay(null)}
        />
      )}

      {shortcutsOpen && (
        <div
          className="modal-backdrop no-print"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="modal shortcuts-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <h3 id="shortcuts-title" style={{ margin: 0 }}>Keyboard shortcuts</h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12.5 }}>
                  Disabled while typing or while 2D replay is open.
                </p>
              </div>
              <button
                ref={shortcutsCloseBtnRef}
                type="button"
                className="btn-close"
                aria-label="Close keyboard shortcuts"
                onClick={() => setShowShortcuts(false)}
              >
                ✕
              </button>
            </div>
            <dl className="shortcuts-list">
              <dt><kbd>1</kbd>–<kbd>5</kbd></dt>
              <dd>Switch tabs (Utility, Operator, Tells, {teamRef.isC9 ? "Self-scout & predictability" : "Predictability"}, Match Prep)</dd>
              <dt><kbd>←</kbd> / <kbd>→</kbd> / <kbd>Home</kbd> / <kbd>End</kbd></dt>
              <dd>Navigate tab bar (when tab bar is focused)</dd>
              <dt><kbd>+</kbd> / <kbd>−</kbd> / <kbd>0</kbd></dt>
              <dd>Zoom in, out, reset map (when map is focused)</dd>
              <dt>Arrow keys</dt>
              <dd>Pan map when zoomed (when map is focused)</dd>
              <dt><kbd>Space</kbd> / <kbd>←</kbd> / <kbd>→</kbd> / <kbd>C</kbd> / <kbd>P</kbd> / <kbd>R</kbd> / <kbd>Esc</kbd></dt>
              <dd>Play/pause, scrub, cue, plant, restart &amp; close (in 2D replay modal)</dd>
              <dt><kbd>D</kbd></dt>
              <dd>Toggle demo names (<code>?demo=1</code>)</dd>
              <dt><kbd>?</kbd></dt>
              <dd>Open or close this dialog</dd>
              <dt><kbd>Esc</kbd></dt>
              <dd>Close open dialog</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
