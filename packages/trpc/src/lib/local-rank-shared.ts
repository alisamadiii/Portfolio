// Pure helpers for the Local Rank app (no db, no network): grid geometry,
// rank buckets, per-scan aggregates and the competitor roll-up. Unit-tested
// in apps/hub/lib/local-rank.test.ts.

import type { LocalRankTopResult } from "@workspace/drizzle/schema";

export const GRID_SIZES = [5, 7, 9, 11, 13] as const;
export type GridSize = (typeof GRID_SIZES)[number];
export const DEFAULT_GRID_SIZE: GridSize = 7;
// Local Falcon guidance: urban 1 to 2 mi, suburban 5, rural 10.
export const DEFAULT_RADIUS_MILES = 2;
export const RADIUS_MIN = 1;
export const RADIUS_MAX = 25;
export const MAX_KEYWORDS = 5;
export const KEYWORD_MAX_LENGTH = 80;
// Ranks past this are shown as "100+" (DataForSEO depth is 100 per point).
export const MAX_RANK = 100;
// How many results to keep per point for the competitor view.
export const TOP_RESULTS = 5;

export type GridCell = { row: number; col: number; lat: number; lng: number };

// Google Maps zoom sent with every point. The viewport at that zoom is what
// "a person standing there" sees; too tight and far points can't see the
// business at all, too wide and every point sees the same list.
export const ZOOM_MIN = 11;
export const ZOOM_MAX = 15;
const MERCATOR_METERS_PER_PX_Z0 = 156543.03;
const VIEWPORT_PX = 1000;
const METERS_PER_MILE = 1609.34;

/**
 * Zoom whose ~1000px viewport spans about the grid's width (2 x radius).
 * 1 mi -> 15, 2 -> 14, 5 -> 13, 10 -> 12, 25 -> 11 at mid latitudes.
 */
export function zoomForRadius(radiusMiles: number, lat: number): number {
  const spanMeters = Math.max(0.1, radiusMiles) * 2 * METERS_PER_MILE;
  const z = Math.log2((MERCATOR_METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180) * VIEWPORT_PX) / spanMeters);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z)));
}

const MILES_PER_DEG_LAT = 69.0;

/**
 * N x N points centered on the listing. `radiusMiles` is center to edge, so
 * adjacent points are 2r/(N-1) miles apart. Row 0 is north, col 0 is west.
 */
export function buildGrid(input: {
  centerLat: number;
  centerLng: number;
  gridSize: number;
  radiusMiles: number;
}): GridCell[] {
  const { centerLat, centerLng, gridSize, radiusMiles } = input;
  const half = (gridSize - 1) / 2;
  const spacing = gridSize > 1 ? (2 * radiusMiles) / (gridSize - 1) : 0;
  const latStep = spacing / MILES_PER_DEG_LAT;
  const lngStep = spacing / (MILES_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180));
  const cells: GridCell[] = [];
  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      cells.push({
        row,
        col,
        lat: round7(centerLat + (half - row) * latStep),
        lng: round7(centerLng + (col - half) * lngStep),
      });
    }
  }
  return cells;
}

// DataForSEO takes at most 7 decimals in location_coordinate.
const round7 = (n: number) => Math.round(n * 1e7) / 1e7;

export type RankBucket = "pending" | "top3" | "top10" | "top20" | "low";

/** Color bucket for a grid circle. `low` = found past 20 or not found at all. */
export function rankBucket(rank: number | null, fetched: boolean): RankBucket {
  if (!fetched) return "pending";
  if (rank == null) return "low";
  if (rank <= 3) return "top3";
  if (rank <= 10) return "top10";
  if (rank <= 20) return "top20";
  return "low";
}

/** What the circle says: the rank, or "100+" when the business wasn't found. */
export function rankLabel(rank: number | null, fetched = true): string {
  if (!fetched) return "";
  if (rank == null || rank > MAX_RANK) return `${MAX_RANK}+`;
  return String(rank);
}

export type PointLike = { rank: number | null; fetched: boolean };

export type ScanAggregate = {
  avgRank: number | null;
  top3Pct: number | null;
  top10Pct: number | null;
  bestRank: number | null;
  worstRank: number | null;
  foundCount: number;
};

/**
 * Numbers for one scan. Average, best and worst use the points where the
 * business was found; the top-3 / top-10 shares are over every point (a
 * missing point counts against you). All null when nothing was found.
 */
export function aggregate(points: PointLike[]): ScanAggregate {
  const total = points.length;
  const found = points.filter((p): p is { rank: number; fetched: true } => p.fetched && p.rank != null);
  if (total === 0 || found.length === 0) {
    return { avgRank: null, top3Pct: null, top10Pct: null, bestRank: null, worstRank: null, foundCount: 0 };
  }
  const ranks = found.map((p) => p.rank);
  const sum = ranks.reduce((a, b) => a + b, 0);
  return {
    avgRank: round1(sum / ranks.length),
    top3Pct: round1((ranks.filter((r) => r <= 3).length / total) * 100),
    top10Pct: round1((ranks.filter((r) => r <= 10).length / total) * 100),
    bestRank: Math.min(...ranks),
    worstRank: Math.max(...ranks),
    foundCount: found.length,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export type Competitor = {
  key: string;
  title: string;
  placeId: string | null;
  /** Points where this business was in the top 3. */
  top3Count: number;
  /** Points where it appeared in the saved top results at all. */
  appearances: number;
  avgRank: number;
};

/**
 * Who shows up around the business: every saved top result across the grid,
 * grouped by place, excluding the business itself. Sorted by top-3 presence,
 * then appearances, then average rank.
 */
export function competitors(
  points: { topResults: LocalRankTopResult[] | null }[],
  ownPlaceId: string | null
): Competitor[] {
  const byKey = new Map<string, { title: string; placeId: string | null; ranks: number[]; top3: number }>();
  for (const point of points) {
    for (const r of point.topResults ?? []) {
      if (ownPlaceId && r.placeId === ownPlaceId) continue;
      const key = r.placeId ?? r.cid ?? `title:${r.title.toLowerCase()}`;
      const entry = byKey.get(key) ?? { title: r.title, placeId: r.placeId, ranks: [], top3: 0 };
      entry.ranks.push(r.rank);
      if (r.rank <= 3) entry.top3 += 1;
      byKey.set(key, entry);
    }
  }
  return [...byKey.entries()]
    .map(([key, e]) => ({
      key,
      title: e.title,
      placeId: e.placeId,
      top3Count: e.top3,
      appearances: e.ranks.length,
      avgRank: round1(e.ranks.reduce((a, b) => a + b, 0) / e.ranks.length),
    }))
    .sort((a, b) => b.top3Count - a.top3Count || b.appearances - a.appearances || a.avgRank - b.avgRank);
}

/** Trim, drop empties and duplicates (case-insensitive), cap the count. */
export function normalizeKeywords(input: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const k = raw.trim().replace(/\s+/g, " ").slice(0, KEYWORD_MAX_LENGTH);
    if (!k) continue;
    const key = k.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

export const pointCount = (gridSize: number) => gridSize * gridSize;

const STOP_WORDS = new Set(["the", "and", "of", "a", "an", "&", "llc", "inc", "co", "shop", "near", "me"]);
const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s&]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w));

/**
 * Whether a keyword is really the business's own name (a brand lookup, not
 * what a new customer searches). True when one contains the other, or when
 * the keyword starts with the name's first word (the brand) and shares more
 * of it. "auto repair" against "Jax Auto Lab & Repair Shop" stays false.
 */
export function looksLikeBusinessName(keyword: string, businessName: string | null | undefined): boolean {
  if (!businessName) return false;
  const k = keyword.trim().toLowerCase();
  const n = businessName.trim().toLowerCase();
  if (!k || !n) return false;
  if (n.includes(k) || k.includes(n)) return true;
  const kw = words(k);
  const nw = words(n);
  if (kw.length < 2 || nw.length === 0 || kw[0] !== nw[0]) return false;
  const set = new Set(nw);
  return kw.filter((w) => set.has(w)).length >= 2;
}
