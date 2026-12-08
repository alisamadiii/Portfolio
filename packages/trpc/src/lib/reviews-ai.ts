// AI replies to Google reviews (the Google page).
// syncGbpProject (./google-sync) saves every review and hands the new
// unanswered ones to queueReplies: each gets an AI draft right away. Auto mode
// + a qualifying rating = "pending", posted by processDue once the wait is
// over (unless the owner edited it). Everything else = "awaiting" the owner's
// OK (bell + an email when email_on_needs_ok). 1 to 3 stars never auto-post.

import { and, eq, inArray, lte, sql } from "drizzle-orm";

import { email } from "@workspace/email";
import ReviewReplyApprovalEmail from "@workspace/email/emails/review-reply-approval";
import ReviewReplyPostedEmail from "@workspace/email/emails/review-reply-posted";
import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReview, hubReviewAi, hubReviewAiReply } from "@workspace/drizzle/schema";
import { capture } from "@workspace/posthog/server";
import { urls } from "@workspace/ui/lib/company";

import { putGbpReply } from "./gbp";
import { generateReviewReply, isLlmConfigured } from "./llm";
import { notify } from "./notifications/notify";
import { notificationTemplates } from "./notifications/templates";
import { projectNotifyEmail } from "./project-owner";
import { replyLinkUrl } from "./reply-link";
import {
  cleanComment,
  decideAction,
  dueAt,
  isAnswerable,
  replyVia,
  reviewerName,
  starRating,
  withFooter,
  type GbpReview,
} from "./reviews-ai-shared";

export type ReviewAiSettings = typeof hubReviewAi.$inferSelect;
type ReplyRow = typeof hubReviewAiReply.$inferSelect;

export const reviewsAiSettings = (projectId: string) =>
  db.query.hubReviewAi.findFirst({ where: eq(hubReviewAi.projectId, projectId) });

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500);

/** Draft a reply for one review with the project's tone. */
export async function draftReply(
  settings: ReviewAiSettings,
  row: Pick<ReplyRow, "rating" | "reviewerName" | "comment">
) {
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { name: true, phone: true },
  });
  return generateReviewReply({
    // The Google profile name is what the reviewer saw; the hub project name can differ.
    businessName: settings.locationTitle || project?.name || "the business",
    businessPhone: project?.phone,
    rating: row.rating,
    reviewer: row.reviewerName,
    comment: row.comment,
    toneExamples: settings.toneExamples,
    styleNote: settings.styleNote,
  });
}

/** Reviews answered on Google (or another app) before the hub did. */
export async function markAnsweredElsewhere(projectId: string, reviews: GbpReview[]) {
  const names = reviews.filter((r) => r.reviewReply?.comment).map((r) => r.name);
  if (!names.length) return;
  await db
    .update(hubReviewAiReply)
    .set({ status: "posted", postedBy: "owner", postedAt: new Date() })
    .where(
      and(
        eq(hubReviewAiReply.projectId, projectId),
        inArray(hubReviewAiReply.status, ["pending", "awaiting", "failed"]),
        inArray(hubReviewAiReply.reviewName, names)
      )
    );
}

/**
 * Queue the new unanswered reviews and draft each one now. Takes any batch of
 * GBP reviews (a sync page today, a Pub/Sub notification later).
 */
export async function queueReplies(settings: ReviewAiSettings, reviews: GbpReview[]) {
  await markAnsweredElsewhere(settings.projectId, reviews);
  if (settings.mode === "off") return;
  const fresh = reviews.filter((r) => isAnswerable(r, settings.enabledAt) && starRating(r.starRating));
  if (!fresh.length) return;
  const inserted = await db
    .insert(hubReviewAiReply)
    .values(
      fresh.map((r) => {
        const created = new Date(r.createTime);
        return {
          projectId: settings.projectId,
          reviewName: r.name,
          reviewerName: reviewerName(r),
          rating: starRating(r.starRating)!,
          comment: cleanComment(r.comment),
          reviewCreatedAt: created,
          // The wait counts from when we see it, so a review synced late still waits the full time.
          dueAt: dueAt(new Date(), settings.waitMinutes),
        };
      })
    )
    .onConflictDoNothing()
    .returning();
  for (const row of inserted) await prepare(settings, row);
}

/**
 * Write the draft for a queued review. Auto + qualifying rating stays
 * "pending" until processDue posts it; the rest waits for the owner.
 */
async function prepare(settings: ReviewAiSettings, row: ReplyRow) {
  let draft = row.draft;
  if (!draft && isLlmConfigured()) {
    try {
      draft = withFooter(await draftReply(settings, row), settings.footer);
    } catch (err) {
      await db
        .update(hubReviewAiReply)
        .set({ status: "failed", error: errorText(err) })
        .where(eq(hubReviewAiReply.id, row.id));
      void notify(
        { projectId: settings.projectId },
        notificationTemplates["review.reply_failed"].build({ replyId: row.id, reviewer: row.reviewerName })
      );
      return;
    }
  }
  if (decideAction(settings.mode, settings.autoMinRating, row.rating) === "post" && !row.edited) {
    await db
      .update(hubReviewAiReply)
      .set({ draft, generations: draft && !row.draft ? row.generations + 1 : row.generations })
      .where(eq(hubReviewAiReply.id, row.id));
    return;
  }
  await db
    .update(hubReviewAiReply)
    .set({
      status: "awaiting",
      draft,
      generations: draft && !row.draft ? row.generations + 1 : row.generations,
      error: null,
    })
    .where(eq(hubReviewAiReply.id, row.id));
  await notifyOwner(settings, row, draft);
}

async function notifyOwner(settings: ReviewAiSettings, row: ReplyRow, draft: string | null) {
  void notify(
    { projectId: settings.projectId },
    notificationTemplates["review.reply_pending"].build({ replyId: row.id, reviewer: row.reviewerName, rating: row.rating, draft })
  );
  if (!settings.emailOnNeedsOk || row.notifiedAt || !draft) return;
  const low = row.rating <= 3;
  await sendOnce(settings, row, {
    subject: low
      ? `${row.reviewerName} left a ${row.rating}-star review: please check the reply`
      : `New ${row.rating}-star review from ${row.reviewerName}: reply ready`,
    react: ReviewReplyApprovalEmail({
      businessName: await businessName(settings),
      reviewerName: row.reviewerName,
      rating: row.rating,
      comment: row.comment,
      draft,
      approveUrl: replyLinkUrl(row.id, settings.projectId),
      hubUrl: hubGoogleUrl(settings.projectId, "needs_ok"),
      tone: low ? "low" : "good",
    }),
  });
}

/** The AI answered on its own (Auto mode): tell the owner what went live. */
async function notifyPosted(settings: ReviewAiSettings, row: ReplyRow, reply: string) {
  void notify(
    { projectId: settings.projectId },
    notificationTemplates["review.reply_posted"].build({ replyId: row.id, reviewer: row.reviewerName, rating: row.rating, reply })
  );
  if (!settings.emailOnAutoReply || row.notifiedAt) return;
  await sendOnce(settings, row, {
    subject: `We replied to ${row.reviewerName}'s ${row.rating}-star review`,
    react: ReviewReplyPostedEmail({
      businessName: await businessName(settings),
      reviewerName: row.reviewerName,
      rating: row.rating,
      comment: row.comment,
      reply,
      mapsUrl: settings.mapsUri,
      hubUrl: hubGoogleUrl(settings.projectId, "replied"),
    }),
  });
}

const hubGoogleUrl = (projectId: string, filter: "needs_ok" | "replied") =>
  `${urls.cms.replace(/\/$/, "")}/p/${projectId}/google?f=${filter}`;

async function businessName(settings: ReviewAiSettings) {
  if (settings.locationTitle) return settings.locationTitle;
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { name: true },
  });
  return project?.name || "Your business";
}

/** One email per review: sent to the project's notify address, then marked on the reply row. */
async function sendOnce(settings: ReviewAiSettings, row: ReplyRow, message: { subject: string; react: React.ReactElement }) {
  const to = await projectNotifyEmail(settings.projectId);
  if (!to) return;
  const result = await email.send({ to, ...message });
  if (!("error" in result)) {
    await db.update(hubReviewAiReply).set({ notifiedAt: new Date() }).where(eq(hubReviewAiReply.id, row.id));
  }
}

/**
 * Post (or replace) the public reply on Google and record it everywhere: the
 * queue row (posted, by whom) and the saved review (owner reply). Used by the
 * auto post, the hub's Post button and the email's approve page.
 */
export async function postReply(
  token: string,
  row: Pick<ReplyRow, "id" | "projectId" | "reviewName" | "rating" | "draft" | "edited">,
  text: string,
  postedBy: string,
  /** PostHog person: the user who pressed Post, or the connected owner (email / Auto). */
  distinctId: string
) {
  await putGbpReply(token, row.reviewName, text);
  const now = new Date();
  await db
    .update(hubReviewAiReply)
    .set({ status: "posted", draft: text, postedAt: now, postedBy, error: null })
    .where(eq(hubReviewAiReply.id, row.id));
  await db
    .update(hubReview)
    .set({ ownerReply: text, ownerReplyAt: now })
    .where(and(eq(hubReview.projectId, row.projectId), eq(hubReview.reviewName, row.reviewName)));
  capture({
    distinctId,
    event: "review_reply_posted",
    properties: {
      project_id: row.projectId,
      via: replyVia(postedBy),
      rating: row.rating,
      edited: row.edited || text.trim() !== (row.draft ?? "").trim(),
    },
  });
}

/** Post every scheduled reply whose wait is over (auto mode, not edited by the owner). */
export async function processDue(settings: ReviewAiSettings, token: string) {
  const due = await db
    .select()
    .from(hubReviewAiReply)
    .where(
      and(
        eq(hubReviewAiReply.projectId, settings.projectId),
        eq(hubReviewAiReply.status, "pending"),
        lte(hubReviewAiReply.dueAt, new Date()),
        // Hidden because Google's list left it out: never post to it.
        sql`not exists (select 1 from hub_review h where h.project_id = ${hubReviewAiReply.projectId} and h.review_name = ${hubReviewAiReply.reviewName} and h.deleted_on_google)`
      )
    );

  let posted = 0;
  let awaiting = 0;
  for (const row of due) {
    if (settings.mode === "off") continue;
    // Drafting failed or AI wasn't set up when it was queued: try again now.
    if (!row.draft) {
      await prepare(settings, row);
      const fresh = await db.query.hubReviewAiReply.findFirst({ where: eq(hubReviewAiReply.id, row.id) });
      if (!fresh || fresh.status !== "pending" || !fresh.draft) {
        if (fresh?.status === "awaiting") awaiting++;
        continue;
      }
      row.draft = fresh.draft;
    }
    // Settings changed since it was queued (e.g. Auto → Suggest): hand it to the owner.
    if (decideAction(settings.mode, settings.autoMinRating, row.rating) !== "post" || row.edited) {
      await db.update(hubReviewAiReply).set({ status: "awaiting" }).where(eq(hubReviewAiReply.id, row.id));
      await notifyOwner(settings, row, row.draft);
      awaiting++;
      continue;
    }
    try {
      // Re-read: the owner may have edited, skipped or posted it a moment ago.
      const still = await db.query.hubReviewAiReply.findFirst({ where: eq(hubReviewAiReply.id, row.id) });
      if (!still || still.status !== "pending" || still.edited) continue;
      await postReply(token, row, row.draft!, "ai", settings.connectedUserId!);
      posted++;
      await notifyPosted(settings, row, row.draft!);
    } catch (err) {
      // Couldn't post: hand it to the owner instead of retrying forever.
      await db
        .update(hubReviewAiReply)
        .set({ status: "awaiting", error: errorText(err) })
        .where(eq(hubReviewAiReply.id, row.id));
      awaiting++;
      await notifyOwner(settings, row, row.draft);
    }
  }
  return { posted, awaiting };
}
