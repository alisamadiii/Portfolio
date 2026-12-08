import { NextResponse, type NextRequest } from "next/server";

import { and, eq, isNotNull } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReviewAi, hubReviewsSource } from "@workspace/drizzle/schema";
import { isApifyConfigured, syncGoogleReviews } from "@workspace/trpc/lib/google-reviews";
import { ensureGbpNotifications, gbpConnectedProjectIds, syncGbpProject } from "@workspace/trpc/lib/google-sync";
import { mapLimit } from "@workspace/trpc/lib/places";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";

// Each project's scrape can take a minute or two; keep the request open.
export const maxDuration = 900;

/**
 * Daily Google reviews sync for every project on a monthly plan:
 * - connected to Google (Business Profile API): read EVERY review once a day,
 *   so reviews deleted on Google are removed (the 10-minute /api/cron/reviews-ai
 *   only reads new pages while replies are on), and re-point its Google
 *   account at the Pub/Sub topic (the /api/webhook/gbp push);
 * - not connected: re-scrape the listing with Apify and save new reviews.
 * Triggered by a Coolify scheduled task on the api service:
 *   curl -fsS -H "Authorization: Bearer $INTERNAL_API_SECRET" http://localhost:3000/api/cron/google-reviews
 * `?projectId=…` limits the run to one project (manual testing).
 * Uses the existing server-to-server INTERNAL_API_SECRET, never
 * BETTER_AUTH_SECRET (that one signs login sessions).
 */
export async function GET(request: NextRequest) {
  if (
    !process.env.INTERNAL_API_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.INTERNAL_API_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const only = request.nextUrl.searchParams.get("projectId");

  const gbp = await db
    .select({ projectId: hubReviewAi.projectId })
    .from(hubReviewAi)
    .innerJoin(hubProject, eq(hubProject.id, hubReviewAi.projectId))
    .where(
      and(
        isNotNull(hubReviewAi.connectedUserId),
        isNotNull(hubReviewAi.gbpLocation),
        only ? eq(hubReviewAi.projectId, only) : undefined
      )
    );
  const gbpAllowed = await projectsAllowingApp(gbp.map((p) => p.projectId), "google-reviews");
  const gbpResults = await mapLimit(gbp.filter((p) => gbpAllowed.has(p.projectId)), 3, async ({ projectId }) => ({
    projectId,
    result: await (async () => {
      await ensureGbpNotifications(projectId);
      return syncGbpProject(projectId, { full: true });
    })(),
  }));

  if (!isApifyConfigured()) {
    return NextResponse.json({
      gbp: gbpResults.filter((r) => r.result.ok).length,
      error: "APIFY_TOKEN is not set",
    });
  }

  const sources = await db
    .select({ projectId: hubReviewsSource.projectId })
    .from(hubReviewsSource)
    .innerJoin(hubProject, eq(hubProject.id, hubReviewsSource.projectId))
    .where(
      and(
        eq(hubReviewsSource.provider, "google"),
        only ? eq(hubReviewsSource.projectId, only) : undefined
      )
    );

  const allowed = await projectsAllowingApp(sources.map((s) => s.projectId), "google-reviews");
  // Connected projects read the API instead; the scraper never touches them.
  const connected = await gbpConnectedProjectIds(sources.map((s) => s.projectId));
  const results = await mapLimit(sources.filter((s) => allowed.has(s.projectId) && !connected.has(s.projectId)), 3, async ({ projectId }) => ({
    projectId,
    result: await syncGoogleReviews(projectId),
  }));

  return NextResponse.json({
    gbp: gbpResults.filter((r) => r.result.ok).length,
    synced: results.filter((r) => r.result.ok).length,
    added: results.reduce((n, r) => n + (r.result.ok ? r.result.added : 0), 0),
    failed: [...gbpResults, ...results].filter((r) => !r.result.ok).map((r) => r.projectId),
  });
}
