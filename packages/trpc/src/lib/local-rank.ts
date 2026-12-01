// Local Rank app: the grid config per project and the scan runner. A scan is
// one keyword searched from every grid point through DataForSEO; the rows are
// created up front (queued) and filled in as each point returns, so the hub
// can draw the map while the scan is still running. Started from the hub
// (Scan now) and run in the background of that request (next/server after).

import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubLocalRankConfig,
  hubLocalRankPoint,
  hubLocalRankScan,
  hubProject,
  type LocalRankTopResult,
} from "@workspace/drizzle/schema";

import { describeDataForSeoError, searchGoogleMaps } from "./dataforseo";
import { TOP_RESULTS, aggregate, buildGrid, zoomForRadius } from "./local-rank-shared";
import { getPlaceDetails, mapLimit } from "./places";

// Parallel DataForSEO calls per scan. 13x13 = 169 points at ~3-6s each.
const CONCURRENCY = 8;
// A scan still "running" after this is dead (api restarted mid-scan).
const STALE_MS = 15 * 60 * 1000;

export { isDataForSeoConfigured } from "./dataforseo";

export type ConfigInput = { gridSize: number; radiusMiles: number; keywords: string[] };

export const getConfig = (projectId: string) =>
  db.query.hubLocalRankConfig.findFirst({ where: eq(hubLocalRankConfig.projectId, projectId) });

/** The listing's coordinates from Google Places. Throws when the place is unknown. */
async function placeCenter(placeId: string) {
  const place = await getPlaceDetails(placeId);
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (lat == null || lng == null) throw new Error("Google returned no location for this listing.");
  return { lat, lng };
}

/**
 * Create or replace the grid config, centered on the project's Google
 * listing (Settings). Replacing keeps the scans: history stays readable.
 */
export async function saveConfig(projectId: string, placeId: string, input: ConfigInput) {
  const existing = await getConfig(projectId);
  const center =
    existing && existing.placeId === placeId
      ? { lat: existing.centerLat, lng: existing.centerLng }
      : await placeCenter(placeId);
  const values = {
    placeId,
    centerLat: center.lat,
    centerLng: center.lng,
    gridSize: input.gridSize,
    radiusMiles: input.radiusMiles,
    keywords: input.keywords,
    updatedAt: new Date(),
  };
  await db
    .insert(hubLocalRankConfig)
    .values({ projectId, ...values })
    .onConflictDoUpdate({ target: hubLocalRankConfig.projectId, set: values });
}

/** Settings changed the listing: move the grid with it if the app is set up. */
export async function recenterIfConfigured(projectId: string, placeId: string) {
  const existing = await getConfig(projectId);
  if (!existing || existing.placeId === placeId) return;
  try {
    const center = await placeCenter(placeId);
    await db
      .update(hubLocalRankConfig)
      .set({ placeId, centerLat: center.lat, centerLng: center.lng, updatedAt: new Date() })
      .where(eq(hubLocalRankConfig.id, existing.id));
  } catch (error) {
    // The page shows "listing changed" and offers to re-center by hand.
    console.error(`[local-rank] recenter failed for ${projectId}`, error);
  }
}

/** Insert the scan and its (empty) points. Returns the scan id. */
export async function startScan(projectId: string, keyword: string): Promise<string> {
  const config = await getConfig(projectId);
  if (!config) throw new Error("Local Rank isn't set up for this project.");
  const cells = buildGrid(config);
  return db.transaction(async (tx) => {
    const [scan] = await tx
      .insert(hubLocalRankScan)
      .values({
        projectId,
        keyword,
        status: "queued",
        placeId: config.placeId,
        centerLat: config.centerLat,
        centerLng: config.centerLng,
        gridSize: config.gridSize,
        radiusMiles: config.radiusMiles,
        pointCount: cells.length,
      })
      .returning({ id: hubLocalRankScan.id });
    await tx.insert(hubLocalRankPoint).values(cells.map((c) => ({ scanId: scan!.id, ...c })));
    return scan!.id;
  });
}

/**
 * Search every point of a queued scan and write the ranks. Never throws:
 * a failed point is saved as such, a failed scan is marked failed.
 */
export async function runScan(scanId: string): Promise<void> {
  const scan = await db.query.hubLocalRankScan.findFirst({ where: eq(hubLocalRankScan.id, scanId) });
  if (!scan || scan.status !== "queued") return;
  await db
    .update(hubLocalRankScan)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(hubLocalRankScan.id, scanId));
  try {
    const points = await db.query.hubLocalRankPoint.findMany({ where: eq(hubLocalRankPoint.scanId, scanId) });
    // Viewport scaled to the grid, from the scan's own snapshot (reproducible).
    const zoom = zoomForRadius(scan.radiusMiles, scan.centerLat);
    let cost = 0;
    const results = await mapLimit(points, CONCURRENCY, async (point) => {
      try {
        const { items, cost: pointCost } = await searchGoogleMaps({
          keyword: scan.keyword,
          lat: point.lat,
          lng: point.lng,
          zoom,
        });
        cost += pointCost;
        const own = items.find((i) => i.place_id === scan.placeId);
        const rank = own?.rank_group ?? null;
        const topResults: LocalRankTopResult[] = items.slice(0, TOP_RESULTS).map((i) => ({
          rank: i.rank_group,
          title: i.title,
          placeId: i.place_id,
          cid: i.cid,
          rating: i.rating?.value ?? null,
          votes: i.rating?.votes_count ?? null,
        }));
        await db
          .update(hubLocalRankPoint)
          .set({ rank, fetched: true, topResults, error: null })
          .where(eq(hubLocalRankPoint.id, point.id));
        return { rank, fetched: true as const };
      } catch (error) {
        console.error(`[local-rank] point ${point.row},${point.col} failed for ${scanId}`, error);
        const message = describeDataForSeoError(error);
        await db
          .update(hubLocalRankPoint)
          .set({ rank: null, fetched: false, error: message })
          .where(eq(hubLocalRankPoint.id, point.id));
        return { rank: null, fetched: false as const, error: message };
      }
    });
    const failed = results.filter((r) => !r.fetched).length;
    if (failed === results.length) {
      const first = results.find((r) => "error" in r)?.error ?? "The ranking service returned an error.";
      throw new Error(`No point could be read. ${first}`);
    }
    const agg = aggregate(results);
    await db
      .update(hubLocalRankScan)
      .set({
        status: "done",
        ...agg,
        cost,
        error: failed ? `${failed} of ${results.length} points couldn't be read.` : null,
        finishedAt: new Date(),
      })
      .where(eq(hubLocalRankScan.id, scanId));
  } catch (error) {
    console.error(`[local-rank] scan ${scanId} failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(hubLocalRankScan)
      .set({ status: "failed", error: message.slice(0, 300), finishedAt: new Date() })
      .where(eq(hubLocalRankScan.id, scanId));
  }
}

/** Scans that never finished (api restarted mid-run) become failed. */
export async function sweepStaleScans(projectId: string) {
  await db
    .update(hubLocalRankScan)
    .set({ status: "failed", error: "The scan didn't finish. Run it again.", finishedAt: new Date() })
    .where(
      and(
        eq(hubLocalRankScan.projectId, projectId),
        inArray(hubLocalRankScan.status, ["queued", "running"]),
        lt(hubLocalRankScan.createdAt, new Date(Date.now() - STALE_MS))
      )
    );
}

/**
 * Scans started in the last hour (the per-project cap behind Scan now).
 * Failed scans don't count: they cost nothing and a setup problem shouldn't
 * lock the button for an hour.
 */
export async function recentScanCount(projectId: string, windowMs: number) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hubLocalRankScan)
    .where(
      and(
        eq(hubLocalRankScan.projectId, projectId),
        gt(hubLocalRankScan.createdAt, new Date(Date.now() - windowMs)),
        sql`${hubLocalRankScan.status} <> 'failed'`
      )
    );
  return row?.n ?? 0;
}

export async function deleteScan(projectId: string, scanId: string) {
  const deleted = await db
    .delete(hubLocalRankScan)
    .where(and(eq(hubLocalRankScan.id, scanId), eq(hubLocalRankScan.projectId, projectId)))
    .returning({ id: hubLocalRankScan.id });
  if (deleted.length) await db.delete(hubLocalRankPoint).where(eq(hubLocalRankPoint.scanId, scanId));
  return deleted.length > 0;
}

/** Remove the config and every scan: the app starts over. */
export async function resetLocalRank(projectId: string) {
  const scans = await db
    .select({ id: hubLocalRankScan.id })
    .from(hubLocalRankScan)
    .where(eq(hubLocalRankScan.projectId, projectId));
  if (scans.length) {
    await db.delete(hubLocalRankPoint).where(inArray(hubLocalRankPoint.scanId, scans.map((s) => s.id)));
    await db.delete(hubLocalRankScan).where(eq(hubLocalRankScan.projectId, projectId));
  }
  await db.delete(hubLocalRankConfig).where(eq(hubLocalRankConfig.projectId, projectId));
}

/** The project's Google listing as Local Rank sees it. */
export const projectListing = (projectId: string) =>
  db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { name: true, address: true, googlePlaceId: true },
  });
