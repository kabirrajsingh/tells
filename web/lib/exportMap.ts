export interface ExportBanner {
  title: string;
  subtitle: string;
  barHeight: number;
}

const BANNER_TITLE_MAX = 72;
const BANNER_SUBTITLE_MAX = 96;
const BANNER_BAR_HEIGHT = 44;

function clampBannerText(raw: string, max: number): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function exportSlug(raw: string): string {
  const slug = raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "tells";
}

export function buildMapExportFilename(
  teamLabel: string,
  mapName: string,
  tab: string,
  side: string,
): string {
  return `tells-${exportSlug(teamLabel)}-${exportSlug(mapName)}-${exportSlug(tab)}-${exportSlug(side)}.png`;
}

export function buildReplayFrameFilename(
  mapName: string,
  exampleNum: number,
  tSec: number,
): string {
  const mapSlug = exportSlug(mapName);
  const ex = Math.max(1, Math.floor(Number.isFinite(exampleNum) ? exampleNum : 1));
  const timeSlug = !Number.isFinite(tSec) || tSec < 0 ? "buy" : `${Math.round(tSec)}s`;
  return `tells-replay-${mapSlug}-example-${ex}-${timeSlug}.png`;
}

export function composeExportBanner(
  title: string,
  subtitle: string,
  maxTitleLen = BANNER_TITLE_MAX,
  maxSubtitleLen = BANNER_SUBTITLE_MAX,
): ExportBanner {
  return {
    title: clampBannerText(title, maxTitleLen),
    subtitle: clampBannerText(subtitle, maxSubtitleLen),
    barHeight: BANNER_BAR_HEIGHT,
  };
}
