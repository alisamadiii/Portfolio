// Pure export helpers for Local Rank: the scan as CSV, and a ready-to-paste
// brief (instructions + numbers + CSV) for ChatGPT / Claude. No React, no
// network; tested in local-rank-export.test.ts.

import { rankLabel } from "@workspace/trpc/lib/local-rank-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

type Scan = RouterOutputs["localRank"]["getScan"];
type HistoryScan = RouterOutputs["localRank"]["listScans"][number];

export type ExportMeta = {
  businessName: string | null;
  address: string | null;
  keyword: string;
  gridSize: number;
  radiusMiles: number;
};

const TOP_COLUMNS = 5;

/** RFC 4180 style: quote when needed, double inner quotes. */
const cell = (value: string | number | null | undefined): string => {
  if (value == null) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * One row per grid point. `rank` is empty when the business wasn't in the
 * top 100 there; top1..top5 are the businesses Google showed first.
 */
export function scanToCsv(scan: Pick<Scan, "points">): string {
  const header = ["row", "col", "lat", "lng", "rank", ...Array.from({ length: TOP_COLUMNS }, (_, i) => `top${i + 1}`)];
  const lines = [header.join(",")];
  for (const p of scan.points) {
    const tops = Array.from({ length: TOP_COLUMNS }, (_, i) => p.topResults[i]?.title ?? null);
    lines.push([p.row, p.col, p.lat, p.lng, p.fetched ? p.rank : null, ...tops].map(cell).join(","));
  }
  return lines.join("\n");
}

const fmt = (n: number | null | undefined, suffix = "") => (n == null ? "unknown" : `${n}${suffix}`);

/**
 * The whole picture as text an AI can work from: what the grid is, how the
 * business did, who wins the top spots, the trend, then the CSV.
 */
export function scanToAiBrief(input: {
  meta: ExportMeta;
  scan: Scan;
  history: HistoryScan[];
}): string {
  const { meta, scan, history } = input;
  const business = meta.businessName ?? "the business";
  const where = meta.address ? ` at ${meta.address}` : "";
  const done = history.filter((h) => h.status === "done" && h.avgRank != null).slice(0, 10);

  const lines: string[] = [
    "You are a local SEO specialist. Below is a Google Maps rank grid for one keyword.",
    `Each row is a Google Maps search for "${meta.keyword}" made from one point on a ${meta.gridSize} x ${meta.gridSize} grid centered on ${business}${where}, ${meta.radiusMiles} miles from the center to the edge. "rank" is where ${business} appeared in that point's results (empty = not in the top 100). top1..top5 are the businesses Google showed first at that point.`,
    "Explain where we rank well and badly and why, what the businesses taking the top spots do that we don't (reviews, categories, name, proximity, website), and give a prioritized plan to improve this keyword's ranking across the grid. Be concrete.",
    "",
    `Business: ${business}${where}`,
    `Keyword: ${meta.keyword}`,
    `Scanned: ${scan.finishedAt ?? scan.createdAt}`,
    `Grid: ${meta.gridSize} x ${meta.gridSize}, ${meta.radiusMiles} mi radius, ${scan.pointCount} points`,
    `Found at ${fmt(scan.foundCount)} of ${scan.pointCount} points`,
    `Average rank (where found): ${fmt(scan.avgRank)}`,
    `Top 3 share: ${fmt(scan.top3Pct, "%")}, Top 10 share: ${fmt(scan.top10Pct, "%")}`,
    `Best: ${scan.bestRank == null ? "unknown" : rankLabel(scan.bestRank)}, Worst: ${scan.worstRank == null ? "unknown" : rankLabel(scan.worstRank)}`,
  ];

  if (done.length > 1) {
    lines.push("", "Trend (newest first, average rank where found):");
    for (const h of done) lines.push(`- ${(h.finishedAt ?? h.createdAt).slice(0, 10)}: avg ${h.avgRank}, top 3 ${fmt(h.top3Pct, "%")}`);
  }

  if (scan.competitors.length) {
    lines.push("", "Who takes the top spots across the grid:");
    for (const c of scan.competitors) {
      lines.push(`- ${c.title}: in the top 3 at ${c.top3Count} of ${scan.pointCount} points, average rank ${c.avgRank}`);
    }
  }

  lines.push("", "Grid data (CSV):", scanToCsv(scan));
  return lines.join("\n");
}

/** Safe file name for a download: `local-rank-auto-repair-2026-11-30.csv`. */
export function exportFileName(keyword: string, iso: string): string {
  const slug = keyword.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "scan";
  return `local-rank-${slug}-${iso.slice(0, 10)}.csv`;
}
