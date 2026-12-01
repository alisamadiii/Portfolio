import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { hubLocalRankPoint, hubLocalRankScan } from "@workspace/drizzle/schema";

import { adminProcedure, cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../init";
import {
  deleteScan,
  getConfig,
  isDataForSeoConfigured,
  projectListing,
  recentScanCount,
  resetLocalRank,
  runScan,
  saveConfig,
  startScan,
  sweepStaleScans,
} from "../lib/local-rank";
import {
  GRID_SIZES,
  KEYWORD_MAX_LENGTH,
  MAX_KEYWORDS,
  RADIUS_MAX,
  RADIUS_MIN,
  competitors,
  normalizeKeywords,
} from "../lib/local-rank-shared";
import { isAdminUser } from "../lib/authz-shared";
import { requirePaidPlan } from "../lib/payment/entitlements";
import { rateLimit } from "../middleware/rate-limit";

// Local Rank (core page): a geo-grid of Google Maps searches around the
// project's Google listing (Settings), one keyword per scan, through
// DataForSEO. Reading is open to every role like Site Monitor; setting up and
// scanning cost us money, so they need a paid plan. Scans are manual only;
// the scan runs after the response and the page polls it.
const paidGate = <T extends { user: { email: string; role?: string | null }; projectId: string }>(ctx: T) =>
  requirePaidPlan(ctx.user, ctx.projectId, "Local Rank scanning");

// Every point of a scan is a paid DataForSEO call. The per-project count in
// the DB (finished or running scans) is the real cap; the looser IP limit is
// an abuse backstop and is per process.
const SCAN_LIMIT = { max: 3, windowMs: 60 * 60 * 1000 };
const IP_LIMIT = { max: 10, windowMs: 60 * 60 * 1000, scope: "local-rank" };
const HISTORY_LIMIT = 30;

const configInput = z.object({
  gridSize: z.number().int().refine((n): n is (typeof GRID_SIZES)[number] => (GRID_SIZES as readonly number[]).includes(n), {
    message: "Pick a grid size from the list.",
  }),
  radiusMiles: z.number().min(RADIUS_MIN).max(RADIUS_MAX),
  keywords: z.array(z.string().trim().max(KEYWORD_MAX_LENGTH)).min(1).max(MAX_KEYWORDS),
});

const notConfigured = () =>
  new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Rank tracking isn't set up yet. Contact support.",
  });

const scanSummary = (s: typeof hubLocalRankScan.$inferSelect) => ({
  id: s.id,
  keyword: s.keyword,
  status: s.status,
  gridSize: s.gridSize,
  radiusMiles: s.radiusMiles,
  pointCount: s.pointCount,
  avgRank: s.avgRank,
  top3Pct: s.top3Pct,
  top10Pct: s.top10Pct,
  bestRank: s.bestRank,
  worstRank: s.worstRank,
  foundCount: s.foundCount,
  error: s.error,
  createdAt: s.createdAt.toISOString(),
  finishedAt: s.finishedAt?.toISOString() ?? null,
});

/** The scan, scoped to the project. */
async function projectScan(projectId: string, scanId: string) {
  const scan = await db.query.hubLocalRankScan.findFirst({
    where: and(eq(hubLocalRankScan.id, scanId), eq(hubLocalRankScan.projectId, projectId)),
  });
  if (!scan) throw new TRPCError({ code: "NOT_FOUND", message: "That scan doesn't exist." });
  return scan;
}

export const localRankRouter = createTRPCRouter({
  /** Listing, config (null = not set up) and the latest scan per keyword. */
  get: cmsProcedure.query(async ({ ctx }) => {
    await sweepStaleScans(ctx.projectId);
    const [project, config] = await Promise.all([projectListing(ctx.projectId), getConfig(ctx.projectId)]);
    const latest = config
      ? await db
          .selectDistinctOn([hubLocalRankScan.keyword])
          .from(hubLocalRankScan)
          .where(eq(hubLocalRankScan.projectId, ctx.projectId))
          .orderBy(hubLocalRankScan.keyword, desc(hubLocalRankScan.createdAt))
      : [];
    return {
      placeId: project?.googlePlaceId ?? null,
      businessName: project?.name ?? null,
      address: project?.address ?? null,
      configured: isDataForSeoConfigured(),
      config: config
        ? {
            gridSize: config.gridSize,
            radiusMiles: config.radiusMiles,
            keywords: config.keywords,
            centerLat: config.centerLat,
            centerLng: config.centerLng,
            // Settings points at another listing than the grid was built on.
            listingChanged: Boolean(project?.googlePlaceId && project.googlePlaceId !== config.placeId),
          }
        : null,
      latestByKeyword: Object.fromEntries(latest.map((s) => [s.keyword, scanSummary(s)])),
    };
  }),

  /** Create or change the grid and keywords. The center follows the listing in Settings. */
  setup: cmsFullAccessProcedure.input(configInput).mutation(async ({ ctx, input }) => {
    await paidGate(ctx);
    const project = await projectListing(ctx.projectId);
    if (!project?.googlePlaceId) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Set your Google listing in Settings first." });
    }
    const keywords = normalizeKeywords(input.keywords);
    if (!keywords.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Add at least one keyword." });
    try {
      await saveConfig(ctx.projectId, project.googlePlaceId, { ...input, keywords });
    } catch (error) {
      console.error("[local-rank] setup failed", error);
      throw new TRPCError({ code: "BAD_GATEWAY", message: "We couldn't locate your listing on Google Maps. Try again." });
    }
    return { ok: true };
  }),

  /** Run one keyword over the grid. Returns right away; poll getScan. */
  scanNow: cmsFullAccessProcedure
    .input(z.object({ keyword: z.string().trim().min(1).max(KEYWORD_MAX_LENGTH) }))
    .mutation(async ({ ctx, input }) => {
      if (!isDataForSeoConfigured()) throw notConfigured();
      await paidGate(ctx);
      const config = await getConfig(ctx.projectId);
      if (!config) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Set up Local Rank first." });
      const keyword = config.keywords.find((k) => k.toLowerCase() === input.keyword.toLowerCase());
      if (!keyword) throw new TRPCError({ code: "BAD_REQUEST", message: "That keyword isn't in your list." });
      const [running] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(hubLocalRankScan)
        .where(
          and(
            eq(hubLocalRankScan.projectId, ctx.projectId),
            eq(hubLocalRankScan.keyword, keyword),
            sql`${hubLocalRankScan.status} in ('queued', 'running')`
          )
        );
      if (running?.n) {
        throw new TRPCError({ code: "CONFLICT", message: "A scan for this keyword is already running." });
      }
      // Admins skip the caps: the testing escape hatch (Ali, 2026-11-30), not
      // a bug. Clients keep 3 scans an hour per project.
      if (!isAdminUser(ctx.user)) {
        if ((await recentScanCount(ctx.projectId, SCAN_LIMIT.windowMs)) >= SCAN_LIMIT.max) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: `You can run ${SCAN_LIMIT.max} scans per hour. Try again later.`,
          });
        }
        await rateLimit(IP_LIMIT.max, IP_LIMIT.windowMs, IP_LIMIT.scope);
      }
      const scanId = await startScan(ctx.projectId, keyword);
      after(() => runScan(scanId));
      return { scanId };
    }),

  /** One scan with every grid point (unfetched points are still pending). */
  getScan: cmsProcedure.input(z.object({ scanId: z.string().uuid() })).query(async ({ ctx, input }) => {
    const scan = await projectScan(ctx.projectId, input.scanId);
    const points = await db
      .select()
      .from(hubLocalRankPoint)
      .where(eq(hubLocalRankPoint.scanId, scan.id))
      .orderBy(asc(hubLocalRankPoint.row), asc(hubLocalRankPoint.col));
    return {
      ...scanSummary(scan),
      placeId: scan.placeId,
      centerLat: scan.centerLat,
      centerLng: scan.centerLng,
      fetchedCount: points.filter((p) => p.fetched).length,
      points: points.map((p) => ({
        id: p.id,
        row: p.row,
        col: p.col,
        lat: p.lat,
        lng: p.lng,
        rank: p.rank,
        fetched: p.fetched,
        error: p.error,
        topResults: p.topResults ?? [],
      })),
      competitors: competitors(points, scan.placeId).slice(0, 10),
    };
  }),

  /** Past scans of one keyword, newest first (no points). */
  listScans: cmsProcedure
    .input(z.object({ keyword: z.string().trim().min(1).max(KEYWORD_MAX_LENGTH) }))
    .query(async ({ ctx, input }) => {
      const rows = await db
        .select()
        .from(hubLocalRankScan)
        .where(and(eq(hubLocalRankScan.projectId, ctx.projectId), eq(hubLocalRankScan.keyword, input.keyword)))
        .orderBy(desc(hubLocalRankScan.createdAt))
        .limit(HISTORY_LIMIT);
      return rows.map(scanSummary);
    }),

  deleteScan: cmsFullAccessProcedure
    .input(z.object({ scanId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await deleteScan(ctx.projectId, input.scanId);
      return { ok: true };
    }),

  /** Remove the grid and every scan. */
  reset: cmsFullAccessProcedure.mutation(async ({ ctx }) => {
    await resetLocalRank(ctx.projectId);
    return { ok: true };
  }),

  /** What the project's scans have cost so far (admin only). */
  costSummary: adminProcedure.input(z.object({ projectId: z.string().uuid() })).query(async ({ input }) => {
    const [row] = await db
      .select({
        scans: sql<number>`count(*)::int`,
        cost: sql<number>`coalesce(sum(${hubLocalRankScan.cost}), 0)::float`,
      })
      .from(hubLocalRankScan)
      .where(eq(hubLocalRankScan.projectId, input.projectId));
    return { scans: row?.scans ?? 0, cost: row?.cost ?? 0 };
  }),
});
