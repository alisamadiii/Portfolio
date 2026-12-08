import "server-only";

// Google page sync: reads a connected project's reviews from the Google
// Business Profile API and saves every one in hub_review (source "gbp"), the
// same table the Apify scraper fills for projects that aren't connected. The
// page, stats, Home and the website feed read from there.
// First sync (and Sync now with full) = every page; later syncs stop at the
// first page older than the last sync. Then the reply queue gets the new
// unanswered reviews (./reviews-ai).

import { and, eq, inArray, notInArray, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubReview, hubReviewAi, hubReviewAiReply, hubReviewsSource } from "@workspace/drizzle/schema";

import { gbpToken, listGbpReviews, setGbpNotifications } from "./gbp";
import { notify } from "./notifications/notify";
import { notificationTemplates } from "./notifications/templates";
import { errorText, processDue, queueReplies, reviewsAiSettings, type ReviewAiSettings } from "./reviews-ai";
import {
  cleanComment,
  gbpReviewId,
  needsFullSync,
  reviewerName,
  starRating,
  toneExamplesFrom,
  type GbpReview,
} from "./reviews-ai-shared";

// 50 per page: 100 pages = 5,000 reviews, plenty for a local business.
const MAX_PAGES = 100;
// Incremental syncs re-read a day back so an edit Google indexed late isn't missed.
const OVERLAP_MS = 24 * 60 * 60 * 1000;

export const isGbpConnected = (s: ReviewAiSettings | null | undefined): s is ReviewAiSettings & {
  connectedUserId: string;
  gbpAccount: string;
  gbpLocation: string;
} => !!(s?.connectedUserId && s.gbpAccount && s.gbpLocation);

const toRow = (projectId: string, r: GbpReview) => ({
  projectId,
  provider: "google" as const,
  source: "gbp" as const,
  reviewId: gbpReviewId(r.name),
  reviewName: r.name,
  authorName: reviewerName(r),
  authorPhotoUrl: r.reviewer?.isAnonymous ? null : (r.reviewer?.profilePhotoUrl ?? null),
  rating: starRating(r.starRating) ?? 0,
  text: cleanComment(r.comment),
  publishedAt: new Date(r.createTime),
  updatedOnGoogle: r.updateTime ? new Date(r.updateTime) : null,
  ownerReply: r.reviewReply?.comment?.trim() || null,
  ownerReplyAt: r.reviewReply?.updateTime ? new Date(r.reviewReply.updateTime) : null,
  deletedOnGoogle: false,
});

/**
 * Save a batch of GBP reviews (insert new, refresh changed ones). Returns the
 * newly inserted rows. Used by the sync and, later, Pub/Sub notifications.
 */
export async function saveGbpReviews(projectId: string, reviews: GbpReview[]) {
  const rows = reviews.filter((r) => starRating(r.starRating)).map((r) => toRow(projectId, r));
  const inserted: { id: string; authorName: string; rating: number; publishedAt: Date }[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    const out = await db
      .insert(hubReview)
      .values(rows.slice(i, i + 200))
      .onConflictDoUpdate({
        target: [hubReview.projectId, hubReview.provider, hubReview.reviewId],
        set: {
          source: sql`excluded.source`,
          reviewName: sql`excluded.review_name`,
          authorName: sql`excluded.author_name`,
          authorPhotoUrl: sql`excluded.author_photo_url`,
          rating: sql`excluded.rating`,
          text: sql`excluded.text`,
          updatedOnGoogle: sql`excluded.updated_on_google`,
          ownerReply: sql`excluded.owner_reply`,
          ownerReplyAt: sql`excluded.owner_reply_at`,
          deletedOnGoogle: false,
        },
      })
      .returning({
        id: hubReview.id,
        authorName: hubReview.authorName,
        rating: hubReview.rating,
        publishedAt: hubReview.publishedAt,
        // xmax = 0 only on a fresh insert, not on the conflict update.
        isNew: sql<boolean>`(xmax = 0)`,
      });
    inserted.push(...out.filter((r) => r.isNew));
  }
  return inserted;
}

/**
 * First import for a project that used the Apify scraper: keep the owner's
 * website choices (matched by reviewer name + day), then drop the scraped
 * rows and the scraper source. Google's own ids replace them.
 */
async function replaceApifyRows(projectId: string) {
  const old = await db
    .select({ authorName: hubReview.authorName, publishedAt: hubReview.publishedAt, showOnSite: hubReview.showOnSite })
    .from(hubReview)
    .where(and(eq(hubReview.projectId, projectId), eq(hubReview.source, "apify")));
  const day = (d: Date) => d.toISOString().slice(0, 10);
  for (const r of old.filter((o) => o.showOnSite !== null)) {
    await db
      .update(hubReview)
      .set({ showOnSite: r.showOnSite })
      .where(
        and(
          eq(hubReview.projectId, projectId),
          eq(hubReview.source, "gbp"),
          sql`lower(${hubReview.authorName}) = ${r.authorName.toLowerCase()}`,
          sql`to_char(${hubReview.publishedAt}, 'YYYY-MM-DD') = ${day(r.publishedAt)}`
        )
      );
  }
  await db.delete(hubReview).where(and(eq(hubReview.projectId, projectId), eq(hubReview.source, "apify")));
  await db.delete(hubReviewsSource).where(eq(hubReviewsSource.projectId, projectId));
}

/** Saved reviews from the Business Profile API (what Google's total is compared with). */
async function savedGbpCount(projectId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hubReview)
    .where(and(eq(hubReview.projectId, projectId), eq(hubReview.source, "gbp")));
  return row?.n ?? 0;
}

/**
 * After a complete read: reviews Google no longer returns were deleted there.
 * Remove them (and their reply queue rows) so they leave the page, the stats
 * and the website. Only called with a non-empty, complete list, so an empty or
 * failed API answer can never wipe a project.
 */
async function removeDeleted(projectId: string, reviews: GbpReview[]) {
  const gone = await db
    .delete(hubReview)
    .where(
      and(
        eq(hubReview.projectId, projectId),
        eq(hubReview.source, "gbp"),
        notInArray(hubReview.reviewId, reviews.map((r) => gbpReviewId(r.name)))
      )
    )
    .returning({ reviewName: hubReview.reviewName });
  const names = gone.map((g) => g.reviewName).filter((n): n is string => !!n);
  if (names.length) {
    await db
      .delete(hubReviewAiReply)
      .where(and(eq(hubReviewAiReply.projectId, projectId), inArray(hubReviewAiReply.reviewName, names)));
  }
}

export type GbpSyncResult = { ok: true; added: number } | { ok: false; error: string };

/** Sync one connected project. Never throws; errors land on last_error. */
export async function syncGbpProject(projectId: string, opts: { full?: boolean } = {}): Promise<GbpSyncResult> {
  const settings = await reviewsAiSettings(projectId);
  if (!isGbpConnected(settings)) return { ok: false, error: "Google isn't connected." };
  const firstRun = !settings.lastSyncedAt;
  let full = opts.full || firstRun;
  const startedAt = new Date();
  const stopBefore = settings.lastSyncedAt ? settings.lastSyncedAt.getTime() - OVERLAP_MS : 0;

  try {
    const token = await gbpToken(settings.connectedUserId);
    const reviews: GbpReview[] = [];
    let summary = { averageRating: null as number | null, totalReviewCount: null as number | null };
    let pageToken: string | null = null;
    // True once the last page came back (no early stop, no page cap): only then can deletions be trusted.
    let readAll = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await listGbpReviews(token, settings.gbpAccount, settings.gbpLocation, { pageToken });
      if (page === 0) {
        summary = { averageRating: data.averageRating, totalReviewCount: data.totalReviewCount };
        // Google counts fewer reviews than we saved: one was deleted there, so read them all.
        if (!full && needsFullSync(data.totalReviewCount, await savedGbpCount(projectId))) full = true;
      }
      reviews.push(...data.reviews);
      pageToken = data.nextPageToken;
      if (!pageToken) {
        readAll = true;
        break;
      }
      // Newest updates come first: once a whole page is older than the last sync, the rest is too.
      const oldest = data.reviews.at(-1);
      if (!full && oldest && new Date(oldest.updateTime ?? oldest.createTime).getTime() < stopBefore) break;
    }

    const inserted = await saveGbpReviews(projectId, reviews);
    if (full && readAll && reviews.length) await removeDeleted(projectId, reviews);
    if (firstRun) await replaceApifyRows(projectId);

    const toneExamples = toneExamplesFrom(reviews);
    const fresh = {
      ...settings,
      ...(toneExamples.length ? { toneExamples } : {}),
    };
    await db
      .update(hubReviewAi)
      .set({
        ...(toneExamples.length ? { toneExamples } : {}),
        averageRating: summary.averageRating ?? settings.averageRating,
        totalReviewCount: summary.totalReviewCount ?? settings.totalReviewCount,
        lastSyncedAt: startedAt,
        lastPolledAt: startedAt,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(hubReviewAi.id, settings.id));

    // The hub bell: one summary per sync, never for the first import.
    if (!firstRun && inserted.length > 0) {
      const latest = inserted.reduce((a, b) => (b.publishedAt > a.publishedAt ? b : a));
      void notify(
        { projectId },
        notificationTemplates["review.new"].build({
          count: inserted.length,
          latestAuthor: latest.authorName,
          latestRating: latest.rating,
          firstId: inserted[0]!.id,
        })
      );
    }

    await queueReplies(fresh, reviews);
    return { ok: true, added: inserted.length };
  } catch (err) {
    const error = errorText(err);
    console.error(`[google-sync] ${projectId}: ${error}`);
    await db
      .update(hubReviewAi)
      .set({ lastError: error, lastPolledAt: startedAt, updatedAt: new Date() })
      .where(eq(hubReviewAi.id, settings.id));
    // Runs every 10 min: only the first failure (lastError was clear) notifies.
    if (!settings.lastError) {
      void notify(
        { projectId },
        notificationTemplates["review.error"].build({ projectId, day: startedAt.toISOString().slice(0, 10) })
      );
    }
    return { ok: false, error };
  }
}

/**
 * Point the project's Google account at our Pub/Sub topic again (idempotent).
 * Run daily so accounts connected before the webhook existed, or whose setting
 * another tool overwrote, get notifications too. Never throws.
 */
export async function ensureGbpNotifications(projectId: string) {
  const settings = await reviewsAiSettings(projectId);
  if (!isGbpConnected(settings)) return;
  try {
    await setGbpNotifications(await gbpToken(settings.connectedUserId), settings.gbpAccount);
  } catch (err) {
    console.error(`[google-sync] notifications for ${projectId}: ${errorText(err)}`);
  }
}

export type ReviewsAiRunResult =
  | { ok: true; added: number; posted: number; awaiting: number }
  | { ok: false; error: string };

/** One cron tick for one project: sync, then post whatever is due. Never throws. */
export async function runReviewsAi(projectId: string, opts: { full?: boolean } = {}): Promise<ReviewsAiRunResult> {
  const sync = await syncGbpProject(projectId, opts);
  if (!sync.ok) return sync;
  const settings = await reviewsAiSettings(projectId);
  if (!isGbpConnected(settings) || settings.mode === "off") return { ok: true, added: sync.added, posted: 0, awaiting: 0 };
  try {
    const token = await gbpToken(settings.connectedUserId);
    return { ok: true, added: sync.added, ...(await processDue(settings, token)) };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

/** Projects connected to Google through the API (Apify skips them). */
export async function gbpConnectedProjectIds(projectIds?: string[]) {
  const rows = await db
    .select({ projectId: hubReviewAi.projectId })
    .from(hubReviewAi)
    .where(
      and(
        sql`${hubReviewAi.connectedUserId} is not null and ${hubReviewAi.gbpLocation} is not null`,
        projectIds ? inArray(hubReviewAi.projectId, projectIds.length ? projectIds : ["00000000-0000-0000-0000-000000000000"]) : undefined
      )
    );
  return new Set(rows.map((r) => r.projectId));
}
