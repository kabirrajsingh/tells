"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { composeExportBanner } from "@/lib/exportMap";
import type { DecodedMap } from "@/lib/types";

export type MarkShape = "dot" | "ring" | "cross" | "diamond";

export interface Mark {
  x: number;
  y: number;
  color: string;
  shape?: MarkShape;
  r?: number;
  x2?: number | null; // far end of a wire (trapwire)
  y2?: number | null;
  ax?: number; // aim-ray origin (cast position)
  ay?: number;
  arrow?: boolean;
  dim?: boolean;
  tip?: string;
}

export interface Heat {
  values: Float32Array; // row-major, same orientation as the map grid (row 0 = lowest y)
  w: number;
  h: number;
  factor: number; // heat cell = factor × map cell
  color: [number, number, number];
}

interface Props {
  map: DecodedMap;
  marks?: Mark[];
  heat?: Heat | null;
  showRays?: boolean;
  showPoints?: boolean;
  showZones?: boolean;
  highlightZones?: number[];
  highlightSite?: number | null;
  caption?: React.ReactNode;
  exportMeta?: { filename: string; title: string; subtitle: string };
}

function edgeColour(v: number): [number, number, number] {
  const t = Math.pow(v / 255, 0.55);
  return [26 + t * 34, 33 + t * 38, 43 + t * 44];
}

export default function MapCanvas({
  map, marks = [], heat, showRays = false, showPoints = true, showZones = true, highlightZones = [], highlightSite = null, caption, exportMeta,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(640);
  const [vh, setVh] = useState(900);
  const [hover, setHover] = useState<{ x: number; y: number; tip: string } | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [ttPos, setTtPos] = useState<{ left: number; top: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [exportState, setExportState] = useState<"idle" | "done" | "error">("idle");
  const dragRef = useRef<{ x: number; y: number; px: number; py: number; pointerId: number } | null>(null);
  const zoomRef = useRef(1);
  const applyZoomRef = useRef<(nextRaw: number) => void>(() => {});
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) clearTimeout(exportTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (exportTimerRef.current) {
      clearTimeout(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    setExportState("idle");
  }, [exportMeta?.filename, exportMeta?.title, exportMeta?.subtitle]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;
    setDragging(false);
  }, [map.map]);

  useEffect(() => {
    setHover(null);
  }, [map, marks, zoom]);

  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const base = useMemo(() => {
    const { w, h, maskArr, densityArr, zoneArr } = map;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const i = gy * w + gx;
        const o = ((h - 1 - gy) * w + gx) * 4;
        if (!maskArr[i]) continue;
        const edge =
          gx === 0 || !maskArr[i - 1] ||
          gx === w - 1 || !maskArr[i + 1] ||
          gy === 0 || !maskArr[i - w] ||
          gy === h - 1 || !maskArr[i + w];
        let [r, g, b] = edgeColour(densityArr[i]);
        if (edge) {
          [r, g, b] = [150, 164, 184];
        } else if (
          (gx < w - 1 && maskArr[i + 1] && zoneArr[i + 1] !== zoneArr[i]) ||
          (gy < h - 1 && maskArr[i + w] && zoneArr[i + w] !== zoneArr[i])
        ) {
          r += 14; g += 16; b += 20;
        }
        img.data[o] = r;
        img.data[o + 1] = g;
        img.data[o + 2] = b;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, [map]);

  const highlight = useMemo(() => {
    if (!highlightZones.length) return null;
    const { w, h, maskArr, zoneArr } = map;
    const set = new Set(highlightZones);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const i = gy * w + gx;
        if (!maskArr[i] || !set.has(zoneArr[i])) continue;
        const o = ((h - 1 - gy) * w + gx) * 4;
        img.data[o] = 51;
        img.data[o + 1] = 140;
        img.data[o + 2] = 237;
        img.data[o + 3] = 90;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, [map, highlightZones]);

  const heatLayer = useMemo(() => {
    if (!heat) return null;
    const { values, w, h, color } = heat;
    let max = 0;
    for (const v of values) if (v > max) max = v;
    if (max <= 0) return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const v = values[gy * w + gx] / max;
        if (v < 0.04) continue;
        const o = ((h - 1 - gy) * w + gx) * 4;
        img.data[o] = color[0];
        img.data[o + 1] = color[1];
        img.data[o + 2] = color[2];
        img.data[o + 3] = Math.round(235 * Math.pow(v, 0.7));
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, [heat]);

  const maxH = Math.max(360, vh - 230);
  const scale = width > 0 ? Math.min(width / map.w, maxH / map.h) : 1;
  const cw = Math.max(0, Math.floor(map.w * scale));
  const ch = Math.max(0, Math.floor(map.h * scale));
  const toX = (x: number) => ((x - map.x0) / map.cell) * scale;
  const toY = (y: number) => (map.h - (y - map.y0) / map.cell) * scale;

  useLayoutEffect(() => {
    if (!hover) {
      setTtPos(null);
      return;
    }
    const el = tooltipRef.current;
    const ttW = el?.offsetWidth ?? 240;
    const ttH = el?.offsetHeight ?? 64;
    let left = hover.x + 14;
    if (left + ttW > cw - 8) left = hover.x - 14 - ttW;
    let top = hover.y + 10;
    if (top + ttH > ch - 8) top = hover.y - 10 - ttH;
    left = Math.max(8, Math.min(Math.max(8, cw - ttW - 8), left));
    top = Math.max(8, Math.min(Math.max(8, ch - ttH - 8), top));
    setTtPos({ left, top });
  }, [hover, cw, ch]);

  useEffect(() => {
    if (zoom <= 1.001) {
      setPan((p) => (p.x === 0 && p.y === 0 ? p : { x: 0, y: 0 }));
      return;
    }
    const maxPanX = cw * (zoom - 1) * 0.55;
    const maxPanY = ch * (zoom - 1) * 0.55;
    setPan((p) => {
      const nx = Math.max(-maxPanX, Math.min(maxPanX, p.x));
      const ny = Math.max(-maxPanY, Math.min(maxPanY, p.y));
      return nx === p.x && ny === p.y ? p : { x: nx, y: ny };
    });
  }, [cw, ch, zoom]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || cw <= 0 || ch <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (cv.width !== targetW || cv.height !== targetH) {
      cv.width = targetW;
      cv.height = targetH;
    }
    cv.style.width = `${cw}px`;
    cv.style.height = `${ch}px`;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    ctx.translate(cw / 2 + pan.x, ch / 2 + pan.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-cw / 2, -ch / 2);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, cw, ch);
    if (highlight) ctx.drawImage(highlight, 0, 0, cw, ch);
    if (heatLayer) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(heatLayer, 0, 0, cw, ch);
    }

    const rInv = Math.pow(zoom, 0.35);
    const orderedMarks = marks.some((m) => m.dim)
      ? [...marks.filter((m) => m.dim), ...marks.filter((m) => !m.dim)]
      : marks;

    if (showRays) {
      ctx.lineWidth = 1 / Math.sqrt(zoom);
      for (const m of orderedMarks) {
        if (m.ax === undefined || m.ay === undefined) continue;
        const ox = toX(m.ax);
        const oy = toY(m.ay);
        ctx.globalAlpha = m.dim ? 0.22 : 1;
        ctx.strokeStyle = m.color + "55";
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(toX(m.x), toY(m.y));
        ctx.stroke();
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.2 / rInv, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    for (const m of orderedMarks) {
      if (!showPoints && !m.arrow) continue;
      const x = toX(m.x);
      const y = toY(m.y);
      const r = (m.r ?? 3.5) / rInv;
      ctx.globalAlpha = m.dim ? 0.22 : 1;
      if (m.x2 != null && m.y2 != null) {
        const tx = toX(m.x2);
        const ty = toY(m.y2);
        if (m.arrow) {
          const dx = tx - x;
          const dy = ty - y;
          const dist = Math.hypot(dx, dy);
          const pad = 16 / rInv;
          if (dist > pad + 2 / rInv) {
            const ux = dx / dist;
            const uy = dy / dist;
            const ex = tx - ux * pad;
            const ey = ty - uy * pad;
            ctx.strokeStyle = m.color;
            ctx.lineWidth = (m.dim ? 1.8 : 2.4) / rInv;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            const headLen = 8 / rInv;
            const headW = 4.5 / rInv;
            ctx.fillStyle = m.color;
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(ex - ux * headLen - uy * headW, ey - uy * headLen + ux * headW);
            ctx.lineTo(ex - ux * headLen + uy * headW, ey - uy * headLen - ux * headW);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 2 / rInv;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
      }
      ctx.fillStyle = m.color;
      ctx.strokeStyle = "#0d1117";
      ctx.lineWidth = 1.4 / rInv;
      ctx.beginPath();
      switch (m.shape ?? "dot") {
        case "ring":
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 2 / rInv;
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
          continue;
        case "cross":
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 2 / rInv;
          ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
          ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
          ctx.stroke();
          continue;
        case "diamond":
          ctx.moveTo(x, y - r - 1 / rInv); ctx.lineTo(x + r + 1 / rInv, y); ctx.lineTo(x, y + r + 1 / rInv); ctx.lineTo(x - r - 1 / rInv, y);
          ctx.closePath();
          break;
        default:
          ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(11,15,20,0.88)";
    ctx.lineWidth = 3 / rInv;
    if (showZones) {
      const fz = Math.max(7, 10 / Math.pow(zoom, 0.3));
      ctx.font = `500 ${fz}px ui-sans-serif, system-ui, sans-serif`;
      for (const z of map.zones) {
        if (map.sites.some((s) => Math.hypot(s.x - z.x, s.y - z.y) < 50) || z.name.endsWith("Spawn")) continue;
        const zx = toX(z.x);
        const zy = toY(z.y);
        ctx.strokeText(z.name, zx, zy);
        ctx.fillStyle = highlightZones.includes(z.id) ? "#cfe3ff" : "rgba(215,225,238,0.78)";
        ctx.fillText(z.name, zx, zy);
      }
    }
    map.sites.forEach((s, i) => {
      const x = toX(s.x);
      const y = toY(s.y);
      ctx.beginPath();
      ctx.arc(x, y, 13 / rInv, 0, Math.PI * 2);
      ctx.fillStyle = highlightSite === i ? "rgba(231,102,36,0.35)" : "rgba(13,17,23,0.68)";
      ctx.fill();
      ctx.lineWidth = (highlightSite === i ? 2.5 : 1.5) / rInv;
      ctx.strokeStyle = highlightSite === i ? "#e76624" : "#c9d3e0";
      ctx.stroke();
      ctx.fillStyle = "#eef3f9";
      ctx.font = `700 ${11 / rInv}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(s.name.charAt(0), x, y + 0.5);
      ctx.font = `600 ${11 / rInv}px ui-sans-serif, system-ui, sans-serif`;
      ctx.strokeStyle = "rgba(11,15,20,0.88)";
      ctx.lineWidth = 3 / rInv;
      ctx.strokeText(`${s.name} Site`, x, y + 23 / rInv);
      ctx.fillText(`${s.name} Site`, x, y + 23 / rInv);
    });
    ctx.font = `600 ${10 / rInv}px ui-sans-serif, system-ui, sans-serif`;
    ctx.strokeStyle = "rgba(11,15,20,0.88)";
    ctx.lineWidth = 3 / rInv;
    const clampX = (x: number) => Math.min(Math.max(x, 48), cw - 48);
    const clampY = (y: number) => Math.min(Math.max(y, 10), ch - 10);
    const atkX = clampX(toX(map.spawns.attacker[0]));
    const atkY = clampY(toY(map.spawns.attacker[1]));
    ctx.strokeText("ATTACKER SPAWN", atkX, atkY);
    ctx.fillStyle = "#e9a07a";
    ctx.fillText("ATTACKER SPAWN", atkX, atkY);
    const defX = clampX(toX(map.spawns.defender[0]));
    const defY = clampY(toY(map.spawns.defender[1]));
    ctx.strokeText("DEFENDER SPAWN", defX, defY);
    ctx.fillStyle = "#8fbaf0";
    ctx.fillText("DEFENDER SPAWN", defX, defY);
    ctx.restore();

    // fixed-position scale bar
    const px10 = (1000 / map.cell) * scale * zoom;
    ctx.strokeStyle = "#9aa6b6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, ch - 14);
    ctx.lineTo(12 + px10, ch - 14);
    ctx.stroke();
    ctx.fillStyle = "#9aa6b6";
    ctx.textAlign = "left";
    ctx.font = "500 10px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("10 m", 16 + px10, ch - 14);
  }, [base, highlight, heatLayer, marks, map, cw, ch, scale, zoom, pan, showRays, showPoints, showZones, highlightZones, highlightSite]);

  function clampPan(px: number, py: number, z: number): { x: number; y: number } {
    if (z <= 1.001) return { x: 0, y: 0 };
    const maxPanX = cw * (z - 1) * 0.55;
    const maxPanY = ch * (z - 1) * 0.55;
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, px)),
      y: Math.max(-maxPanY, Math.min(maxPanY, py)),
    };
  }

  function applyZoom(nextRaw: number) {
    const next = Math.max(1, Math.min(3.5, nextRaw));
    zoomRef.current = next;
    setZoom(next);
    setPan((p) => clampPan(p.x, p.y, next));
    if (next <= 1.01) {
      dragRef.current = null;
      setDragging(false);
    }
  }

  function resetView() {
    zoomRef.current = 1;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;
    setDragging(false);
  }

  function handleExportPng() {
    if (exportTimerRef.current) clearTimeout(exportTimerRef.current);
    const cv = canvasRef.current;
    if (!cv || !exportMeta || cw <= 0 || ch <= 0) {
      setExportState("error");
      exportTimerRef.current = setTimeout(() => {
        exportTimerRef.current = null;
        setExportState("idle");
      }, 2000);
      return;
    }
    let a: HTMLAnchorElement | null = null;
    try {
      const scale = cv.width / cw;
      const banner = composeExportBanner(exportMeta.title, exportMeta.subtitle);
      const out = document.createElement("canvas");
      const barPx = Math.round(banner.barHeight * scale);
      const footerH = heatLayer && heat ? 28 : 0;
      const footerPx = Math.round(footerH * scale);
      out.width = cv.width;
      out.height = cv.height + barPx + footerPx;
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
      if (footerH > 0 && heat) {
        const [r, g, b] = heat.color;
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const fy = banner.barHeight + ch;
        ctx.fillStyle = "#0d1117";
        ctx.fillRect(0, fy, cw, footerH);
        ctx.fillStyle = "#1e2733";
        ctx.fillRect(0, fy, cw, Math.max(1, 1 / scale));
        ctx.font = "500 9.5px system-ui, -apple-system, sans-serif";
        const gap = 6;
        const gw = 44;
        const gh = 6;
        const lowLabel = "Low";
        const highLabel = cw < 200 ? "High" : "High density";
        const lowW = ctx.measureText(lowLabel).width;
        const highW = ctx.measureText(highLabel).width;
        const totalW = lowW + gap + gw + gap + highW;
        const startX = Math.max(8, (cw - totalW) / 2);
        const midY = fy + footerH / 2;
        ctx.fillStyle = "#9aa6b6";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(lowLabel, startX, midY);
        const gx = startX + lowW + gap;
        const gy = midY - gh / 2;
        const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
        grad.addColorStop(0, `rgba(${r},${g},${b},0.14)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0.92)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(gx, gy, gw, gh, 3);
        ctx.fill();
        ctx.fillStyle = "#9aa6b6";
        ctx.fillText(highLabel, gx + gw + gap, midY);
        ctx.restore();
      }
      a = document.createElement("a");
      a.download = exportMeta.filename;
      a.href = out.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      setExportState("done");
    } catch {
      setExportState("error");
    } finally {
      a?.remove();
    }
    exportTimerRef.current = setTimeout(() => {
      exportTimerRef.current = null;
      setExportState("idle");
    }, 2000);
  }

  zoomRef.current = zoom;
  applyZoomRef.current = applyZoom;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && zoomRef.current <= 1.001) return;
      if (e.deltaY === 0) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      applyZoomRef.current(zoomRef.current * factor);
    };
    cv.addEventListener("wheel", handleWheel, { passive: false });
    return () => cv.removeEventListener("wheel", handleWheel);
  }, []);

  function screenToWorld(mx: number, my: number): [number, number] {
    const ux = (mx - cw / 2 - pan.x) / zoom + cw / 2;
    const uy = (my - ch / 2 - pan.y) / zoom + ch / 2;
    return [ux, uy];
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (zoom <= 1.01 || e.button !== 0) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, pointerId: e.pointerId };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (dragRef.current) {
      setPan(
        clampPan(
          dragRef.current.px + (e.clientX - dragRef.current.x),
          dragRef.current.py + (e.clientY - dragRef.current.y),
          zoom,
        ),
      );
      setHover(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const [wx, wy] = screenToWorld(mx, my);
    let best: Mark | null = null;
    let bd = 10 / zoom;
    for (const m of marks) {
      if (!m.tip || (!showPoints && !m.arrow)) continue;
      const d = Math.hypot(toX(m.x) - wx, toY(m.y) - wy);
      if (d >= 10 / zoom) continue;
      const replaces = !best || (Boolean(best.dim) && !m.dim) || (Boolean(best.dim) === Boolean(m.dim) && d < bd);
      if (replaces) {
        bd = d;
        best = m;
      }
    }
    setHover(best ? { x: mx, y: my, tip: best.tip! } : null);
  }

  function onUp(e?: React.PointerEvent<HTMLCanvasElement>) {
    if (e && dragRef.current != null && e.currentTarget.hasPointerCapture(dragRef.current.pointerId)) {
      e.currentTarget.releasePointerCapture(dragRef.current.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      applyZoom(zoom * 1.25);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      applyZoom(zoom / 1.25);
    } else if (e.key === "0") {
      e.preventDefault();
      resetView();
    } else if (zoom > 1.01 && e.key === "ArrowLeft") {
      e.preventDefault();
      setPan((p) => clampPan(p.x + 48, p.y, zoom));
    } else if (zoom > 1.01 && e.key === "ArrowRight") {
      e.preventDefault();
      setPan((p) => clampPan(p.x - 48, p.y, zoom));
    } else if (zoom > 1.01 && e.key === "ArrowUp") {
      e.preventDefault();
      setPan((p) => clampPan(p.x, p.y + 48, zoom));
    } else if (zoom > 1.01 && e.key === "ArrowDown") {
      e.preventDefault();
      setPan((p) => clampPan(p.x, p.y - 48, zoom));
    }
  }

  return (
    <div ref={wrapRef} className="map-wrap">
      <div className="map-stage-outer" style={{ width: cw }}>
        <div
          className={`map-stage${zoom > 1.01 ? " zoomed" : ""}${dragging && zoom > 1.01 ? " dragging" : ""}`}
          style={{ width: cw, height: ch, overflow: "hidden" }}
          tabIndex={0}
          role="group"
          aria-label={`Interactive map ${map.map}. Use plus, minus, or zero to zoom, and arrow keys to pan when zoomed.`}
          onKeyDown={onKeyDown}
        >
          <canvas
            ref={canvasRef}
            style={{ cursor: zoom > 1.01 ? undefined : "default" }}
            onDoubleClick={() => { if (zoom > 1.01) resetView(); }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onLostPointerCapture={onUp}
            onMouseLeave={() => setHover(null)}
            role="img"
            aria-label={`Map ${map.map} drawn from player positions, with overlays`}
          />
          <div className="map-zoom no-print">
            <button type="button" onClick={() => applyZoom(zoom * 1.25)} title="Zoom in" aria-label="Zoom in">+</button>
            <button type="button" onClick={() => applyZoom(zoom / 1.25)} title="Zoom out" aria-label="Zoom out">−</button>
            {zoom > 1.01 && (
              <button type="button" onClick={resetView} title="Reset view" aria-label={`Reset zoom from ${zoom.toFixed(1)}x to 1x`}>
                {zoom.toFixed(1)}×
              </button>
            )}
            {exportMeta && (
              <>
                <button
                  type="button"
                  className="map-export-btn"
                  aria-label="Export tactical map as PNG"
                  title="Download labeled map PNG for prep decks"
                  onClick={handleExportPng}
                >
                  {exportState === "done" ? "✓" : exportState === "error" ? "!" : "PNG"}
                </button>
                <span className="sr-only" role="status" aria-live="polite">
                  {exportState === "done"
                    ? "Exported tactical map PNG."
                    : exportState === "error"
                      ? "Could not export map PNG."
                      : ""}
                </span>
              </>
            )}
          </div>
          {hover && (
            <div
              ref={tooltipRef}
              className="tooltip"
              style={{
                left: ttPos?.left ?? Math.max(8, Math.min(Math.max(8, cw - 248), hover.x + 14)),
                top: ttPos?.top ?? Math.max(8, Math.min(Math.max(8, ch - 72), hover.y + 10)),
                visibility: ttPos ? "visible" : "hidden",
              }}
            >
              {hover.tip.split("\n").map((l, i) => (
                <div key={i} className={i === 0 ? "tt-head" : undefined}>{l}</div>
              ))}
            </div>
          )}
        </div>
        {heatLayer && heat && (
          <div className="map-heat-legend no-print" aria-hidden="true">
            <span>Low</span>
            <span
              className="heat-ramp"
              style={{
                background: `linear-gradient(90deg, rgba(${heat.color[0]},${heat.color[1]},${heat.color[2]},0.14), rgba(${heat.color[0]},${heat.color[1]},${heat.color[2]},0.92))`,
              }}
            />
            <span>High density</span>
          </div>
        )}
      </div>
      {caption && <div className="map-caption">{caption}</div>}
    </div>
  );
}
