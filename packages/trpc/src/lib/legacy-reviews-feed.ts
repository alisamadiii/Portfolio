import "server-only";

// Legacy reviews feed (FROZEN 2026-12-09). Google reviews moved to Javably
// (javably.com, its w.js widget replaces reviews.js). Nothing syncs into
// hub_review / hub_reviews_source anymore; this only serves what was saved to
// the client sites that still embed apps/api/public/reviews.js through
// /api/agency/reviews/[projectId]. Delete it with that route, the script and
// both tables once those sites use Javably.

import { and, eq, isNull, or, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReview, hubReviewsSource } from "@workspace/drizzle/schema";

import { reviewTargetUrl } from "./project-business-shared";

export { cleanReviewText } from "./legacy-reviews-feed-shared";

/** Saved reviews the website shows: the owner's per-review choice, else 5 stars with text (isFeedReview, in SQL). */
export const feedReviewWhere = (projectId: string) =>
  and(
    eq(hubReview.projectId, projectId),
    eq(hubReview.provider, "google"),
    eq(hubReview.deletedOnGoogle, false),
    or(
      eq(hubReview.showOnSite, true),
      and(isNull(hubReview.showOnSite), eq(hubReview.rating, 5), sql`coalesce(trim(${hubReview.text}), '') <> ''`)
    )
  );

/** The listing behind a project's saved reviews (rating and total as last scraped). null = never had one. */
export async function reviewsListing(projectId: string) {
  const [project, source] = await Promise.all([
    db.query.hubProject.findFirst({
      where: eq(hubProject.id, projectId),
      columns: { name: true, googlePlaceId: true, googleReviewUrl: true },
    }),
    db.query.hubReviewsSource.findFirst({
      where: and(eq(hubReviewsSource.projectId, projectId), eq(hubReviewsSource.provider, "google")),
    }),
  ]);
  if (!project || !source) return null;
  return {
    name: project.name,
    rating: source.rating ?? null,
    total: source.totalReviews ?? null,
    // The pasted Business Profile link first, else the place id link.
    writeReviewUrl: reviewTargetUrl({
      googlePlaceId: project.googlePlaceId ?? source.externalId ?? null,
      googleReviewUrl: project.googleReviewUrl,
    }),
    mapsUrl: source.url ?? null,
  };
}
