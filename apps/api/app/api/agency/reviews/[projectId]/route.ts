import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReview } from "@workspace/drizzle/schema";
import { cleanReviewText, feedReviewWhere, reviewsListing } from "@workspace/trpc/lib/legacy-reviews-feed";
import { getEntitlements } from "@workspace/trpc/lib/payment/entitlements";
import { FREE_PLAN } from "@workspace/trpc/lib/payment/plans";

import { corsHeaders, isAllowedOrigin, parseProjectIdParam } from "@/lib/agency-public";

// ─── Legacy Google reviews feed (FROZEN 2026-12-09) ─────────────
// Google reviews moved to Javably; its w.js widget replaces reviews.js. This
// endpoint stays for the client sites that still embed public/reviews.js: the
// listing's last known rating and the saved reviews the website shows
// (isFeedReview: the owner's per-review choice, else 5 stars with text).
// Nothing new is saved anymore. Only the project's own domains
// (hub_project.origins + website URL) may read it, same check as the lead
// capture script. Delete with the script, lib/legacy-reviews-feed.ts and the
// hub_review / hub_reviews_source tables once those sites use Javably.

const METHODS = "GET, OPTIONS";
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function OPTIONS(req: Request) {
  return new Response(null, {
    status: 200,
    headers: corsHeaders(req.headers.get("origin"), METHODS),
  });
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId: projectIdParam } = await params;
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin, METHODS);
  const notFound = () =>
    NextResponse.json({ error: "Unknown project" }, { status: 404, headers });

  const projectId = parseProjectIdParam(projectIdParam);
  if (projectId === null) return notFound();

  const [project] = await db
    .select({
      origins: hubProject.origins,
      websiteUrl: hubProject.websiteUrl,
      name: hubProject.name,
      googlePlaceId: hubProject.googlePlaceId,
      googleReviewUrl: hubProject.googleReviewUrl,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!project) return notFound();
  // Shown on the client's website while the project is on a monthly plan.
  const [entitlement] = await getEntitlements([projectId]);
  if (!entitlement || entitlement.plan === FREE_PLAN) return notFound();
  if (!isAllowedOrigin(origin, project)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  }

  const listing = await reviewsListing(projectId);
  if (!listing) return notFound();

  const requested = Number(new URL(req.url).searchParams.get("limit"));
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : DEFAULT_LIMIT;
  const reviews = await db
    .select()
    .from(hubReview)
    .where(feedReviewWhere(projectId))
    .orderBy(desc(hubReview.publishedAt))
    .limit(limit);

  return NextResponse.json(
    {
      business: {
        name: project.name,
        rating: listing.rating,
        totalReviews: listing.total,
        writeReviewUrl: listing.writeReviewUrl,
        mapsUrl: listing.mapsUrl,
      },
      reviews: reviews.map((r) => ({
        id: r.id,
        author: r.authorName,
        photo: r.authorPhotoUrl,
        rating: r.rating,
        // Rows saved before cleanReviewText existed may still hold <br> tags.
        text: cleanReviewText(r.text) ?? "",
        publishedAt: r.publishedAt.toISOString(),
        reply: cleanReviewText(r.ownerReply),
        url: r.reviewUrl,
      })),
    },
    { headers: { ...headers, "Cache-Control": "public, max-age=300" } }
  );
}
