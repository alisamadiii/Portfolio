import "server-only";

// Server side of the Google reviews website widget and the plain feed:
// what the website shows, read from the saved reviews (hub_review) with the
// Google page's rules. Used by apps/api /api/agency/reviews/[projectId]
// (reviews.js), /api/agency/reviews-widget/[projectId] (reviews-widget.js)
// and the hub's Website widget preview.

import { and, desc, eq, isNull, or, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatSettings, hubProject, hubReview, hubReviewAi, hubReviewWidget, hubReviewsSource } from "@workspace/drizzle/schema";

import { cleanReviewText } from "./google-reviews-shared";
import { reviewTargetUrl } from "./project-business-shared";
import { DEFAULT_ACCENT, DEFAULT_TITLE, widgetPayload, type WidgetPayload, type WidgetSettings } from "./review-widget-shared";

/** Same rule as isFeedReview: the owner's choice per review, else 5 stars with text while autoShow is on. */
export const feedReviewWhere = (projectId: string, autoShow: boolean) =>
  and(
    eq(hubReview.projectId, projectId),
    eq(hubReview.provider, "google"),
    eq(hubReview.deletedOnGoogle, false),
    or(
      eq(hubReview.showOnSite, true),
      autoShow
        ? and(isNull(hubReview.showOnSite), eq(hubReview.rating, 5), sql`coalesce(trim(${hubReview.text}), '') <> ''`)
        : sql`false`
    )
  );

/** The listing behind a project's reviews: Google connection first, else the Apify source. null = neither. */
export async function reviewsListing(projectId: string) {
  const [project, source, gbp] = await Promise.all([
    db.query.hubProject.findFirst({
      where: eq(hubProject.id, projectId),
      columns: { name: true, googlePlaceId: true, googleReviewUrl: true },
    }),
    db.query.hubReviewsSource.findFirst({
      where: and(eq(hubReviewsSource.projectId, projectId), eq(hubReviewsSource.provider, "google")),
    }),
    db.query.hubReviewAi.findFirst({ where: eq(hubReviewAi.projectId, projectId) }),
  ]);
  const connected = !!(gbp?.connectedUserId && gbp.gbpLocation);
  if (!project || (!source && !connected)) return null;
  return {
    name: connected ? (gbp.locationTitle ?? project.name) : project.name,
    rating: connected ? gbp.averageRating : (source?.rating ?? null),
    total: connected ? gbp.totalReviewCount : (source?.totalReviews ?? null),
    // The pasted Business Profile link first, else Google's own, else the place id link.
    writeReviewUrl:
      (project.googleReviewUrl || (connected ? gbp.newReviewUri : null)) ??
      reviewTargetUrl({ googlePlaceId: project.googlePlaceId ?? source?.externalId ?? null, googleReviewUrl: null }),
    mapsUrl: (connected ? gbp.mapsUri : null) ?? source?.url ?? null,
    autoShow: gbp?.autoShowOnSite ?? true,
    showReplies: gbp?.showReplyOnSite ?? true,
  };
}

/** The saved widget settings (defaults until the first save) + its cache version. */
export async function widgetSettings(projectId: string, listing: { autoShow: boolean; showReplies: boolean } | null) {
  const [row, chat] = await Promise.all([
    db.query.hubReviewWidget.findFirst({ where: eq(hubReviewWidget.projectId, projectId) }),
    db.query.hubChatSettings.findFirst({ where: eq(hubChatSettings.projectId, projectId), columns: { accent: true } }),
  ]);
  const settings: WidgetSettings & { autoShow: boolean } = {
    layout: row?.layout ?? "carousel",
    // The site's AI chat color when it has one, so both widgets match.
    accent: row?.accent ?? chat?.accent ?? DEFAULT_ACCENT,
    theme: row?.theme ?? "light",
    count: row?.count ?? 12,
    title: row?.title ?? DEFAULT_TITLE,
    badgeSide: row?.badgeSide ?? "left",
    showReplies: listing?.showReplies ?? true,
    autoShow: listing?.autoShow ?? true,
  };
  return { settings, version: row?.version ?? 0 };
}

/** Everything the widget renders. reviews: [] when nothing is connected or shown (the widget renders nothing). */
export async function loadWidgetPayload(
  projectId: string,
  override?: Partial<WidgetSettings> & { autoShow?: boolean }
): Promise<WidgetPayload & { version: number; autoShow: boolean }> {
  const listing = await reviewsListing(projectId);
  const { settings: saved, version } = await widgetSettings(projectId, listing);
  const { autoShow: savedAutoShow, ...base } = saved;
  const { autoShow = savedAutoShow, ...rest } = override ?? {};
  const settings = { ...base, ...rest };
  const empty = { name: null, rating: null, total: null, mapsUrl: null, writeReviewUrl: null };
  if (!listing) return { ...widgetPayload(settings, empty, [0, 0, 0, 0, 0], []), version, autoShow };

  const [rows, counts] = await Promise.all([
    db
      .select()
      .from(hubReview)
      .where(feedReviewWhere(projectId, autoShow))
      .orderBy(desc(hubReview.publishedAt))
      .limit(50),
    db
      .select({ rating: hubReview.rating, n: sql<number>`count(*)::int` })
      .from(hubReview)
      .where(and(eq(hubReview.projectId, projectId), eq(hubReview.deletedOnGoogle, false)))
      .groupBy(hubReview.rating),
  ]);
  const stars = [5, 4, 3, 2, 1].map((s) => counts.find((c) => c.rating === s)?.n ?? 0) as WidgetPayload["stars"];
  const reviews = rows.map((r) => ({
    id: r.id,
    name: r.authorName,
    photo: r.authorPhotoUrl,
    stars: r.rating,
    // Rows saved before cleanReviewText existed may still hold <br> tags.
    text: cleanReviewText(r.text) ?? "",
    date: r.publishedAt.toISOString().slice(0, 10),
    reply: cleanReviewText(r.ownerReply),
  }));
  const summary = {
    name: listing.name,
    rating: listing.rating,
    total: listing.total,
    mapsUrl: listing.mapsUrl,
    writeReviewUrl: listing.writeReviewUrl,
  };
  return { ...widgetPayload(settings, summary, stars, reviews), version, autoShow };
}
