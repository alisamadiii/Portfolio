import { NextResponse, type NextRequest } from "next/server";

import { and, eq, isNotNull, ne } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReviewAi } from "@workspace/drizzle/schema";
import { runReviewsAi } from "@workspace/trpc/lib/google-sync";
import { mapLimit } from "@workspace/trpc/lib/places";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";

export const maxDuration = 300;

/**
 * Google page tick: for every project on a monthly plan with a Google Business
 * Profile connected and replies on (Suggest or Auto), save new reviews,
 * draft replies, and post the scheduled ones whose wait is over. Without
 * ANTHROPIC_API_KEY reviews still sync; drafts are written once it's set.
 * Coolify scheduled task on the api service, every 10 minutes:
 *   node -e "require('http').get({host:'localhost',port:3000,path:'/api/cron/reviews-ai',headers:{authorization:'Bearer '+process.env.INTERNAL_API_SECRET}})"
 * `?projectId=…` limits the run to one project (manual testing).
 */
export async function GET(request: NextRequest) {
  if (
    !process.env.INTERNAL_API_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.INTERNAL_API_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const only = request.nextUrl.searchParams.get("projectId");
  const projects = await db
    .select({ projectId: hubReviewAi.projectId })
    .from(hubReviewAi)
    .innerJoin(hubProject, eq(hubProject.id, hubReviewAi.projectId))
    .where(
      and(
        isNotNull(hubReviewAi.connectedUserId),
        isNotNull(hubReviewAi.gbpLocation),
        ne(hubReviewAi.mode, "off"),
        only ? eq(hubReviewAi.projectId, only) : undefined
      )
    );

  const allowed = await projectsAllowingApp(projects.map((p) => p.projectId), "google-reviews");
  const results = await mapLimit(projects.filter((p) => allowed.has(p.projectId)), 3, async ({ projectId }) => ({
    projectId,
    result: await runReviewsAi(projectId),
  }));

  return NextResponse.json({
    polled: results.filter((r) => r.result.ok).length,
    added: results.reduce((n, r) => n + (r.result.ok ? r.result.added : 0), 0),
    posted: results.reduce((n, r) => n + (r.result.ok ? r.result.posted : 0), 0),
    awaiting: results.reduce((n, r) => n + (r.result.ok ? r.result.awaiting : 0), 0),
    failed: results.filter((r) => !r.result.ok).map((r) => r.projectId),
  });
}
