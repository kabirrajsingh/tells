"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { findDuplicateCallouts, formatDuplicateCalloutError } from "@/lib/callouts";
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
  const mapNameRef = useRef<string>(mapName);
  const siteInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const zoneInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const activeMap = map?.map === mapName ? map : null;

  useEffect(() => {
    mapNameRef.current = mapName;
  }, [mapName]);

  useEffect(() => {
    document.title = `Callout Labeller · ${mapTitle(mapName)} · TELLS`;
  }, [mapName, activeMap]);

  useEffect(() => {
    if (selected === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  useEffect(() => {
    setDemo(new URLSearchParams(window.location.search).get("demo") === "1");
    let cancelled = false;
    loadIndex()
      .then((ix) => {
        if (cancelled) return;
        setIndex(ix);
        if (ix.maps.length && !ix.maps.some((m) => m.name === mapNameRef.current)) {
          const next = ix.maps[0].name;
          mapNameRef.current = next;
          setMapName(next);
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
    setMap(null);
    setBaseSites({});
    setBaseZones({});
    setSiteNames({});
    setZoneNames({});
    setSelected(null);
    siteInputRefs.current = {};
    zoneInputRefs.current = {};
    setError(null);
    setStatus(null);
    if (!mapName) return;
    let cancelled = false;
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
    if (!activeMap) return null;
    const { w, h, maskArr, zoneArr } = activeMap;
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
  }, [activeMap, selected]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (!activeMap || !base) {
      const ctx = cv.getContext("2d");
      ctx?.clearRect(0, 0, cv.width, cv.height);
      return;
    }
    const cw = 680;
    const ch = Math.round((cw * activeMap.h) / activeMap.w);
    const scale = cw / activeMap.w;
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

    const toX = (x: number) => ((x - activeMap.x0) / activeMap.cell) * scale;
    const toY = (y: number) => (activeMap.h - (y - activeMap.y0) / activeMap.cell) * scale;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(11,15,20,0.9)";
    ctx.lineWidth = 3;
    activeMap.zones.forEach((z) => {
      const label = `${z.id}: ${zoneNames[String(z.id)] ?? z.name}`;
      const zx = toX(z.x);
      const rawZy = toY(z.y);
      const nearSite = activeMap.sites.some((s) => Math.hypot(toX(s.x) - zx, toY(s.y) - rawZy) < 20);
      const zy = nearSite ? rawZy + 22 : rawZy;
      ctx.font = selected?.kind === "zone" && selected.id === z.id ? "700 11px ui-sans-serif" : "500 10px ui-sans-serif";
      ctx.strokeText(label, zx, zy);
      ctx.fillStyle = selected?.kind === "zone" && selected.id === z.id ? "#fff" : "rgba(210,220,235,0.85)";
      ctx.fillText(label, zx, zy);
    });
    activeMap.sites.forEach((s, i) => {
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
  }, [activeMap, base, selected, zoneNames, siteNames]);

  function onCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!activeMap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const scale = rect.width / activeMap.w;
    const toX = (x: number) => ((x - activeMap.x0) / activeMap.cell) * scale;
    const toY = (y: number) => (activeMap.h - (y - activeMap.y0) / activeMap.cell) * scale;
    const hitSite = activeMap.sites.findIndex((s) => Math.hypot(toX(s.x) - mx, toY(s.y) - my) < 16);
    if (hitSite >= 0) {
      setSelected({ kind: "site", id: hitSite });
      const input = siteInputRefs.current[hitSite];
      input?.scrollIntoView({ block: "nearest" });
      input?.focus({ preventScroll: true });
      return;
    }
    const gx = Math.floor(mx / scale);
    const gy = Math.floor(activeMap.h - my / scale);
    if (gx < 0 || gx >= activeMap.w || gy < 0 || gy >= activeMap.h) {
      setSelected(null);
      return;
    }
    const zid = activeMap.zoneArr[gy * activeMap.w + gx];
    if (zid >= 0) {
      setSelected({ kind: "zone", id: zid });
      const input = zoneInputRefs.current[zid];
      input?.scrollIntoView({ block: "nearest" });
      input?.focus({ preventScroll: true });
    } else {
      setSelected(null);
    }
  }

  const duplicates = useMemo(
    () => findDuplicateCallouts(siteNames, zoneNames),
    [siteNames, zoneNames],
  );

  const editCount = useMemo(() => {
    if (!activeMap) return 0;
    let count = 0;
    for (const key of Object.keys(baseSites)) {
      if ((siteNames[key] ?? "") !== baseSites[key]) count += 1;
    }
    for (const key of Object.keys(baseZones)) {
      if ((zoneNames[key] ?? "") !== baseZones[key]) count += 1;
    }
    return count;
  }, [activeMap, baseSites, baseZones, siteNames, zoneNames]);

  function resetNames() {
    if (!activeMap) return;
    setSiteNames({ ...baseSites });
    setZoneNames({ ...baseZones });
    setError(null);
    setStatus("Restored default site and zone names.");
  }

  async function handleImportJSON(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeMap) return;
    const capturedMap = activeMap.map;

    setError(null);
    setStatus(null);

    let parsed: unknown;
    try {
      const text = await file.text();
      if (mapNameRef.current !== capturedMap) return;
      parsed = JSON.parse(text);
    } catch {
      if (mapNameRef.current !== capturedMap) return;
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
    if (doc.map !== undefined && String(doc.map ?? "").trim().toLowerCase() !== capturedMap.toLowerCase()) {
      const docMapLabel = doc.map.trim();
      setError(`This file is for ${docMapLabel ? mapTitle(docMapLabel) : "an unnamed map"}, not ${mapTitle(capturedMap)}. Switch maps before importing.`);
      return;
    }

    const hasSites = doc.sites !== undefined;
    const hasZones = doc.zones !== undefined;
    if (!hasSites && !hasZones) {
      setError("Invalid schema: JSON must include a sites or zones object.");
      return;
    }

    const siteUpdates: Record<string, string> = {};
    const seenSiteKeys = new Set<string>();
    let appliedSites = 0;
    let skipped = 0;
    let duplicateSites = 0;
    let blankLabels = 0;
    if (hasSites) {
      if (!doc.sites || typeof doc.sites !== "object" || Array.isArray(doc.sites)) {
        setError("Invalid schema: sites must be an object mapping site keys to string labels.");
        return;
      }
      const compass = compassSiteNames(activeMap.sites);
      const compassByLower = new Map<string, string>();
      const currentByLower = new Map<string, string>();
      activeMap.sites.forEach((_, i) => {
        const posKey = String(i);
        const compassLabel = compass[i]?.trim().toLowerCase();
        if (compassLabel && !compassByLower.has(compassLabel)) {
          compassByLower.set(compassLabel, posKey);
        }
        const currentLabel = baseSites[posKey]?.trim().toLowerCase();
        if (currentLabel && !currentByLower.has(currentLabel)) {
          currentByLower.set(currentLabel, posKey);
        }
      });
      for (const [key, val] of Object.entries(doc.sites as Record<string, unknown>)) {
        if (typeof val !== "string") {
          setError(`Invalid schema: sites["${key}"] must be a string.`);
          return;
        }
        const trimmed = val.trim();
        if (!trimmed) {
          blankLabels += 1;
          continue;
        }
        let targetKey: string | undefined;
        if (Object.prototype.hasOwnProperty.call(baseSites, key)) {
          targetKey = key;
        } else {
          const lower = key.trim().toLowerCase();
          targetKey = compassByLower.get(lower) ?? currentByLower.get(lower);
        }
        if (targetKey === undefined) {
          skipped += 1;
          continue;
        }
        if (seenSiteKeys.has(targetKey)) {
          duplicateSites += 1;
          continue;
        }
        seenSiteKeys.add(targetKey);
        siteUpdates[targetKey] = trimmed;
        appliedSites += 1;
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
        const trimmed = val.trim();
        if (!trimmed) {
          blankLabels += 1;
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(baseZones, key)) {
          zoneUpdates[key] = trimmed;
          appliedZones += 1;
        } else {
          skipped += 1;
        }
      }
    }

    const total = appliedSites + appliedZones;
    const notes: string[] = [];
    if (blankLabels > 0) notes.push(`${blankLabels} blank label${blankLabels === 1 ? "" : "s"} rejected`);
    if (duplicateSites > 0) notes.push(`${duplicateSites} duplicate site alias${duplicateSites === 1 ? "" : "es"} skipped`);
    if (skipped > 0) notes.push(`${skipped} unmatched key${skipped === 1 ? "" : "s"} skipped`);
    const noteSuffix = notes.length > 0 ? ` (${notes.join(", ")})` : "";
    if (total === 0) {
      setError(`No valid site or zone labels found for ${mapTitle(capturedMap)}${noteSuffix}.`);
      return;
    }

    const nextSites = appliedSites > 0 ? { ...siteNames, ...siteUpdates } : siteNames;
    const nextZones = appliedZones > 0 ? { ...zoneNames, ...zoneUpdates } : zoneNames;
    if (appliedSites > 0) setSiteNames(nextSites);
    if (appliedZones > 0) setZoneNames(nextZones);
    setStatus(`Imported ${total} label${total === 1 ? "" : "s"} from ${file.name}${noteSuffix}.`);
    const mergedDupMsg = formatDuplicateCalloutError(findDuplicateCallouts(nextSites, nextZones));
    if (mergedDupMsg) {
      setError(`Imported with duplicate labels: ${mergedDupMsg}. Rename colliding labels before exporting.`);
    }
  }

  function downloadJSON() {
    if (!activeMap) return;
    const trimmedSites: Record<string, string> = {};
    const trimmedZones: Record<string, string> = {};
    const blankKeys: string[] = [];
    activeMap.sites.forEach((_, i) => {
      const key = String(i);
      const val = (siteNames[key] ?? "").trim();
      if (!val) {
        blankKeys.push(`site #${i}`);
      } else {
        trimmedSites[key] = val;
      }
    });
    activeMap.zones.forEach((z) => {
      const key = String(z.id);
      const val = (zoneNames[key] ?? "").trim();
      if (!val) {
        blankKeys.push(`zone #${z.id}`);
      } else {
        trimmedZones[key] = val;
      }
    });
    if (blankKeys.length > 0) {
      const preview = blankKeys.slice(0, 3).join(", ");
      const extra = blankKeys.length > 3 ? ` (+${blankKeys.length - 3} more)` : "";
      setStatus(null);
      setError(`Cannot export blank label${blankKeys.length === 1 ? "" : "s"} (${preview}${extra}). Fill in every site and zone name first.`);
      return;
    }
    const dupMsg = formatDuplicateCalloutError(duplicates);
    if (dupMsg) {
      setStatus(null);
      setError(`Cannot export: ${dupMsg}. Make every site and zone name unique first.`);
      return;
    }
    setError(null);
    const payload = {
      map: activeMap.map,
      sites: trimmedSites,
      zones: trimmedZones,
    };
    let a: HTMLAnchorElement | null = null;
    try {
      const json = JSON.stringify(payload, null, 2);
      a = document.createElement("a");
      a.download = `${activeMap.map}.json`;
      a.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
      document.body.appendChild(a);
      a.click();
      setStatus(`Exported ${activeMap.map}.json.`);
    } catch {
      setStatus(null);
      setError(`Could not export ${activeMap.map}.json.`);
    } finally {
      a?.remove();
    }
  }

  return (
    <main className="doc" style={{ maxWidth: 1120 }}>
      <Link href={demo ? "/?demo=1" : "/"}>← Back to scouting view</Link>
      <h1>Callout Labeller <small>dev tool · export to pipeline/tells/callouts/</small></h1>
      <p className="muted">
        All 12 maps ship with official VALORANT callouts (pipeline/tells/callouts/*.json). Click any site or zone on the
        map, or edit names below, to customize them and download <code>&lt;map&gt;.json</code>.
      </p>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {status && <p className="muted" role="status" style={{ margin: "0 0 10px", fontSize: 13 }}>{status}</p>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "14px 0" }}>
        <select
          aria-label="Select map to label"
          value={mapName}
          onChange={(e) => {
            const next = e.target.value;
            mapNameRef.current = next;
            setMapName(next);
          }}
          style={{ width: 200 }}
        >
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
        <button type="button" className="btn" disabled={!activeMap} onClick={() => fileInputRef.current?.click()}>
          Import JSON
        </button>
        <button type="button" className="btn" disabled={!activeMap || editCount === 0} onClick={resetNames}>
          {editCount > 0 ? `Reset (${editCount} edit${editCount === 1 ? "" : "s"})` : "Reset"}
        </button>
        <button type="button" className="btn primary" disabled={!activeMap} onClick={downloadJSON}>Download {mapName}.json</button>
      </div>

      <div className="label-grid">
        <div className="diagram" style={{ padding: 0, overflow: "hidden", margin: 0 }}>
          <canvas ref={canvasRef} onClick={onCanvasClick} role="img" aria-label={`Interactive callout map for ${mapTitle(mapName)}. Click a site or zone to rename it.`} style={{ cursor: "pointer", display: "block" }} />
        </div>
        <div className="panel" style={{ maxHeight: 680, overflowY: "auto" }}>
          <h4>Sites</h4>
          {(activeMap?.sites ?? []).map((_, i) => (
            <label key={String(i)} className={`label-row${selected?.kind === "site" && selected.id === i ? " active" : ""}`}>
              <span>#{i}</span>
              <input
                ref={(el) => { siteInputRefs.current[i] = el; }}
                type="text"
                aria-label={`Site ${i} name`}
                aria-invalid={duplicates.siteKeys.has(String(i)) || undefined}
                value={siteNames[String(i)] ?? ""}
                onFocus={() => setSelected({ kind: "site", id: i })}
                onChange={(e) => setSiteNames((prev) => ({ ...prev, [String(i)]: e.target.value }))}
              />
            </label>
          ))}
          <h4>Zones</h4>
          {(activeMap?.zones ?? []).map((z) => (
            <label key={z.id} className={`label-row${selected?.kind === "zone" && selected.id === z.id ? " active" : ""}`}>
              <span>#{z.id}</span>
              <input
                ref={(el) => { zoneInputRefs.current[z.id] = el; }}
                type="text"
                aria-label={`Zone ${z.id} name`}
                aria-invalid={duplicates.zoneKeys.has(String(z.id)) || undefined}
                value={zoneNames[String(z.id)] ?? ""}
                onFocus={() => setSelected({ kind: "zone", id: z.id })}
                onChange={(e) => setZoneNames((prev) => ({ ...prev, [String(z.id)]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </div>
    </main>
  );
}
