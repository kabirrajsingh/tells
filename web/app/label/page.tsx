"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { loadIndex, loadMap } from "@/lib/data";
import { mapTitle } from "@/lib/format";
import type { DecodedMap, IndexDoc } from "@/lib/types";

function compassSiteNames(sites: Array<{ x: number; y: number }>): string[] {
  if (sites.length === 1) return ["Site"];
  if (sites.length === 0) return [];
  const xs = sites.map((s) => s.x);
  const ys = sites.map((s) => s.y);
  const spreadX = Math.max(...xs) - Math.min(...xs);
  const spreadY = Math.max(...ys) - Math.min(...ys);
  const axis = spreadX >= spreadY ? "x" : "y";
  const order = sites
    .map((s, idx) => ({ idx, val: axis === "x" ? s.x : s.y }))
    .sort((a, b) => a.val - b.val)
    .map((o) => o.idx);
  let labels = axis === "x" ? ["West", "Centre", "East"] : ["South", "Centre", "North"];
  if (sites.length === 2) labels = [labels[0], labels[2]];
  const out = new Array<string>(sites.length).fill("");
  order.forEach((siteIdx, rank) => {
    out[siteIdx] = labels[rank] ?? `Site ${rank + 1}`;
  });
  return out;
}

export default function LabelPage() {
  const [index, setIndex] = useState<IndexDoc | null>(null);
  const [mapName, setMapName] = useState<string>("haven");
  const [map, setMap] = useState<DecodedMap | null>(null);
  const [baseSites, setBaseSites] = useState<Record<string, string>>({});
  const [baseZones, setBaseZones] = useState<Record<string, string>>({});
  const [siteNames, setSiteNames] = useState<Record<string, string>>({});
  const [zoneNames, setZoneNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<{ kind: "zone" | "site"; id: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDemo(new URLSearchParams(window.location.search).get("demo") === "1");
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
    setStatus(null);
    loadMap(mapName)
      .then((m) => {
        if (cancelled) return;
        setMap(m);
        const sn: Record<string, string> = {};
        m.sites.forEach((s, i) => { sn[String(i)] = s.name; });
        setBaseSites(sn);
        setSiteNames({ ...sn });
        const zn: Record<string, string> = {};
        m.zones.forEach((z) => { zn[String(z.id)] = z.name; });
        setBaseZones(zn);
        setZoneNames({ ...zn });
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
        const edge =
          gx === 0 || !maskArr[i - 1] ||
          gx === w - 1 || !maskArr[i + 1] ||
          gy === 0 || !maskArr[i - w] ||
          gy === h - 1 || !maskArr[i + w];
        const border =
          (gx < w - 1 && maskArr[i + 1] && zoneArr[i + 1] !== zoneArr[i]) ||
          (gy < h - 1 && maskArr[i + w] && zoneArr[i + w] !== zoneArr[i]);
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

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(11,15,20,0.9)";
    ctx.lineWidth = 3;
    map.zones.forEach((z) => {
      const label = `${z.id}: ${zoneNames[String(z.id)] ?? z.name}`;
      const zx = toX(z.x);
      const rawZy = toY(z.y);
      const nearSite = map.sites.some((s) => Math.hypot(toX(s.x) - zx, toY(s.y) - rawZy) < 20);
      const zy = nearSite ? rawZy + 22 : rawZy;
      ctx.font = selected?.kind === "zone" && selected.id === z.id ? "700 11px ui-sans-serif" : "500 10px ui-sans-serif";
      ctx.strokeText(label, zx, zy);
      ctx.fillStyle = selected?.kind === "zone" && selected.id === z.id ? "#fff" : "rgba(210,220,235,0.85)";
      ctx.fillText(label, zx, zy);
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
      ctx.fillText(siteNames[String(i)] ?? s.name, x, y);
    });
  }, [map, base, selected, zoneNames, siteNames]);

  function onCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!map) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const scale = rect.width / map.w;
    const toX = (x: number) => ((x - map.x0) / map.cell) * scale;
    const toY = (y: number) => (map.h - (y - map.y0) / map.cell) * scale;
    const hitSite = map.sites.findIndex((s) => Math.hypot(toX(s.x) - mx, toY(s.y) - my) < 16);
    if (hitSite >= 0) {
      setSelected({ kind: "site", id: hitSite });
      return;
    }
    const gx = Math.floor(mx / scale);
    const gy = Math.floor(map.h - my / scale);
    if (gx < 0 || gx >= map.w || gy < 0 || gy >= map.h) return;
    const zid = map.zoneArr[gy * map.w + gx];
    if (zid >= 0) setSelected({ kind: "zone", id: zid });
  }

  const editCount = useMemo(() => {
    let count = 0;
    for (const key of Object.keys(baseSites)) {
      if ((siteNames[key] ?? "") !== baseSites[key]) count += 1;
    }
    for (const key of Object.keys(baseZones)) {
      if ((zoneNames[key] ?? "") !== baseZones[key]) count += 1;
    }
    return count;
  }, [baseSites, baseZones, siteNames, zoneNames]);

  function resetNames() {
    setSiteNames({ ...baseSites });
    setZoneNames({ ...baseZones });
    setError(null);
    setStatus("Restored default site and zone names.");
  }

  async function handleImportJSON(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !map) return;

    setError(null);
    setStatus(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setError("Invalid JSON file. Choose a valid callout JSON with optional sites and zones objects.");
      return;
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setError("Invalid schema: expected a JSON object with sites and/or zones mappings.");
      return;
    }

    const doc = parsed as Record<string, unknown>;
    if (doc.map !== undefined && typeof doc.map !== "string") {
      setError("Invalid schema: map field must be a string when provided.");
      return;
    }
    if (typeof doc.map === "string" && doc.map !== map.map) {
      setError(`This file is for ${mapTitle(doc.map)}, not ${mapTitle(map.map)}. Switch maps before importing.`);
      return;
    }

    const hasSites = doc.sites !== undefined;
    const hasZones = doc.zones !== undefined;
    if (!hasSites && !hasZones) {
      setError("Invalid schema: JSON must include a sites or zones object.");
      return;
    }

    const siteUpdates: Record<string, string> = {};
    let appliedSites = 0;
    let skipped = 0;
    if (hasSites) {
      if (!doc.sites || typeof doc.sites !== "object" || Array.isArray(doc.sites)) {
        setError("Invalid schema: sites must be an object mapping site keys to string labels.");
        return;
      }
      const compass = compassSiteNames(map.sites);
      const compassByLower = new Map<string, string>();
      const currentByLower = new Map<string, string>();
      map.sites.forEach((_, i) => {
        const posKey = String(i);
        const compassLabel = compass[i]?.toLowerCase();
        if (compassLabel && !compassByLower.has(compassLabel)) {
          compassByLower.set(compassLabel, posKey);
        }
        const currentLabel = baseSites[posKey]?.toLowerCase();
        if (currentLabel && !currentByLower.has(currentLabel)) {
          currentByLower.set(currentLabel, posKey);
        }
      });
      for (const [key, val] of Object.entries(doc.sites as Record<string, unknown>)) {
        if (typeof val !== "string") {
          setError(`Invalid schema: sites["${key}"] must be a string.`);
          return;
        }
        let targetKey: string | undefined;
        if (Object.prototype.hasOwnProperty.call(baseSites, key)) {
          targetKey = key;
        } else {
          const lower = key.toLowerCase();
          targetKey = compassByLower.get(lower) ?? currentByLower.get(lower);
        }
        if (targetKey !== undefined) {
          siteUpdates[targetKey] = val;
          appliedSites += 1;
        } else {
          skipped += 1;
        }
      }
    }

    const zoneUpdates: Record<string, string> = {};
    let appliedZones = 0;
    if (hasZones) {
      if (!doc.zones || typeof doc.zones !== "object" || Array.isArray(doc.zones)) {
        setError("Invalid schema: zones must be an object mapping zone ids to string labels.");
        return;
      }
      for (const [key, val] of Object.entries(doc.zones as Record<string, unknown>)) {
        if (typeof val !== "string") {
          setError(`Invalid schema: zones["${key}"] must be a string.`);
          return;
        }
        if (Object.prototype.hasOwnProperty.call(baseZones, key)) {
          zoneUpdates[key] = val;
          appliedZones += 1;
        } else {
          skipped += 1;
        }
      }
    }

    const total = appliedSites + appliedZones;
    if (total === 0) {
      setError(`No matching site or zone keys found for ${mapTitle(map.map)}.`);
      return;
    }

    if (appliedSites > 0) setSiteNames((prev) => ({ ...prev, ...siteUpdates }));
    if (appliedZones > 0) setZoneNames((prev) => ({ ...prev, ...zoneUpdates }));
    const skippedNote = skipped > 0 ? ` (${skipped} unmatched key${skipped === 1 ? "" : "s"} skipped)` : "";
    setStatus(`Imported ${total} label${total === 1 ? "" : "s"} from ${file.name}${skippedNote}.`);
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
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="doc" style={{ maxWidth: 1120 }}>
      <Link href={demo ? "/?demo=1" : "/"}>← Back to scouting view</Link>
      <h1>Callout Labeller <small>dev tool · export to pipeline/tells/callouts/</small></h1>
      <p className="muted">
        All 12 maps ship with official VALORANT callouts (pipeline/tells/callouts/*.json). Click any site or zone on the
        map, or edit names below, to customize them and download <code>&lt;map&gt;.json</code>.
      </p>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {status && <p className="muted" role="status" style={{ margin: "0 0 10px", fontSize: 13 }}>{status}</p>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "14px 0" }}>
        <select aria-label="Select map to label" value={mapName} onChange={(e) => setMapName(e.target.value)} style={{ width: 200 }}>
          {(index?.maps ?? []).map((m) => (
            <option key={m.name} value={m.name}>{mapTitle(m.name)} ({m.games} games)</option>
          ))}
        </select>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportJSON}
          hidden
        />
        <button type="button" className="btn" disabled={!map} onClick={() => fileInputRef.current?.click()}>
          Import JSON
        </button>
        <button type="button" className="btn" disabled={!map || editCount === 0} onClick={resetNames}>
          {editCount > 0 ? `Reset (${editCount} edit${editCount === 1 ? "" : "s"})` : "Reset"}
        </button>
        <button type="button" className="btn primary" disabled={!map} onClick={downloadJSON}>Download {mapName}.json</button>
      </div>

      <div className="label-grid">
        <div className="diagram" style={{ padding: 0, overflow: "hidden", margin: 0 }}>
          <canvas ref={canvasRef} onClick={onCanvasClick} role="img" aria-label={`Interactive callout map for ${mapTitle(mapName)}. Click a site or zone to rename it.`} style={{ cursor: "pointer", display: "block" }} />
        </div>
        <div className="panel" style={{ maxHeight: 680, overflowY: "auto" }}>
          <h4>Sites</h4>
          {(map?.sites ?? []).map((_, i) => (
            <label key={String(i)} className={`label-row${selected?.kind === "site" && selected.id === i ? " active" : ""}`}>
              <span>#{i}</span>
              <input
                type="text"
                value={siteNames[String(i)] ?? ""}
                onFocus={() => setSelected({ kind: "site", id: i })}
                onChange={(e) => setSiteNames((prev) => ({ ...prev, [String(i)]: e.target.value }))}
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
