import type { DecodedMap, IndexDoc, MapDoc, TeamDoc } from "./types";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const cache = new Map<string, Promise<unknown>>();

function getJSON<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(`${base}/data/${path}`)
        .then((r) => {
          if (!r.ok) throw new Error(`${path}: ${r.status}`);
          return r.json();
        })
        .catch((err) => {
          cache.delete(path);
          throw err;
        }),
    );
  }
  return cache.get(path) as Promise<T>;
}

function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function clearDataCache(): void {
  cache.clear();
  decoded.clear();
}

export const loadIndex = () => getJSON<IndexDoc>("index.json");
export const loadTeam = (id: string) => getJSON<TeamDoc>(`teams/${id}.json`);

const decoded = new Map<string, Promise<DecodedMap>>();
export function loadMap(name: string): Promise<DecodedMap> {
  if (!decoded.has(name)) {
    decoded.set(
      name,
      getJSON<MapDoc>(`maps/${name}.json`)
        .then((m) => {
          const z = b64ToBytes(m.zoneGrid);
          return {
            ...m,
            densityArr: b64ToBytes(m.density),
            maskArr: b64ToBytes(m.mask),
            zoneArr: new Int16Array(z.buffer, z.byteOffset, z.byteLength / 2),
          };
        })
        .catch((err) => {
          decoded.delete(name);
          throw err;
        }),
    );
  }
  return decoded.get(name)!;
}
