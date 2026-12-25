"""Generate real VALORANT callout override JSONs for all 12 TELLS maps.

Uses official descriptive callout names and Unreal-cm coordinates from
https://valorant-api.com/v1/maps (zero Riot art, images, icons, or sounds).

Usage:
    python -m tells.build_callouts
"""
from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

from .config import CALLOUTS_DIR, WEB_DATA_DIR

API_URL = "https://valorant-api.com/v1/maps"


def fetch_api_callouts() -> dict[str, list[dict]]:
    req = urllib.request.Request(API_URL, headers={"User-Agent": "TELLS-Hackathon/1.0"})
    payload = json.loads(urllib.request.urlopen(req, timeout=20).read())
    by_map: dict[str, list[dict]] = {}
    for m in payload.get("data", []):
        name = (m.get("displayName") or "").strip().lower()
        callouts = m.get("callouts") or []
        if name and callouts:
            by_map[name] = callouts
    return by_map


def _clean_callout_name(super_name: str, region_name: str) -> str:
    s = (super_name or "").strip()
    r = (region_name or "").strip()
    if not s:
        return r
    if not r:
        return s
    if s.lower() == r.lower():
        return s
    if r.lower().startswith(s.lower() + " "):
        return r
    return f"{s} {r}"


def dedupe_zone_names(names: dict[str, str], zones: list[dict], atk_spawn: list[float]) -> dict[str, str]:
    groups: dict[str, list[dict]] = {}
    for z in zones:
        nm = names[str(z["id"])]
        groups.setdefault(nm, []).append(z)
    out = dict(names)
    compass = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"]
    for nm, zs in groups.items():
        if len(zs) <= 1:
            continue
        if len(zs) == 2:
            zs_sorted = sorted(
                zs,
                key=lambda zone_item: math.hypot(zone_item["x"] - atk_spawn[0], zone_item["y"] - atk_spawn[1]),
            )
            out[str(zs_sorted[0]["id"])] = f"{nm} (outer)"
            out[str(zs_sorted[1]["id"])] = f"{nm} (inner)"
        else:
            cx = sum(z["x"] for z in zs) / len(zs)
            cy = sum(z["y"] for z in zs) / len(zs)
            seen: dict[str, int] = {}
            for z in zs:
                ang = (math.degrees(math.atan2(z["y"] - cy, z["x"] - cx)) + 360.0 + 22.5) % 360.0
                tag = compass[int(ang // 45)]
                seen[tag] = seen.get(tag, 0) + 1
                if seen[tag] > 1:
                    tag = f"{tag} {seen[tag]}"
                out[str(z["id"])] = f"{nm} ({tag})"
    return out


def match_sites(grid_sites: list[dict], api_callouts: list[dict]) -> dict[str, str]:
    """Unique min-distance assignment from generated compass site names to real A/B/C sites."""
    site_refs = [c for c in api_callouts if (c.get("regionName") or "").lower() == "site" and c.get("superRegionName")]
    if not site_refs:
        return {}
    pairs = []
    for gs in grid_sites:
        for ac in site_refs:
            loc = ac["location"]
            d = math.hypot(gs["x"] - loc["x"], gs["y"] - loc["y"])
            pairs.append((d, gs["name"], str(ac["superRegionName"]).strip()))
    pairs.sort(key=lambda x: x[0])
    mapping: dict[str, str] = {}
    used_real: set[str] = set()
    for d, old_name, real_letter in pairs:
        if old_name in mapping or real_letter in used_real:
            continue
        mapping[old_name] = real_letter
        used_real.add(real_letter)
    return mapping


def build_map_override(map_doc: dict, api_callouts: list[dict]) -> dict:
    site_map = match_sites(map_doc["sites"], api_callouts)
    # Build (label, x, y) list of non-spawn, non-site callouts
    other_refs = []
    for c in api_callouts:
        region = (c.get("regionName") or "").strip()
        super_n = (c.get("superRegionName") or "").strip()
        if region.lower() in ("site", "spawn") or "spawn" in region.lower():
            continue
        loc = c["location"]
        other_refs.append((_clean_callout_name(super_n, region), float(loc["x"]), float(loc["y"])))

    zone_map: dict[str, str] = {}
    used_site_ids: set[int] = set()
    for s in map_doc["sites"]:
        real_s = site_map.get(s["name"], s["name"])
        # Find exact site zone centroid
        best_z = min(
            map_doc["zones"],
            key=lambda zone_item: math.hypot(zone_item["x"] - s["x"], zone_item["y"] - s["y"]),
        )
        if math.hypot(best_z["x"] - s["x"], best_z["y"] - s["y"]) < 150.0:
            zone_map[str(best_z["id"])] = f"{real_s} Site"
            used_site_ids.add(best_z["id"])

    for z in map_doc["zones"]:
        zid = z["id"]
        if zid in used_site_ids:
            continue
        if z["name"].endswith("Spawn"):
            zone_map[str(zid)] = z["name"]
            continue
        if other_refs:
            best_label, _, _ = min(other_refs, key=lambda r: math.hypot(z["x"] - r[1], z["y"] - r[2]))
            zone_map[str(zid)] = best_label
        else:
            zone_map[str(zid)] = z["name"]

    zone_map = dedupe_zone_names(zone_map, map_doc["zones"], map_doc["spawns"]["attacker"])
    return {"map": map_doc["map"], "source": "valorant-api.com", "sites": site_map, "zones": zone_map}


def main() -> None:
    maps_dir = WEB_DATA_DIR / "maps"
    if not maps_dir.exists():
        raise SystemExit(f"Missing {maps_dir}; run analyze.py first.")
    api_maps = fetch_api_callouts()
    CALLOUTS_DIR.mkdir(parents=True, exist_ok=True)
    for path in sorted(maps_dir.glob("*.json")):
        map_doc = json.loads(path.read_text(encoding="utf-8"))
        m = map_doc["map"].lower()
        api_callouts = api_maps.get(m)
        if not api_callouts:
            print(f"  [skip] {m}: no callouts in valorant-api")
            continue
        override = build_map_override(map_doc, api_callouts)
        out_path = CALLOUTS_DIR / f"{m}.json"
        out_path.write_text(json.dumps(override, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        # Print concise verification line
        site_pairs = ", ".join(f"{k}->{v}" for k, v in override["sites"].items())
        sample_zones = ", ".join(v for v in list(override["zones"].values())[:6])
        print(f"  [ok] {m:10s} | sites: {site_pairs:28s} | sample: {sample_zones}")


if __name__ == "__main__":
    main()
