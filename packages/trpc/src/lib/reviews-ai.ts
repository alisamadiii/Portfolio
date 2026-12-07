// Reviews AI: AI-written owner replies to Google reviews.
// apps/api /api/cron/reviews-ai runs runReviewsAi() for each connected project
// every 10 minutes: poll the newest reviews, queue the new unanswered ones, and
// once a review's wait is over, draft a reply. Auto mode posts it for ratings
// >= autoMinRating; everything else waits for the owner (emailed once).

import { and, eq, inArray, lte } from "drizzle-orm";

import { email } from "@workspace/email";
import ReviewReplyApprovalEmail from "@workspace/email/emails/review-reply-approval";
import { db } from "@workspace/drizzle/pool";
import { hubProject, hubReviewAi, hubReviewAiReply } from "@workspace/drizzle/schema";
import { urls } from "@workspace/ui/lib/company";

import { gbpToken, listGbpReviews, putGbpReply } from "./gbp";
import { generateReviewReply } from "./llm";
import { notify } from "./notifications/notify";
import { notificationTemplates } from "./notifications/templates";
import { projectNotifyEmail } from "./project-owner";
import {
  cleanComment,
  decideAction,
  dueAt,
  isAnswerable,
  reviewerName,
  starRating,
  toneExamplesFrom,
  withFooter,
} from "./reviews-ai-shared";

type Settings = typeof hubReviewAi.$inferSelect;
type ReplyRow = typeof hubReviewAiReply.$inferSelect;

export const reviewsAiSettings = (projectId: string) =>
  db.query.hubReviewAi.findFirst({ where: eq(hubReviewAi.projectId, projectId) });

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500);

/** Draft a reply for one queued review with the project's tone. */
export async function draftReply(settings: Settings, row: Pick<ReplyRow, "rating" | "reviewerName" | "comment">) {
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { name: true, phone: true },
  });
  return generateReviewReply({
    businessName: project?.name || settings.locationTitle || "the business",
    businessPhone: project?.phone,
    rating: row.rating,
    reviewer: row.reviewerName,
    comment: row.comment,
    toneExamples: settings.toneExamples,
    styleNote: settings.styleNote,
  });
}

/** Read the newest reviews, refresh tone examples, queue new unanswered reviews. */
async function pollProject(settings: Settings, token: string) {
  const { reviews } = await listGbpReviews(token, settings.gbpAccount!, settings.gbpLocation!);

  const fresh = reviews.filter((r) => isAnswerable(r, settings.enabledAt) && starRating(r.starRating));
  if (fresh.length) {
    await db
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
            dueAt: dueAt(created, settings.waitMinutes),
          };
        })
      )
      .onConflictDoNothing();
  }

  // Answered on Google (or in the Google app) before we got to it.
  const answeredElsewhere = reviews.filter((r) => r.reviewReply?.comment).map((r) => r.name);
  if (answeredElsewhere.length) {
    await db
      .update(hubReviewAiReply)
      .set({ status: "posted", postedBy: "owner", postedAt: new Date() })
      .where(
        and(
          eq(hubReviewAiReply.projectId, settings.projectId),
          inArray(hubReviewAiReply.status, ["pending", "awaiting", "failed"]),
          inArray(hubReviewAiReply.reviewName, answeredElsewhere)
        )
      );
  }

  const toneExamples = toneExamplesFrom(reviews);
  await db
    .update(hubReviewAi)
    .set({
      ...(toneExamples.length ? { toneExamples } : {}),
      lastPolledAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(hubReviewAi.id, settings.id));
  return { ...settings, toneExamples: toneExamples.length ? toneExamples : settings.toneExamples };
}

async function notifyOwner(settings: Settings, row: ReplyRow, draft: string) {
  void notify(
    { projectId: settings.projectId },
    notificationTemplates["review.reply_pending"].build({ replyId: row.id, reviewer: row.reviewerName, rating: row.rating, draft })
  );
  const to = await projectNotifyEmail(settings.projectId);
  if (!to) return;
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { name: true },
  });
  const result = await email.send({
    to,
    subject: `New ${row.rating}-star review from ${row.reviewerName}: reply ready`,
    react: ReviewReplyApprovalEmail({
      businessName: project?.name || settings.locationTitle || "Your business",
      reviewerName: row.reviewerName,
      rating: row.rating,
      comment: row.comment,
      draft,
      reviewUrl: `${urls.cms.replace(/\/$/, "")}/p/${settings.projectId}/reviews-ai`,
    }),
  });
  if (!("error" in result)) {
    await db.update(hubReviewAiReply).set({ notifiedAt: new Date() }).where(eq(hubReviewAiReply.id, row.id));
  }
}

/** Draft (and in auto mode post) every queued review whose wait is over. */
async function processDue(settings: Settings, token: string) {
  const due = await db
    .select()
    .from(hubReviewAiReply)
    .where(
      and(
        eq(hubReviewAiReply.projectId, settings.projectId),
        eq(hubReviewAiReply.status, "pending"),
        lte(hubReviewAiReply.dueAt, new Date())
      )
    );

  let posted = 0;
  let awaiting = 0;
  for (const row of due) {
    const action = decideAction(settings.mode, settings.autoMinRating, row.rating);
    if (action === "none") continue;

    let draft: string;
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
      continue;
    }

    if (action === "post") {
      try {
        await putGbpReply(token, row.reviewName, draft);
        await db
          .update(hubReviewAiReply)
          .set({ status: "posted", draft, generations: row.generations + 1, postedAt: new Date(), postedBy: "ai", error: null })
          .where(eq(hubReviewAiReply.id, row.id));
        posted++;
        void notify(
          { projectId: settings.projectId },
          notificationTemplates["review.reply_posted"].build({ replyId: row.id, reviewer: row.reviewerName, rating: row.rating, reply: draft })
        );
        continue;
      } catch (err) {
        // Couldn't post: hand it to the owner instead of retrying forever.
        await db
          .update(hubReviewAiReply)
          .set({ status: "awaiting", draft, generations: row.generations + 1, error: errorText(err) })
          .where(eq(hubReviewAiReply.id, row.id));
        awaiting++;
        await notifyOwner(settings, row, draft);
        continue;
      }
    }

    await db
      .update(hubReviewAiReply)
      .set({ status: "awaiting", draft, generations: row.generations + 1, error: null })
      .where(eq(hubReviewAiReply.id, row.id));
    awaiting++;
    await notifyOwner(settings, row, draft);
  }
  return { posted, awaiting };
}

export type ReviewsAiRunResult = { ok: true; posted: number; awaiting: number } | { ok: false; error: string };

/** One cron tick for one project. Never throws; errors land on lastError. */
export async function runReviewsAi(projectId: string): Promise<ReviewsAiRunResult> {
  const settings = await reviewsAiSettings(projectId);
  if (!settings?.connectedUserId || !settings.gbpAccount || !settings.gbpLocation || settings.mode === "off") {
    return { ok: true, posted: 0, awaiting: 0 };
  }
  try {
    const token = await gbpToken(settings.connectedUserId);
    const polled = await pollProject(settings, token);
    return { ok: true, ...(await processDue(polled, token)) };
  } catch (err) {
    const error = errorText(err);
    await db
      .update(hubReviewAi)
      .set({ lastError: error, lastPolledAt: new Date(), updatedAt: new Date() })
      .where(eq(hubReviewAi.id, settings.id));
    // Runs every 10 min: only the first failure (lastError was clear) notifies.
    if (!settings.lastError) {
      void notify(
        { projectId },
        notificationTemplates["review.error"].build({ projectId, day: new Date().toISOString().slice(0, 10) })
      );
    }
    return { ok: false, error };
  }
}
