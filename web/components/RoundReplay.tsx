"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cleanPlantSite, placeReplayLabels, type ReplayLabelInput, type ReplayObstacle } from "@/lib/demoReplay";
import { buildReplayFrameFilename, composeExportBanner } from "@/lib/exportMap";
import { agentTitle, mapTitle } from "@/lib/format";
import type { DecodedMap, ReplayClip } from "@/lib/types";

interface Props {
  map: DecodedMap;
  clips: ReplayClip[];
  title: string;
  demoNote?: string;
  initialT?: number;
  onClose: () => void;
}

const MIN_T = -3;
const MAX_T = 65;
const REPLAY_CW = 640;

function fmtSignedT(sec: number): string {
  const rounded = Number(sec.toFixed(1)) || 0;
  return rounded >= 0 ? `+${rounded.toFixed(1)} s` : `−${Math.abs(rounded).toFixed(1)} s`;
}

function fmtFeedT(sec: number): string {
  const rounded = Number(sec.toFixed(1)) || 0;
  return rounded < 0 ? `−${Math.abs(rounded).toFixed(1)} s` : `${rounded.toFixed(1)} s`;
}

function clipEndT(clip: ReplayClip | undefined): number {
  if (!clip?.events.length) return MAX_T;
  return Math.min(MAX_T, Math.max(25, Math.ceil(clip.events[clip.events.length - 1].t + 3)));
}

function formatCueText(agent: string, label: string): string {
  const trimmedLabel = label.trim();
  const title = agent ? agentTitle(agent) : "";
  if (!title) return trimmedLabel;
  const lowerLabel = trimmedLabel.toLowerCase();
  const lowerAgent = agent.trim().toLowerCase();
  const lowerTitle = title.toLowerCase();
  if (lowerLabel === lowerAgent || lowerLabel === lowerTitle) return title;
  if (lowerLabel.startsWith(`${lowerAgent} `)) {
    const rest = trimmedLabel.slice(lowerAgent.length).trim();
    return rest ? `${title} ${rest}` : title;
  }
  if (lowerLabel.startsWith(`${lowerTitle} `)) {
    const rest = trimmedLabel.slice(lowerTitle.length).trim();
    return rest ? `${title} ${rest}` : title;
  }
  return trimmedLabel ? `${title} ${trimmedLabel}` : title;
}

function formatPlantCanvasLabel(label: string): string {
  const clean = cleanPlantSite(label);
  return clean ? `${clean} Plant` : "Plant";
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  align: CanvasTextAlign,
) {
  ctx.save();
  ctx.textAlign = align;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(11,15,20,0.9)";
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function RoundReplay({ map, clips, title, demoNote, initialT, onClose }: Props) {
  const [clipIdx, setClipIdx] = useState(0);
  const [t, setT] = useState(() => {
    const firstEnd = clipEndT(clips[0]);
    return initialT != null && Number.isFinite(initialT) ? Math.min(firstEnd, Math.max(MIN_T, initialT)) : MIN_T;
  });
  const [playing, setPlaying] = useState(
    () => clips.length > 0 && initialT == null && !prefersReducedMotion(),
  );
  const [speed, setSpeed] = useState<number>(1);
  const [frameExportState, setFrameExportState] = useState<"idle" | "done" | "error">("idle");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const frameExportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameExportReqRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clip = clips[clipIdx] ?? clips[0];
  const hasClip = Boolean(clip);
  const cueEvt = clip?.events.find((e) => e.kind === "cue") ?? null;
  let plantEvt: ReplayClip["events"][number] | null = null;
  if (clip) {
    for (const e of clip.events) {
      if (e.kind === "plant") plantEvt = e;
    }
  }
  const cueEvtRef = useRef(cueEvt);
  cueEvtRef.current = cueEvt;
  const plantEvtRef = useRef(plantEvt);
  plantEvtRef.current = plantEvt;
  const endT = useMemo(() => clipEndT(clip), [clip]);
  const endTRef = useRef(endT);
  endTRef.current = endT;
  const tRef = useRef(t);
  tRef.current = Math.min(endT, Math.max(MIN_T, t));
  const playingRef = useRef(playing);
  playingRef.current = playing;

  const setClampedT = (next: number, maxT = endTRef.current) => {
    const clamped = Math.min(maxT, Math.max(MIN_T, next));
    tRef.current = clamped;
    setT(clamped);
    return clamped;
  };
  const setClampedTRef = useRef(setClampedT);
  setClampedTRef.current = setClampedT;

  useEffect(() => {
    frameExportReqRef.current += 1;
    if (frameExportTimerRef.current) {
      clearTimeout(frameExportTimerRef.current);
      frameExportTimerRef.current = null;
    }
    setFrameExportState("idle");
    return () => {
      frameExportReqRef.current += 1;
      if (frameExportTimerRef.current) {
        clearTimeout(frameExportTimerRef.current);
        frameExportTimerRef.current = null;
      }
    };
  }, [clipIdx]);

  function handleSaveFramePng() {
    const reqId = ++frameExportReqRef.current;
    if (frameExportTimerRef.current) {
      clearTimeout(frameExportTimerRef.current);
      frameExportTimerRef.current = null;
    }
    const cv = canvasRef.current;
    const cw = REPLAY_CW;
    if (!cv || cv.width <= 0 || cv.height <= 0 || cw <= 0 || !clip) {
      if (frameExportReqRef.current !== reqId) return;
      setFrameExportState("error");
      frameExportTimerRef.current = setTimeout(() => {
        if (frameExportReqRef.current !== reqId) return;
        frameExportTimerRef.current = null;
        setFrameExportState("idle");
      }, 2000);
      return;
    }
    let a: HTMLAnchorElement | null = null;
    try {
      const scale = cv.width / cw;
      const modeLabel = demoNote ? (/synthetic/i.test(clip.round) ? "Demo preview" : "Synthetic preview") : "Event-based replay";
      const banner = composeExportBanner(
        title,
        `${mapTitle(map.map)} · Example ${clipIdx + 1} (${clip.round}) · ${fmtSignedT(t)} · ${modeLabel}`,
        100,
      );
      const out = document.createElement("canvas");
      const barPx = Math.round(banner.barHeight * scale);
      out.width = cv.width;
      out.height = cv.height + barPx;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("2D context unavailable");
      ctx.fillStyle = "#0d1117";
      ctx.fillRect(0, 0, out.width, out.height);
      const linePx = Math.max(1, Math.round(scale));
      ctx.fillStyle = "#1e2733";
      ctx.fillRect(0, barPx - linePx, out.width, linePx);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const maxTextW = Math.max(60, cw - 76);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#e6edf3";
      ctx.fillText(banner.title, 12, 18, maxTextW);
      ctx.font = "400 11px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#9aa6b6";
      ctx.fillText(banner.subtitle, 12, 34, maxTextW);
      ctx.textAlign = "right";
      ctx.font = "700 11px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#5fd3b8";
      ctx.fillText("TELLS", cw - 12, 26);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cv, 0, barPx);
      a = document.createElement("a");
      a.download = buildReplayFrameFilename(map.map, clipIdx + 1, t);
      a.href = out.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      if (frameExportReqRef.current !== reqId) return;
      setFrameExportState("done");
    } catch {
      if (frameExportReqRef.current !== reqId) return;
      setFrameExportState("error");
    } finally {
      a?.remove();
    }
    if (frameExportReqRef.current !== reqId) return;
    frameExportTimerRef.current = setTimeout(() => {
      if (frameExportReqRef.current !== reqId) return;
      frameExportTimerRef.current = null;
      setFrameExportState("idle");
    }, 2000);
  }

  const togglePlay = () => {
    if (!hasClip) return;
    if (playingRef.current) {
      playingRef.current = false;
      setPlaying(false);
    } else {
      if (tRef.current >= endTRef.current - 0.05) {
        setClampedT(MIN_T);
      }
      playingRef.current = true;
      setPlaying(true);
    }
  };
  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;

  useEffect(() => {
    if (!hasClip) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [hasClip]);

  useEffect(() => {
    if (!hasClip) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab") {
        const root = modalRef.current;
        if (!root) return;
        const focusables = [
          ...root.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
          ),
        ];
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !root.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !root.contains(active)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const target = e.target as HTMLElement | null;
        if (target?.tagName === "INPUT" && (target as HTMLInputElement).type === "range") return;
        e.preventDefault();
        const delta = e.key === "ArrowLeft" ? -2 : 2;
        playingRef.current = false;
        setPlaying(false);
        const next = Math.max(MIN_T, Math.min(endTRef.current, tRef.current + delta));
        tRef.current = next;
        setT(next);
        return;
      }
      if (e.key === " ") {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "BUTTON" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "A") return;
        e.preventDefault();
        togglePlayRef.current();
        return;
      }
      if (e.key === "c" || e.key === "C" || e.key === "p" || e.key === "P" || e.key === "r" || e.key === "R") {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return;
        const target = e.target as HTMLElement | null;
        if (
          target?.tagName === "INPUT" ||
          target?.tagName === "SELECT" ||
          target?.tagName === "TEXTAREA" ||
          target?.isContentEditable
        ) {
          return;
        }
        if (e.key === "c" || e.key === "C") {
          if (!cueEvtRef.current) return;
          e.preventDefault();
          playingRef.current = false;
          setPlaying(false);
          setClampedTRef.current(cueEvtRef.current.t + 0.2, endTRef.current);
          return;
        }
        if (e.key === "p" || e.key === "P") {
          if (!plantEvtRef.current) return;
          e.preventDefault();
          playingRef.current = false;
          setPlaying(false);
          setClampedTRef.current(plantEvtRef.current.t + 0.2, endTRef.current);
          return;
        }
        e.preventDefault();
        const shouldPlay = !prefersReducedMotion();
        setClampedTRef.current(MIN_T, endTRef.current);
        playingRef.current = shouldPlay;
        setPlaying(shouldPlay);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prev?.focus();
    };
  }, [hasClip]);

  function selectClip(nextIdx: number) {
    const nextClip = clips[nextIdx] ?? clips[0];
    const shouldPlay = Boolean(nextClip) && !prefersReducedMotion();
    endTRef.current = clipEndT(nextClip);
    playingRef.current = shouldPlay;
    setClipIdx(nextIdx);
    setClampedT(MIN_T, endTRef.current);
    setPlaying(shouldPlay);
  }

  useEffect(() => {
    if (!hasClip || !playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const next = Math.min(endT, Math.max(MIN_T, tRef.current + dt * 4 * speed)); // 4 game-seconds per real second at 1x
      tRef.current = next;
      setT(next);
      if (next >= endT) {
        playingRef.current = false;
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasClip, playing, speed, endT]);

  // Base map canvas
  const base = useMemo(() => {
    const { w, h, maskArr } = map;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const i = gy * w + gx;
        if (!maskArr[i]) continue;
        const edge =
          gx === 0 ||
          gx === w - 1 ||
          gy === 0 ||
          gy === h - 1 ||
          !maskArr[i - 1] ||
          !maskArr[i + 1] ||
          !maskArr[i - w] ||
          !maskArr[i + w];
        const o = ((h - 1 - gy) * w + gx) * 4;
        img.data[o] = edge ? 140 : 32;
        img.data[o + 1] = edge ? 156 : 40;
        img.data[o + 2] = edge ? 176 : 52;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, [map]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !clip) return;
    const cw = REPLAY_CW;
    const ch = Math.round((cw * map.h) / map.w);
    const scale = cw / map.w;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (cv.width !== targetW || cv.height !== targetH) {
      cv.width = targetW;
      cv.height = targetH;
    }

    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, cw, ch);

    const toX = (x: number) => ((x - map.x0) / map.cell) * scale;
    const toY = (y: number) => (map.h - (y - map.y0) / map.cell) * scale;

    // Sites + static label obstacles
    const obstacles: ReplayObstacle[] = [];
    map.sites.forEach((s) => {
      const sx = toX(s.x);
      const sy = toY(s.y);
      obstacles.push({ x: sx, y: sy, r: 14 });
      obstacles.push({ x: sx, y: sy + 20, r: 6, hw: 24, hh: 7 });
      ctx.beginPath();
      ctx.arc(sx, sy, 12, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(13,17,23,0.65)";
      ctx.fill();
      ctx.strokeStyle = "rgba(201,211,224,0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "rgba(238,243,249,0.9)";
      ctx.font = "700 10px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.name.charAt(0), sx, sy + 0.5);
      ctx.font = "600 9.5px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = "rgba(215,225,238,0.8)";
      ctx.fillText(`${s.name} Site`, sx, sy + 20);
    });

    // Spawn micro labels
    ctx.font = "600 9px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    const clampX = (x: number) => Math.min(Math.max(x, 38), cw - 38);
    const clampY = (y: number) => Math.min(Math.max(y, 12), ch - 12);
    ctx.fillStyle = "rgba(233,160,122,0.75)";
    ctx.fillText("ATK SPAWN", clampX(toX(map.spawns.attacker[0])), clampY(toY(map.spawns.attacker[1])));
    ctx.fillStyle = "rgba(143,186,240,0.75)";
    ctx.fillText("DEF SPAWN", clampX(toX(map.spawns.defender[0])), clampY(toY(map.spawns.defender[1])));

    // Events up to current t
    const active = clip.events.filter((e) => e.t <= t);
    const lastPosByAgent = new Map<string, { x: number; y: number; wx: number; wy: number; t: number; side: 0 | 1; agent: string }>();
    let cueEvt: (typeof active)[number] | null = null;
    let plantEvt: (typeof active)[number] | null = null;

    // Draw subtle motion trails between consecutive pos samples per (side, agent)
    for (const e of active) {
      if (e.kind === "cue" && !cueEvt) cueEvt = e;
      if (e.kind === "plant") plantEvt = e;
      if (e.kind !== "pos") continue;
      const key = `${e.side}:${e.agent}`;
      const px = toX(e.x);
      const py = toY(e.y);
      const prev = lastPosByAgent.get(key);
      if (prev && e.t - prev.t > 0 && e.t - prev.t <= 8 && Math.hypot(e.x - prev.wx, e.y - prev.wy) <= 2200) {
        const segAlpha = Math.max(0.14, 0.55 - (t - e.t) / 28);
        ctx.strokeStyle = e.side === 0 ? `rgba(231,102,36,${segAlpha})` : `rgba(51,140,237,${segAlpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
      lastPosByAgent.set(key, { x: px, y: py, wx: e.x, wy: e.y, t: e.t, side: e.side, agent: e.agent });
    }

    // Dashed amber cue -> plant connector once the plant lands
    if (cueEvt && plantEvt) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(240, 179, 50, 0.65)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(toX(cueEvt.x), toY(cueEvt.y));
      ctx.lineTo(toX(plantEvt.x), toY(plantEvt.y));
      ctx.stroke();
      ctx.restore();
    }

    const rawLabels: ReplayLabelInput[] = [];

    for (const e of active) {
      const x = toX(e.x);
      const y = toY(e.y);
      const age = t - e.t;
      const fade = Math.max(0.22, 1 - age / 14);
      const teamCol = e.side === 0 ? "#e76624" : "#338ced";

      if (e.kind === "cue") {
        // Highlighted Tell cue pulse in amber
        const pr = 8 + Math.min(26, age * 4);
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(240, 179, 50, ${Math.max(0.15, 0.9 - age / 16)})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#f0b332";
        ctx.fill();
        const flip = x > cw * 0.62;
        rawLabels.push({
          text: `TELL CUE: ${formatCueText(e.agent, e.label)}`,
          x: flip ? x - 9 : x + 9,
          y: y - 6,
          color: "#ffe59e",
          align: flip ? "right" : "left",
          font: "600 10px ui-sans-serif, system-ui, sans-serif",
          priority: 3,
        });
      } else if (e.kind === "plant") {
        const pr = 10 + Math.min(20, age * 3);
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(10, 172, 35, ${Math.max(0.25, 1 - age / 18)})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#4fe068";
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        const flip = x > cw * 0.62;
        rawLabels.push({
          text: formatPlantCanvasLabel(e.label),
          x: flip ? x - 9 : x + 9,
          y: y + 3,
          color: "#4fe068",
          align: flip ? "right" : "left",
          font: "700 10px ui-sans-serif, system-ui, sans-serif",
          priority: 2,
        });
      } else if (e.kind === "kill") {
        ctx.strokeStyle = "#00d4aa";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4);
        ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4);
        ctx.stroke();
      } else if (e.kind === "cast") {
        ctx.globalAlpha = fade;
        ctx.fillStyle = teamCol;
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (age < 4) {
          const flip = x > cw * 0.62;
          rawLabels.push({
            text: `${agentTitle(e.agent)} ${e.label}`,
            x: flip ? x - 6 : x + 6,
            y: y + 2,
            color: "#dbe5f0",
            align: flip ? "right" : "left",
            font: "500 9.5px ui-sans-serif, system-ui, sans-serif",
            priority: 1,
          });
        }
      } else {
        ctx.globalAlpha = Math.max(0.14, fade * 0.45);
        ctx.fillStyle = teamCol;
        ctx.beginPath();
        ctx.arc(x, y, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Crisp current player tokens on top
    for (const p of lastPosByAgent.values()) {
      obstacles.push({ x: p.x, y: p.y, r: 7 });
      const isCueAgent = cueEvt != null && p.side === cueEvt.side && p.agent === cueEvt.agent;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = p.side === 0 ? "#e76624" : "#338ced";
      ctx.fill();
      ctx.lineWidth = isCueAgent ? 2 : 1.4;
      ctx.strokeStyle = isCueAgent ? "#ffe59e" : "#e8edf3";
      ctx.stroke();
      ctx.fillStyle = "#0b0f14";
      ctx.font = "800 7.5px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText((p.agent || "?").charAt(0).toUpperCase(), p.x, p.y + 0.4);
    }

    // Collision-resolved floating event labels above player tokens (paint highest priority last)
    const placedLabels = placeReplayLabels(rawLabels, obstacles, cw, ch);
    ctx.save();
    ctx.textBaseline = "middle";
    for (let i = placedLabels.length - 1; i >= 0; i--) {
      const lbl = placedLabels[i];
      ctx.font = lbl.font;
      drawHaloText(ctx, lbl.text, lbl.x, lbl.y, lbl.color, lbl.align);
    }
    ctx.restore();

    // Top-left clock / phase HUD pill
    const phaseLabel = t < 0
      ? "BUY PHASE"
      : plantEvt
        ? `+${t.toFixed(1)}s · SITE PLANT`
        : cueEvt
          ? `+${t.toFixed(1)}s · TELL CUE ACTIVE`
          : `+${t.toFixed(1)}s · EARLY SETUP`;
    ctx.font = "600 10.5px ui-sans-serif, system-ui, sans-serif";
    const pillW = ctx.measureText(phaseLabel).width + 18;
    ctx.fillStyle = "rgba(11, 15, 20, 0.85)";
    ctx.beginPath();
    ctx.roundRect(10, 10, pillW, 22, 6);
    ctx.fill();
    ctx.strokeStyle = plantEvt ? "rgba(79,224,104,0.6)" : cueEvt ? "rgba(240,179,50,0.65)" : "rgba(154,166,182,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = plantEvt ? "#6be87f" : cueEvt ? "#ffe59e" : "#e8edf3";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(phaseLabel, 19, 21.5);
  }, [base, clip, map, t]);

  if (!clip) return null;

  const keyMarkers = clip.events.filter((e) => e.kind === "cue" || e.kind === "plant");
  const spanT = Math.max(0.001, endT - MIN_T);
  const fmtJumpT = (sec: number) => {
    const r = Math.round(sec) || 0;
    return r >= 0 ? `+${r}s` : `−${Math.abs(r)}s`;
  };
  const roundedT = Math.round(t) || 0;
  const absT = Math.abs(roundedT);
  const unit = absT === 1 ? "second" : "seconds";
  const scrubberValueText =
    t < 0
      ? roundedT < 0
        ? `Buy phase (−${absT} ${unit})`
        : "Buy phase"
      : `${roundedT} ${unit}`;

  const recentFeed = clip.events
    .filter((e) => e.t <= t && e.kind !== "pos")
    .slice(-5)
    .reverse();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal replay-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="replay-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="replay-title-row">
              <h3 id="replay-modal-title" style={{ margin: 0 }}>
                2D Round Replay{" "}
                <small>{demoNote ? "synthetic preview" : "event-based · judge login only"}</small>
              </h3>
              {demoNote && <span className="demo-badge">{demoNote}</span>}
            </div>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12.5 }}>{title}</p>
          </div>
          <button ref={closeBtnRef} type="button" className="btn-close" onClick={onClose} aria-label="Close replay">✕</button>
        </div>

        <div className="replay-clips">
          {clips.map((c, i) => (
            <button
              type="button"
              key={i}
              className={i === clipIdx ? "chip on" : "chip"}
              aria-pressed={i === clipIdx}
              onClick={() => selectClip(i)}
            >
              Example {i + 1} ({c.round}) · {c.won ? "ATK won" : "DEF won"}
            </button>
          ))}
        </div>

        <div className="replay-body">
          <div className="replay-canvas-wrap">
            <canvas ref={canvasRef} role="img" aria-label={`2D round replay on ${mapTitle(map.map)}: ${title}`} />
            <div className="legend" style={{ marginTop: 8 }}>
              <span><i className="dot" style={{ background: "#f0b332" }} />Tell cue</span>
              <span><i className="dot" style={{ background: "#e76624" }} />Attack event</span>
              <span><i className="dot" style={{ background: "#338ced" }} />Defence event</span>
              <span><i className="dot" style={{ background: "#4fe068" }} />Plant</span>
              <span><i className="cross" style={{ color: "#00d4aa" }}>×</i>Kill</span>
            </div>
          </div>
          <div className="replay-feed">
            <h4>Event feed <small>t = {fmtSignedT(t)}</small></h4>
            {recentFeed.length === 0 && <p className="muted" style={{ fontSize: 12 }}>Waiting for cues…</p>}
            {recentFeed.map((e, i) => {
              let text: string;
              if (e.kind === "cue") {
                text = `TELL ${formatCueText(e.agent, e.label)}`;
              } else if (e.kind === "plant") {
                const clean = cleanPlantSite(e.label);
                text = ["PLANT", e.agent ? agentTitle(e.agent) : "", clean ? `${clean} Site` : ""]
                  .filter(Boolean)
                  .join(" ");
              } else {
                text = `${e.kind === "kill" ? "KILL " : ""}${e.agent ? `${agentTitle(e.agent)} ` : ""}${e.label}`;
              }
              return (
                <div key={i} className={`feed-row k-${e.kind}`}>
                  <span className="feed-t">{fmtFeedT(e.t)}</span>
                  <span>{text}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="replay-jumps">
          {cueEvt && (
            <button
              type="button"
              className="chip replay-jump-cue"
              onClick={() => {
                playingRef.current = false;
                setPlaying(false);
                setClampedT(cueEvt.t + 0.2, endT);
              }}
            >
              Jump to Cue ({fmtJumpT(cueEvt.t)})
            </button>
          )}
          {plantEvt && (
            <button
              type="button"
              className="chip replay-jump-plant"
              onClick={() => {
                playingRef.current = false;
                setPlaying(false);
                setClampedT(plantEvt.t + 0.2, endT);
              }}
            >
              Jump to Plant ({fmtJumpT(plantEvt.t)})
            </button>
          )}
          <button
            type="button"
            className="chip replay-save-btn"
            aria-label="Save replay frame as PNG"
            onClick={handleSaveFramePng}
          >
            {frameExportState === "done" ? "Saved PNG!" : frameExportState === "error" ? "Export failed" : "Save frame PNG"}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {frameExportState === "done"
              ? "Saved replay frame as PNG."
              : frameExportState === "error"
                ? "Failed to save replay frame PNG."
                : ""}
          </span>
        </div>

        <div className="replay-controls">
          <button type="button" className="btn" onClick={togglePlay}>
            {playing ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const shouldPlay = !prefersReducedMotion();
              setClampedT(MIN_T, endT);
              playingRef.current = shouldPlay;
              setPlaying(shouldPlay);
            }}
          >
            Restart
          </button>
          <div className="replay-scrubber-wrap">
            <div className="replay-track-markers" aria-hidden="true">
              {keyMarkers.map((evt, i) => {
                const leftPct = Math.max(0, Math.min(100, ((evt.t - MIN_T) / spanT) * 100));
                return (
                  <span
                    key={`${evt.kind}-${i}`}
                    className={`replay-marker ${evt.kind}`}
                    style={{ left: `${leftPct}%` }}
                    title={`${evt.kind === "cue" ? "Tell cue" : "Plant"} at ${fmtJumpT(evt.t)}`}
                  />
                );
              })}
            </div>
            <input
              type="range"
              aria-label="Replay timeline scrubber"
              aria-valuetext={scrubberValueText}
              min={MIN_T}
              max={endT}
              step={0.5}
              value={t}
              onChange={(e) => {
                playingRef.current = false;
                setPlaying(false);
                setClampedT(Number(e.target.value), endT);
              }}
              style={{ width: "100%" }}
            />
          </div>
          <span className="t-readout">{t >= 0 ? `${t.toFixed(0)}s` : "Buy"}</span>
          <div className="seg" style={{ width: 132 }} role="group" aria-label="Playback speed">
            {[0.5, 1, 2].map((s) => (
              <button type="button" key={s} className={speed === s ? "on" : ""} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
