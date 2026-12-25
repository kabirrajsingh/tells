"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { loadIndex, loadMap } from "@/lib/data";
import { mapTitle } from "@/lib/format";
import type { DecodedMap, IndexDoc } from "@/lib/types";

export default function LabelPage() {
  const [index, setIndex] = useState<IndexDoc | null>(null);
  const [mapName, setMapName] = useState<string>("haven");
  const [map, setMap] = useState<DecodedMap | null>(null);
  const [siteNames, setSiteNames] = useState<Record<string, string>>({});
  const [zoneNames, setZoneNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<{ kind: "zone" | "site"; id: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadIndex()
      .then((ix) => {
        if (cancelled) return;
        setIndex(ix);
        if (ix.maps.length && !ix.maps.some((m) => m.name === mapName)) {
          setMapName(ix.maps[0].name);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load map index. Run the pipeline to generate web/public/data.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!mapName) return;
    let cancelled = false;
    setError(null);
    loadMap(mapName)
      .then((m) => {
        if (cancelled) return;
        setMap(m);
        const sn: Record<string, string> = {};
        m.sites.forEach((s) => { sn[s.name] = s.name; });
        setSiteNames(sn);
        const zn: Record<string, string> = {};
        m.zones.forEach((z) => { zn[String(z.id)] = z.name; });
        setZoneNames(zn);
        setSelected(null);
      })
      .catch(() => {
        if (!cancelled) setError(`Could not load map geometry for ${mapTitle(mapName)}.`);
      });
    return () => {
      cancelled = true;
    };
  }, [mapName]);

  const base = useMemo(() => {
    if (!map) return null;
    const { w, h, maskArr, zoneArr } = map;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const i = gy * w + gx;
        if (!maskArr[i]) continue;
        const o = ((h - 1 - gy) * w + gx) * 4;
        const isSel = selected?.kind === "zone" && zoneArr[i] === selected.id;
        const edge = !maskArr[i - 1] || !maskArr[i + 1] || !maskArr[i - w] || !maskArr[i + w];
        const border = (maskArr[i + 1] && zoneArr[i + 1] !== zoneArr[i]) || (maskArr[i + w] && zoneArr[i + w] !== zoneArr[i]);
        img.data[o] = isSel ? 51 : edge ? 155 : border ? 70 : 30;
        img.data[o + 1] = isSel ? 140 : edge ? 168 : border ? 82 : 38;
        img.data[o + 2] = isSel ? 237 : edge ? 190 : border ? 98 : 49;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }, [map, selected]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !map || !base) return;
    const cw = 680;
    const ch = Math.round((cw * map.h) / map.w);
    const scale = cw / map.w;
    const dpr = window.devicePixelRatio || 1;
    cv.width = cw * dpr;
    cv.height = ch * dpr;
    cv.style.width = `${cw}px`;
    cv.style.height = `${ch}px`;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, cw, ch);

    const toX = (x: number) => ((x - map.x0) / map.cell) * scale;
    const toY = (y: number) => (map.h - (y - map.y0) / map.cell) * scale;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    map.zones.forEach((z) => {
      ctx.font = selected?.kind === "zone" && selected.id === z.id ? "700 11px ui-sans-serif" : "500 10px ui-sans-serif";
      ctx.fillStyle = selected?.kind === "zone" && selected.id === z.id ? "#fff" : "rgba(210,220,235,0.85)";
      ctx.fillText(`${z.id}: ${zoneNames[String(z.id)] ?? z.name}`, toX(z.x), toY(z.y));
    });
    map.sites.forEach((s, i) => {
      const x = toX(s.x);
      const y = toY(s.y);
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = selected?.kind === "site" && selected.id === i ? "#e76624" : "rgba(13,17,23,0.75)";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "700 11px ui-sans-serif";
      ctx.fillText(siteNames[s.name] ?? s.name, x, y);
    });
  }, [map, base, selected, zoneNames, siteNames]);

  function onCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!map) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = rect.width / map.w;
    const gx = Math.floor((e.clientX - rect.left) / scale);
    const gy = Math.floor(map.h - (e.clientY - rect.top) / scale);
    if (gx < 0 || gx >= map.w || gy < 0 || gy >= map.h) return;
    const zid = map.zoneArr[gy * map.w + gx];
    if (zid >= 0) setSelected({ kind: "zone", id: zid });
  }

  function downloadJSON() {
    if (!map) return;
    const payload = {
      map: map.map,
      sites: siteNames,
      zones: zoneNames,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${map.map}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="doc" style={{ maxWidth: 1120 }}>
      <Link href="/">← Back to scouting view</Link>
      <h1>Callout Labeller <small>dev tool · export to pipeline/tells/callouts/</small></h1>
      <p className="muted">
        Click any zone on the map or edit names in the table below to replace auto-generated compass names with real
        VALORANT callouts (e.g. A Site, A Main, B Garage, Mid Courtyard), then download <code>&lt;map&gt;.json</code>.
      </p>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "14px 0" }}>
        <select aria-label="Select map to label" value={mapName} onChange={(e) => setMapName(e.target.value)} style={{ width: 200 }}>
          {(index?.maps ?? []).map((m) => (
            <option key={m.name} value={m.name}>{mapTitle(m.name)} ({m.games} games)</option>
          ))}
        </select>
        <button type="button" className="btn primary" disabled={!map} onClick={downloadJSON}>Download {mapName}.json</button>
      </div>

      <div className="label-grid">
        <div className="diagram" style={{ padding: 0, overflow: "hidden", margin: 0 }}>
          <canvas ref={canvasRef} onClick={onCanvasClick} role="img" aria-label={`Interactive callout map for ${mapTitle(mapName)}. Click a zone to rename it.`} style={{ cursor: "pointer", display: "block" }} />
        </div>
        <div className="panel" style={{ maxHeight: 680, overflowY: "auto" }}>
          <h4>Sites</h4>
          {(map?.sites ?? []).map((s, i) => (
            <label key={s.name} className="label-row">
              <span>{s.name}</span>
              <input
                type="text"
                value={siteNames[s.name] ?? ""}
                onFocus={() => setSelected({ kind: "site", id: i })}
                onChange={(e) => setSiteNames((prev) => ({ ...prev, [s.name]: e.target.value }))}
              />
            </label>
          ))}
          <h4>Zones</h4>
          {(map?.zones ?? []).map((z) => (
            <label key={z.id} className={`label-row${selected?.kind === "zone" && selected.id === z.id ? " active" : ""}`}>
              <span>#{z.id}</span>
              <input
                type="text"
                value={zoneNames[String(z.id)] ?? ""}
                onFocus={() => setSelected({ kind: "zone", id: z.id })}
                onChange={(e) => setZoneNames((prev) => ({ ...prev, [String(z.id)]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
