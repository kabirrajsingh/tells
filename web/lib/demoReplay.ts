import type { DecodedMap, ReplayClip, ReplayEvent } from "./types";

export interface DemoTellSpec {
  agent: string;
  ability: string;
  zone: number;
  site: number;
}

export interface ReplayLabelInput {
  text: string;
  x: number;
  y: number;
  color: string;
  align: "left" | "right";
  font: string;
  priority: number;
}

export interface ReplayObstacle {
  x: number;
  y: number;
  r: number;
  hw?: number;
  hh?: number;
}

export interface PlacedReplayLabel extends ReplayLabelInput {
  w: number;
  h: number;
}

export function cleanPlantSite(label: string): string {
  const cleaned = label
    .trim()
    .replace(/^(?:(?:plant|site)\s+)+/i, "")
    .replace(/(?:\s+(?:site|plant))+$/i, "")
    .trim();
  if (!cleaned || /^(?:plant|site)$/i.test(cleaned)) return "";
  return cleaned.length === 1 ? cleaned.toUpperCase() : cleaned;
}

const LABEL_Y_OFFSETS = [0, -14, 14, -26, 26, -38, 38] as const;

export function placeReplayLabels(
  labels: ReplayLabelInput[],
  obstacles: ReplayObstacle[],
  cw: number,
  ch: number,
): PlacedReplayLabel[] {
  const ordered = labels
    .map((label, idx) => ({ label, idx }))
    .sort((a, b) => b.label.priority - a.label.priority || a.idx - b.idx);

  const placed: PlacedReplayLabel[] = [];
  const minX = 6;
  const maxX = Math.max(minX, cw - 6);
  const minY = 12;
  const maxY = Math.max(minY, ch - 12);
  const h = 12;
  const halfH = h / 2;

  for (const { label } of ordered) {
    const w = label.text.length * 6.2;
    const placedX = label.align === "left"
      ? Math.min(Math.max(label.x, minX), Math.max(minX, maxX - w))
      : Math.max(Math.min(label.x, maxX), Math.min(maxX, minX + w));
    const left = label.align === "left" ? placedX : placedX - w;
    const right = label.align === "left" ? placedX + w : placedX;

    let bestCy = Math.min(Math.max(label.y, minY), maxY);
    let bestOverlaps = Infinity;

    for (const dy of LABEL_Y_OFFSETS) {
      const cy = Math.min(Math.max(label.y + dy, minY), maxY);
      let overlaps = 0;

      for (const obs of obstacles) {
        const oxHw = obs.hw ?? obs.r;
        const oxHh = obs.hh ?? obs.r;
        const padX = oxHw + 3;
        const padY = oxHh + 3;
        const boxOverlap =
          left < obs.x + padX &&
          right > obs.x - padX &&
          cy - halfH < obs.y + padY &&
          cy + halfH > obs.y - padY;
        const nearAnchor =
          obs.hw == null &&
          (label.align === "left"
            ? obs.x >= left - (oxHw + 16) && obs.x <= right + padX
            : obs.x >= left - padX && obs.x <= right + (oxHw + 16)) &&
          Math.abs(cy - obs.y) < oxHh + 8;
        if (boxOverlap || nearAnchor) overlaps++;
      }

      for (const p of placed) {
        const pLeft = p.align === "left" ? p.x : p.x - p.w;
        const pRight = p.align === "left" ? p.x + p.w : p.x;
        if (Math.abs(cy - p.y) < 13 && left < pRight && right > pLeft) {
          overlaps++;
        }
      }

      if (overlaps < bestOverlaps) {
        bestOverlaps = overlaps;
        bestCy = cy;
        if (overlaps === 0) break;
      }
    }

    placed.push({ ...label, x: placedX, y: bestCy, w, h });
  }

  return placed;
}

type Pt = [number, number];

function lerpPt(a: Pt, b: Pt, f: number): Pt {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function perpOffset(a: Pt, b: Pt, offsetM: number): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [(-dy / len) * offsetM, (dx / len) * offsetM];
}

/**
 * Snap an interpolated point to the nearest walkable cell in the public aggregate
 * occupancy mask (purely cosmetic so synthetic trails stay on map corridors).
 */
function snapWalkable(map: DecodedMap, pt: Pt): Pt {
  const gx0 = Math.round((pt[0] - map.x0) / map.cell);
  const gy0 = Math.round((pt[1] - map.y0) / map.cell);
  const inBounds = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < map.w && gy < map.h;
  if (inBounds(gx0, gy0) && map.maskArr[gy0 * map.w + gx0]) return pt;

  const maxR = 16;
  for (let r = 1; r <= maxR; r++) {
    let best: Pt | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const gx = gx0 + dx;
        const gy = gy0 + dy;
        if (!inBounds(gx, gy)) continue;
        if (!map.maskArr[gy * map.w + gx]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = [map.x0 + gx * map.cell, map.y0 + gy * map.cell];
        }
      }
    }
    if (best) return best;
  }
  return pt;
}

function pickAlternateSite(map: DecodedMap, primarySiteIdx: number): Pt {
  if (map.sites.length > 1) {
    const other = map.sites[(primarySiteIdx + 1) % map.sites.length];
    return [other.x, other.y];
  }
  return map.spawns.defender;
}

const SUPPORT_POOL = ["omen", "sova", "jett", "killjoy", "kay/o", "breach"] as const;
const SUPPORT_ABILITY: Record<string, string> = {
  omen: "shrouded step",
  sova: "recon bolt",
  jett: "tailwind",
  killjoy: "nanoswarm",
  "kay/o": "flash/drive",
  breach: "fault line",
};

/**
 * Builds a deterministic, 100%-synthetic tactical round execute interpolating strictly
 * between public aggregate map coordinates (spawns, zone centroids, site centroids).
 * Contains ZERO raw GRID data.
 */
export function buildSyntheticDemoReplay(map: DecodedMap, tell: DemoTellSpec): ReplayClip[] {
  const atkSpawn: Pt = [map.spawns.attacker[0], map.spawns.attacker[1]];
  const defSpawn: Pt = [map.spawns.defender[0], map.spawns.defender[1]];
  const zoneObj = map.zones[tell.zone] ?? map.zones[0];
  const siteObj = map.sites[tell.site] ?? map.sites[0];
  const zonePt: Pt = zoneObj ? [zoneObj.x, zoneObj.y] : lerpPt(atkSpawn, defSpawn, 0.45);
  const sitePt: Pt = siteObj ? [siteObj.x, siteObj.y] : lerpPt(atkSpawn, defSpawn, 0.72);
  const altSitePt: Pt = pickAlternateSite(map, tell.site >= 0 && tell.site < map.sites.length ? tell.site : 0);
  const siteName = siteObj?.name ?? "Target";

  const cueAgent = (tell.agent || "omen").trim().toLowerCase() || "omen";
  const cueAbility = (tell.ability || "dark cover").replaceAll("-", " ").trim() || "dark cover";
  const support = SUPPORT_POOL.filter((a) => a !== cueAgent).slice(0, 4);

  const events: ReplayEvent[] = [];

  // 5 unique attackers advancing from attacker spawn -> cue zone -> target site
  const attackers: { agent: string; spread: number; delay: number; lead: boolean }[] = [
    { agent: cueAgent, spread: 0, delay: 0, lead: true },
    { agent: support[0], spread: -2.2, delay: 0.8, lead: false },
    { agent: support[1], spread: 2.0, delay: 0.4, lead: false },
    { agent: support[2], spread: -1.3, delay: 1.6, lead: false },
    { agent: support[3], spread: 1.4, delay: 1.2, lead: false },
  ];

  // Spread vector perpendicular to the execute lane (scaled to map cell size in cm)
  const spreadUnit = map.cell * 1.6;
  const laneN1 = perpOffset(atkSpawn, zonePt, spreadUnit);
  const laneN2 = perpOffset(zonePt, sitePt, spreadUnit);

  const sampleTimes = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36];
  for (const t of sampleTimes) {
    for (const a of attackers) {
      const te = Math.max(0, t - a.delay);
      let raw: Pt;
      if (te <= 10) {
        const f = Math.min(1, te / 10);
        const base = lerpPt(atkSpawn, zonePt, f);
        raw = [base[0] + laneN1[0] * a.spread * (0.4 + 0.6 * f), base[1] + laneN1[1] * a.spread * (0.4 + 0.6 * f)];
      } else if (te <= 28) {
        const f = Math.min(1, (te - 10) / 18);
        const base = lerpPt(zonePt, sitePt, f);
        const spreadScale = Math.max(0.2, 1 - f * 0.55);
        raw = [base[0] + laneN2[0] * a.spread * spreadScale, base[1] + laneN2[1] * a.spread * spreadScale];
      } else {
        const f = Math.min(1, (te - 28) / 8);
        const postOffset = perpOffset(sitePt, defSpawn, a.spread * 1.1 * spreadUnit);
        raw = [sitePt[0] + postOffset[0] * f, sitePt[1] + postOffset[1] * f];
      }
      const p = snapWalkable(map, raw);
      events.push({
        t,
        side: 0,
        agent: a.agent,
        x: p[0],
        y: p[1],
        kind: "pos",
        label: a.lead ? "execute lead" : "pack advance",
      });
    }
  }

  // 3 defenders: anchor holds target site, rotator starts near alt site and rotates in,
  // third plays from defender spawn toward site choke.
  const defAnchorStart = snapWalkable(map, lerpPt(defSpawn, sitePt, 0.72));
  const defAnchorEnd = snapWalkable(map, lerpPt(sitePt, zonePt, 0.18));
  const defRotatorStart = snapWalkable(map, lerpPt(defSpawn, altSitePt, 0.68));
  const defRotatorEnd = snapWalkable(map, lerpPt(defSpawn, sitePt, 0.85));
  const defBackStart = snapWalkable(map, lerpPt(defSpawn, sitePt, 0.3));
  const defBackEnd = snapWalkable(map, lerpPt(defSpawn, sitePt, 0.78));

  const defTracks: { agent: string; start: Pt; end: Pt; holdUntil: number }[] = [
    { agent: "cypher", start: defAnchorStart, end: defAnchorEnd, holdUntil: 12 },
    { agent: "viper", start: defRotatorStart, end: defRotatorEnd, holdUntil: 10 },
    { agent: "chamber", start: defBackStart, end: defBackEnd, holdUntil: 16 },
  ];

  for (const t of sampleTimes) {
    for (const d of defTracks) {
      const f = t <= d.holdUntil ? 0 : Math.min(1, (t - d.holdUntil) / (30 - d.holdUntil));
      const p = snapWalkable(map, lerpPt(d.start, d.end, f));
      events.push({
        t,
        side: 1,
        agent: d.agent,
        x: p[0],
        y: p[1],
        kind: "pos",
        label: f === 0 ? "hold" : "rotate",
      });
    }
  }

  // Signature amber Tell cue pulse at t = 7s in tell.zone
  const cuePt = snapWalkable(map, zonePt);
  events.push({
    t: 7,
    side: 0,
    agent: cueAgent,
    x: cuePt[0],
    y: cuePt[1],
    kind: "cue",
    label: cueAbility,
  });

  // Supporting tactical utility casts
  const defTripPt = snapWalkable(map, lerpPt(sitePt, zonePt, 0.28));
  events.push({
    t: 11.5,
    side: 1,
    agent: "cypher",
    x: defTripPt[0],
    y: defTripPt[1],
    kind: "cast",
    label: "trapwire",
  });

  const reconPt = snapWalkable(map, lerpPt(zonePt, sitePt, 0.48));
  events.push({
    t: 16.5,
    side: 0,
    agent: support[0],
    x: reconPt[0],
    y: reconPt[1],
    kind: "cast",
    label: SUPPORT_ABILITY[support[0]] ?? "recon utility",
  });

  const entryDashPt = snapWalkable(map, lerpPt(zonePt, sitePt, 0.72));
  events.push({
    t: 20.5,
    side: 0,
    agent: support[1],
    x: entryDashPt[0],
    y: entryDashPt[1],
    kind: "cast",
    label: SUPPORT_ABILITY[support[1]] ?? "entry dash",
  });

  const kill1Pt = snapWalkable(map, lerpPt(zonePt, sitePt, 0.76));
  events.push({
    t: 22.5,
    side: 0,
    agent: support[1],
    x: kill1Pt[0],
    y: kill1Pt[1],
    kind: "kill",
    label: "entry pick on anchor",
  });

  const tradeKillPt = snapWalkable(map, lerpPt(sitePt, defSpawn, 0.22));
  events.push({
    t: 25.5,
    side: 1,
    agent: "chamber",
    x: tradeKillPt[0],
    y: tradeKillPt[1],
    kind: "kill",
    label: "trade on entry",
  });

  const plantPt = snapWalkable(map, sitePt);
  events.push({
    t: 30,
    side: 0,
    agent: cueAgent,
    x: plantPt[0],
    y: plantPt[1],
    kind: "plant",
    label: `${siteName} Site`,
  });

  const postPlantCastPt = snapWalkable(map, lerpPt(sitePt, defSpawn, 0.28));
  events.push({
    t: 34.5,
    side: 0,
    agent: support[2],
    x: postPlantCastPt[0],
    y: postPlantCastPt[1],
    kind: "cast",
    label: SUPPORT_ABILITY[support[2]] ?? "post-plant stall",
  });

  const closingKillPt = snapWalkable(map, lerpPt(sitePt, defSpawn, 0.35));
  events.push({
    t: 37.5,
    side: 0,
    agent: support[3],
    x: closingKillPt[0],
    y: closingKillPt[1],
    kind: "kill",
    label: "post-plant hold",
  });

  events.sort((a, b) => a.t - b.t);

  return [
    {
      round: "Synthetic Demo · Execute",
      won: true,
      events,
    },
  ];
}
