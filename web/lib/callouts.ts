export interface DuplicateCalloutGroup {
  label: string;
  keys: string[];
}

export interface DuplicateCallouts {
  sites: DuplicateCalloutGroup[];
  zones: DuplicateCalloutGroup[];
  siteKeys: Set<string>;
  zoneKeys: Set<string>;
}

const INTEGER_KEY_RE = /^-?\d+$/;

function compareCalloutKeys(a: string, b: string): number {
  if (INTEGER_KEY_RE.test(a) && INTEGER_KEY_RE.test(b)) {
    const na = Number(a);
    const nb = Number(b);
    if (Number.isSafeInteger(na) && Number.isSafeInteger(nb)) {
      return na - nb;
    }
  }
  return a.localeCompare(b);
}

function collectDuplicateGroups(entries: Record<string, string>): {
  groups: DuplicateCalloutGroup[];
  keys: Set<string>;
} {
  const buckets = new Map<string, DuplicateCalloutGroup>();
  for (const [key, rawLabel] of Object.entries(entries)) {
    const trimmed = rawLabel.trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    const existing = buckets.get(norm);
    if (existing) {
      existing.keys.push(key);
    } else {
      buckets.set(norm, { label: trimmed, keys: [key] });
    }
  }

  const groups: DuplicateCalloutGroup[] = [];
  const keys = new Set<string>();
  for (const group of buckets.values()) {
    if (group.keys.length > 1) {
      group.keys.sort(compareCalloutKeys);
      groups.push(group);
      for (const key of group.keys) {
        keys.add(key);
      }
    }
  }
  return { groups, keys };
}

export function findDuplicateCallouts(
  sites: Record<string, string>,
  zones: Record<string, string>,
): DuplicateCallouts {
  const siteDups = collectDuplicateGroups(sites);
  const zoneDups = collectDuplicateGroups(zones);
  return {
    sites: siteDups.groups,
    zones: zoneDups.groups,
    siteKeys: siteDups.keys,
    zoneKeys: zoneDups.keys,
  };
}

export function formatDuplicateCalloutError(dups: DuplicateCallouts): string | null {
  const parts: string[] = [];
  for (const group of dups.sites) {
    parts.push(`duplicate site label "${group.label}" (${group.keys.map((k) => `#${k}`).join(", ")})`);
  }
  for (const group of dups.zones) {
    parts.push(`duplicate zone label "${group.label}" (${group.keys.map((k) => `#${k}`).join(", ")})`);
  }
  return parts.length > 0 ? parts.join("; ") : null;
}
