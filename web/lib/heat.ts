import type { DecodedMap } from "./types";
import type { Heat } from "@/components/MapCanvas";

function blur1d(src: Float32Array, w: number, h: number, r: number, horizontal: boolean): Float32Array<ArrayBuffer> {
  const out = new Float32Array(src.length);
  const n = 2 * r + 1;
  if (horizontal) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(Math.max(x, 0), w - 1)];
      for (let x = 0; x < w; x++) {
        out[y * w + x] = acc / n;
        acc += src[y * w + Math.min(x + r + 1, w - 1)] - src[y * w + Math.max(x - r, 0)];
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += src[Math.min(Math.max(y, 0), h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / n;
        acc += src[Math.min(y + r + 1, h - 1) * w + x] - src[Math.max(y - r, 0) * w + x];
      }
    }
  }
  return out;
}

/** Density of points on a 1 m grid, smoothed with two box-blur passes (≈ Gaussian, σ ≈ 2 m). */
export function buildHeat(points: [number, number][], map: DecodedMap, color: [number, number, number]): Heat | null {
  if (!points.length) return null;
  const factor = 2;
  const w = Math.ceil(map.w / factor);
  const h = Math.ceil(map.h / factor);
  let v: Float32Array<ArrayBuffer> = new Float32Array(w * h);
  const cell = map.cell * factor;
  for (const [x, y] of points) {
    const gx = Math.floor((x - map.x0) / cell);
    const gy = Math.floor((y - map.y0) / cell);
    if (gx >= 0 && gx < w && gy >= 0 && gy < h) v[gy * w + gx] += 1;
  }
  for (let pass = 0; pass < 2; pass++) {
    v = blur1d(v, w, h, 2, true);
    v = blur1d(v, w, h, 2, false);
  }
  return { values: v, w, h, factor, color };
}
