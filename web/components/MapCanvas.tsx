"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  showZones?: boolean;
  highlightZones?: number[];
  highlightSite?: number | null;
  caption?: React.ReactNode;
}

function edgeColour(v: number): [number, number, number] {
  const t = Math.pow(v / 255, 0.55);
  return [26 + t * 34, 33 + t * 38, 43 + t * 44];
}

export default function MapCanvas({
  map, marks = [], heat, showRays = false, showZones = true, highlightZones = [], highlightSite = null, caption,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<{ x: number; y: number; tip: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [map.map]);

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
        const edge = !maskArr[i - 1] || !maskArr[i + 1] || !maskArr[i - w] || !maskArr[i + w];
        let [r, g, b] = edgeColour(densityArr[i]);
        if (edge) {
          [r, g, b] = [150, 164, 184];
        } else if (
          (maskArr[i + 1] && zoneArr[i + 1] !== zoneArr[i]) ||
          (maskArr[i + w] && zoneArr[i + w] !== zoneArr[i])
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

  const maxH = typeof window !== "undefined" ? Math.max(420, window.innerHeight - 230) : 700;
  const scale = Math.min(width / map.w, maxH / map.h);
  const cw = Math.floor(map.w * scale);
  const ch = Math.floor(map.h * scale);
  const toX = (x: number) => ((x - map.x0) / map.cell) * scale;
  const toY = (y: number) => (map.h - (y - map.y0) / map.cell) * scale;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = cw * dpr;
    cv.height = ch * dpr;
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

    if (showRays) {
      ctx.lineWidth = 1 / Math.sqrt(zoom);
      for (const m of marks) {
        if (m.ax === undefined || m.ay === undefined) continue;
        ctx.strokeStyle = m.color + "55";
        ctx.beginPath();
        ctx.moveTo(toX(m.ax), toY(m.ay));
        ctx.lineTo(toX(m.x), toY(m.y));
        ctx.stroke();
      }
    }
    const rInv = Math.pow(zoom, 0.35);
    for (const m of marks) {
      const x = toX(m.x);
      const y = toY(m.y);
      const r = (m.r ?? 3.5) / rInv;
      if (m.x2 != null && m.y2 != null) {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 2 / rInv;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(toX(m.x2), toY(m.y2));
        ctx.stroke();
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

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (showZones) {
      const fz = Math.max(7, 10 / Math.pow(zoom, 0.3));
      ctx.font = `500 ${fz}px ui-sans-serif, system-ui, sans-serif`;
      for (const z of map.zones) {
        if (map.sites.some((s) => Math.hypot(s.x - z.x, s.y - z.y) < 50) || z.name.endsWith("Spawn")) continue;
        ctx.fillStyle = highlightZones.includes(z.id) ? "#cfe3ff" : "rgba(215,225,238,0.68)";
        ctx.fillText(z.name, toX(z.x), toY(z.y));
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
      ctx.fillText(`${s.name} Site`, x, y + 23 / rInv);
    });
    ctx.font = `600 ${10 / rInv}px ui-sans-serif, system-ui, sans-serif`;
    const clampX = (x: number) => Math.min(Math.max(x, 48), cw - 48);
    const clampY = (y: number) => Math.min(Math.max(y, 10), ch - 10);
    ctx.fillStyle = "#e9a07a";
    ctx.fillText("ATTACKER SPAWN", clampX(toX(map.spawns.attacker[0])), clampY(toY(map.spawns.attacker[1])));
    ctx.fillStyle = "#8fbaf0";
    ctx.fillText("DEFENDER SPAWN", clampX(toX(map.spawns.defender[0])), clampY(toY(map.spawns.defender[1])));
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
  });

  function screenToWorld(mx: number, my: number): [number, number] {
    const ux = (mx - cw / 2 - pan.x) / zoom + cw / 2;
    const uy = (my - ch / 2 - pan.y) / zoom + ch / 2;
    return [ux, uy];
  }

  function onWheel(e: React.WheelEvent<HTMLCanvasElement>) {
    if (!e.ctrlKey && !e.metaKey && zoom === 1) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setZoom((z) => {
      const next = Math.max(1, Math.min(3.5, z * factor));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (zoom <= 1) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (dragRef.current) {
      setPan({
        x: dragRef.current.px + (e.clientX - dragRef.current.x),
        y: dragRef.current.py + (e.clientY - dragRef.current.y),
      });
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
      if (!m.tip) continue;
      const d = Math.hypot(toX(m.x) - wx, toY(m.y) - wy);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    setHover(best ? { x: mx, y: my, tip: best.tip! } : null);
  }

  function onUp() {
    dragRef.current = null;
  }

  return (
    <div ref={wrapRef} className="map-wrap">
      <div className="map-stage" style={{ width: cw, height: ch, overflow: "hidden" }}>
        <canvas
          ref={canvasRef}
          style={{ cursor: zoom > 1 ? "grab" : "default" }}
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onMouseLeave={() => { dragRef.current = null; setHover(null); }}
          role="img"
          aria-label={`Map ${map.map} drawn from player positions, with overlays`}
        />
        <div className="map-zoom no-print">
          <button onClick={() => setZoom((z) => Math.min(3.5, z * 1.25))} title="Zoom in">+</button>
          <button onClick={() => setZoom((z) => { const n = Math.max(1, z / 1.25); if (n === 1) setPan({ x: 0, y: 0 }); return n; })} title="Zoom out">−</button>
          {zoom > 1.01 && <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Reset view">1×</button>}
        </div>
        {hover && (
          <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 10 }}>
            {hover.tip.split("\n").map((l, i) => (
              <div key={i} className={i === 0 ? "tt-head" : undefined}>{l}</div>
            ))}
          </div>
        )}
      </div>
      {caption && <div className="map-caption">{caption}</div>}
    </div>
  );
}
