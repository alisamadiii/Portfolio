import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import {
  REVIEW_AI_MODES,
  REVIEW_WIDGET_LAYOUTS,
  REVIEW_WIDGET_THEMES,
  hubProject,
  hubReview,
  hubReviewAi,
  hubReviewAiReply,
  hubReviewWidget,
  hubReviewsSource,
} from "@workspace/drizzle/schema";
import { capture } from "@workspace/posthog/server";

import { baseProcedure, cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../init";
import { deleteGbpReply, gbpEmail, gbpToken, listGbpLocations, listGbpReviews, setGbpNotifications } from "../lib/gbp";
import { isApifyConfigured, syncGoogleReviews } from "../lib/google-reviews";
import { cleanReviewText, isFeedReview } from "../lib/google-reviews-shared";
import { isGbpConnected, runReviewsAi } from "../lib/google-sync";
import { generateReviewReply, isLlmConfigured } from "../lib/llm";
import { notify } from "../lib/notifications/notify";
import { notificationTemplates } from "../lib/notifications/templates";
import { requireApp } from "../lib/payment/entitlements";
import { reviewTargetUrl } from "../lib/project-business-shared";
import { draftReply, postReply, reviewsAiSettings } from "../lib/reviews-ai";
import { readReplyLink } from "../lib/reply-link";
import { loadWidgetPayload, reviewsListing, widgetSettings } from "../lib/review-widget";
import { HEX_RE } from "../lib/review-widget-shared";
import { MAX_GENERATIONS, MAX_WAIT_MINUTES, canRegenerate, withFooter } from "../lib/reviews-ai-shared";
import { rateLimit } from "../middleware/rate-limit";

// The Google page (Grow → Google): the project's Google reviews, AI replies
// and settings in one place. Connected projects read the Google Business
// Profile API (business.manage, the connecting user's token; one project per
// location) and every review is saved in hub_review by ../lib/google-sync.
// Projects that aren't connected keep the Apify scraper (no replies). The
// website reads the same rows through apps/api /api/agency/reviews/[projectId].
const appGate = <T extends { user: { email: string; role?: string | null }; projectId: string }>(ctx: T) =>
  requireApp(ctx.user, ctx.projectId, "google-reviews");
const appCmsProcedure = cmsProcedure.use(async ({ ctx, next }) => {
  await appGate(ctx);
  return next();
});
const appCmsFullAccessProcedure = cmsFullAccessProcedure.use(async ({ ctx, next }) => {
  await appGate(ctx);
  return next();
});

const PAGE_SIZE = 40;
// Each AI draft is a paid call.
const AI_LIMIT = { max: 10, windowMs: 10 * 60 * 1000, scope: "google-ai" };
const TEST_LIMIT = { ...AI_LIMIT, scope: "google-ai-test" };
// Sync now: once a minute (Google); every Apify run is paid, 3 per 10 minutes.
const SYNC_LIMIT = { max: 1, windowMs: 60 * 1000, scope: "google-sync" };
const SCRAPE_LIMIT = { max: 3, windowMs: 10 * 60 * 1000, scope: "google-reviews" };

const OPEN_STATUSES = ["pending", "awaiting", "failed"] as const;
// Posting from the email link: no login, so a tight per-IP limit.
const REPLY_LINK_LIMIT = { max: 5, windowMs: 10 * 60 * 1000, scope: "reply-link" };

/** Verify a reply link and read what it points at, with its state. */
async function loadReplyLink(token: string) {
  const payload = readReplyLink(token);
  if (payload === null) return { state: "invalid" as const };
  if (payload === "expired") return { state: "expired" as const };
  const row = await db.query.hubReviewAiReply.findFirst({
    where: and(eq(hubReviewAiReply.id, payload.replyId), eq(hubReviewAiReply.projectId, payload.projectId)),
  });
  if (!row) return { state: "invalid" as const };
  const [review, settings] = await Promise.all([
    db.query.hubReview.findFirst({
      where: and(eq(hubReview.projectId, row.projectId), eq(hubReview.reviewName, row.reviewName)),
    }),
    reviewsAiSettings(row.projectId),
  ]);
  const state = review?.ownerReply || row.status === "posted"
    ? ("posted" as const)
    : row.status === "skipped"
      ? ("skipped" as const)
      : !isGbpConnected(settings)
        ? ("disconnected" as const)
        : ("open" as const);
  return { state, row, review, settings, projectId: row.projectId };
}

const requireConnection = async (projectId: string) => {
  const settings = await reviewsAiSettings(projectId);
  if (!isGbpConnected(settings)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect your Google Business Profile first." });
  }
  return settings;
};

/** A saved review of this project, connected through Google (replies need the GBP resource name). */
const requireGbpReview = async (projectId: string, id: string) => {
  const review = await db.query.hubReview.findFirst({
    where: and(eq(hubReview.id, id), eq(hubReview.projectId, projectId)),
  });
  if (!review) throw new TRPCError({ code: "NOT_FOUND", message: "Review not found." });
  if (!review.reviewName) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Connect your Google Business Profile to reply." });
  }
  return review as typeof review & { reviewName: string };
};

/** The queue row of a review, created on demand (older reviews, written by hand). */
const replyRowFor = async (review: typeof hubReview.$inferSelect & { reviewName: string }) => {
  const existing = await db.query.hubReviewAiReply.findFirst({
    where: and(eq(hubReviewAiReply.projectId, review.projectId), eq(hubReviewAiReply.reviewName, review.reviewName)),
  });
  if (existing) return existing;
  const [row] = await db
    .insert(hubReviewAiReply)
    .values({
      projectId: review.projectId,
      reviewName: review.reviewName,
      reviewerName: review.authorName,
      rating: review.rating,
      comment: review.text,
      reviewCreatedAt: review.publishedAt,
      status: "awaiting",
      dueAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  return (
    row ??
    (await db.query.hubReviewAiReply.findFirst({
      where: and(eq(hubReviewAiReply.projectId, review.projectId), eq(hubReviewAiReply.reviewName, review.reviewName)),
    }))!
  );
};

const hostOf = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

// "Needs your OK" = a queued draft (scheduled or waiting) on a review that has no reply on Google.
const needsOk = and(
  isNull(hubReview.ownerReply),
  inArray(hubReviewAiReply.status, [...OPEN_STATUSES])
);

export const googleRouter = createTRPCRouter({
  /** The business bar, the stats strip and the settings. connection null = not connected. */
  get: appCmsProcedure.query(async ({ ctx }) => {
    const [settings, project, source, stats] = await Promise.all([
      reviewsAiSettings(ctx.projectId),
      db.query.hubProject.findFirst({
        where: eq(hubProject.id, ctx.projectId),
        columns: { name: true, address: true, websiteUrl: true, googlePlaceId: true, googleReviewUrl: true },
      }),
      db.query.hubReviewsSource.findFirst({
        where: and(eq(hubReviewsSource.projectId, ctx.projectId), eq(hubReviewsSource.provider, "google")),
      }),
      db
        .select({
          saved: count(),
          withText: sql<number>`count(*) filter (where coalesce(trim(${hubReview.text}), '') <> '')::int`,
          replied: sql<number>`count(*) filter (where ${hubReview.ownerReply} is not null)::int`,
          waiting: sql<number>`count(*) filter (where ${hubReview.ownerReply} is null and ${hubReviewAiReply.status} in ('pending', 'awaiting', 'failed'))::int`,
        })
        .from(hubReview)
        .leftJoin(
          hubReviewAiReply,
          and(eq(hubReviewAiReply.projectId, hubReview.projectId), eq(hubReviewAiReply.reviewName, hubReview.reviewName))
        )
        .where(and(eq(hubReview.projectId, ctx.projectId), eq(hubReview.deletedOnGoogle, false))),
    ]);
    const connected = isGbpConnected(settings);
    const autoShow = settings?.autoShowOnSite ?? true;
    const onWebsite = (
      await db
        .select({ rating: hubReview.rating, text: hubReview.text, showOnSite: hubReview.showOnSite })
        .from(hubReview)
        .where(and(eq(hubReview.projectId, ctx.projectId), eq(hubReview.deletedOnGoogle, false)))
    ).filter((r) => isFeedReview(r, autoShow)).length;

    return {
      domain: hostOf(project?.websiteUrl ?? null),
      projectName: project?.name ?? null,
      connection: connected
        ? {
            name: settings.locationTitle ?? project?.name ?? "Google Business Profile",
            address: settings.address,
            googleEmail: settings.googleEmail,
            mapsUri: settings.mapsUri,
            reviewLink: project?.googleReviewUrl ?? settings.newReviewUri,
            rating: settings.averageRating,
            total: settings.totalReviewCount,
            lastSyncedAt: settings.lastSyncedAt?.toISOString() ?? null,
            lastError: settings.lastError,
          }
        : null,
      // Not connected, but the scraper keeps the website's reviews coming.
      apify: !connected && source
        ? {
            mapsUri: source.url,
            reviewLink: reviewTargetUrl({
              googlePlaceId: project?.googlePlaceId ?? source.externalId,
              googleReviewUrl: project?.googleReviewUrl ?? null,
            }),
            rating: source.rating,
            total: source.totalReviews,
            lastSyncedAt: source.lastSyncedAt?.toISOString() ?? null,
            lastError: source.lastError,
          }
        : null,
      aiReady: isLlmConfigured(),
      stats: {
        waiting: connected ? (stats[0]?.waiting ?? 0) : 0,
        replied: stats[0]?.replied ?? 0,
        saved: stats[0]?.saved ?? 0,
        savedWithText: stats[0]?.withText ?? 0,
        onWebsite,
      },
      settings: {
        mode: settings?.mode ?? "suggest",
        autoMinRating: (settings?.autoMinRating === 5 ? 5 : 4) as 4 | 5,
        waitMinutes: settings?.waitMinutes ?? 30,
        footer: settings?.footer ?? "",
        styleNote: settings?.styleNote ?? "",
        toneExamples: settings?.toneExamples.length ?? 0,
        autoShowOnSite: autoShow,
        showReplyOnSite: settings?.showReplyOnSite ?? true,
        emailOnNeedsOk: settings?.emailOnNeedsOk ?? true,
        emailOnAutoReply: settings?.emailOnAutoReply ?? true,
      },
    };
  }),

  /** Saved reviews, newest first, with their reply state. */
  list: appCmsProcedure
    .input(
      z.object({
        filter: z.enum(["needs_ok", "not_replied", "replied", "all"]).default("all"),
        stars: z.enum(["all", "5", "low"]).default("all"),
        q: z.string().trim().max(200).default(""),
        cursor: z.string().datetime().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const settings = await reviewsAiSettings(ctx.projectId);
      const autoShow = settings?.autoShowOnSite ?? true;
      const filter =
        input.filter === "needs_ok"
          ? needsOk
          : input.filter === "not_replied"
            ? and(
                isNull(hubReview.ownerReply),
                or(isNull(hubReviewAiReply.status), notInArray(hubReviewAiReply.status, [...OPEN_STATUSES, "posted"]))
              )
            : input.filter === "replied"
              ? isNotNull(hubReview.ownerReply)
              : undefined;
      const stars =
        input.stars === "5" ? eq(hubReview.rating, 5) : input.stars === "low" ? lt(hubReview.rating, 5) : undefined;
      const rows = await db
        .select({ review: hubReview, reply: hubReviewAiReply })
        .from(hubReview)
        .leftJoin(
          hubReviewAiReply,
          and(eq(hubReviewAiReply.projectId, hubReview.projectId), eq(hubReviewAiReply.reviewName, hubReview.reviewName))
        )
        .where(
          and(
            eq(hubReview.projectId, ctx.projectId),
            eq(hubReview.deletedOnGoogle, false),
            filter,
            stars,
            input.q
              ? or(ilike(hubReview.authorName, `%${input.q}%`), ilike(hubReview.text, `%${input.q}%`))
              : undefined,
            input.cursor ? lt(hubReview.publishedAt, new Date(input.cursor)) : undefined
          )
        )
        .orderBy(desc(hubReview.publishedAt))
        .limit(PAGE_SIZE + 1);
      const page = rows.slice(0, PAGE_SIZE);
      return {
        items: page.map(({ review: r, reply: q }) => {
          const open = !r.ownerReply && q && (OPEN_STATUSES as readonly string[]).includes(q.status);
          return {
            id: r.id,
            canReply: !!r.reviewName,
            author: r.authorName,
            photo: r.authorPhotoUrl,
            rating: r.rating,
            text: cleanReviewText(r.text),
            publishedAt: r.publishedAt.toISOString(),
            reply: cleanReviewText(r.ownerReply),
            replyAt: r.ownerReplyAt?.toISOString() ?? null,
            // replied | draft (needs your OK) | scheduled (auto-posts at dueAt) | skipped | none
            status: r.ownerReply
              ? ("replied" as const)
              : open
                ? q.status === "pending" && settings?.mode === "auto" && !q.edited
                  ? ("scheduled" as const)
                  : ("draft" as const)
                : q?.status === "skipped"
                  ? ("skipped" as const)
                  : ("none" as const),
            draft: open ? q.draft : null,
            dueAt: open && q.status === "pending" ? q.dueAt.toISOString() : null,
            draftError: open ? q.error : null,
            canRegenerate: canRegenerate(q?.generations ?? 0),
            generations: q?.generations ?? 0,
            showOnSite: r.showOnSite,
            onWebsite: isFeedReview(r, autoShow),
            hasText: !!r.text?.trim(),
          };
        }),
        nextCursor: rows.length > PAGE_SIZE ? page[page.length - 1]!.review.publishedAt.toISOString() : null,
        maxGenerations: MAX_GENERATIONS,
      };
    }),

  /** Connect step 2: every listing the caller's Google account manages. */
  locations: appCmsFullAccessProcedure.query(async ({ ctx }) => {
    const token = await gbpToken(ctx.user.id);
    const [locations, email] = await Promise.all([listGbpLocations(token), gbpEmail(token)]);
    const taken = locations.length
      ? await db
          .select({ location: hubReviewAi.gbpLocation, projectId: hubReviewAi.projectId, name: hubProject.name, repo: hubProject.repo })
          .from(hubReviewAi)
          .innerJoin(hubProject, eq(hubProject.id, hubReviewAi.projectId))
          .where(
            and(
              inArray(hubReviewAi.gbpLocation, locations.map((l) => l.location)),
              ne(hubReviewAi.projectId, ctx.projectId)
            )
          )
      : [];
    // Rating + count per listing: one 1-review call each (first 20 listings).
    const summaries = await Promise.all(
      locations.slice(0, 20).map((l) =>
        listGbpReviews(token, l.account, l.location, { pageSize: 1 }).catch(() => null)
      )
    );
    return {
      email,
      locations: locations.map((l, i) => {
        const other = taken.find((t) => t.location === l.location);
        return {
          ...l,
          rating: summaries[i]?.averageRating ?? null,
          total: summaries[i]?.totalReviewCount ?? null,
          connectedTo: other ? (other.name ?? other.repo) : null,
        };
      }),
    };
  }),

  /** Bind a listing (Connect step 2 and Change business). The caller's Google token is the one syncs use. */
  connect: appCmsFullAccessProcedure
    .input(z.object({ account: z.string().regex(/^accounts\/[^/]+$/), location: z.string().regex(/^locations\/[^/]+$/) }))
    .mutation(async ({ ctx, input }) => {
      const token = await gbpToken(ctx.user.id);
      const match = (await listGbpLocations(token)).find(
        (l) => l.account === input.account && l.location === input.location
      );
      if (!match) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Your Google account doesn't manage that business." });
      }
      const other = await db
        .select({ name: hubProject.name, repo: hubProject.repo })
        .from(hubReviewAi)
        .innerJoin(hubProject, eq(hubProject.id, hubReviewAi.projectId))
        .where(and(eq(hubReviewAi.gbpLocation, match.location), ne(hubReviewAi.projectId, ctx.projectId)))
        .limit(1);
      if (other[0]) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `That business is already connected to ${other[0].name ?? other[0].repo}.`,
        });
      }

      const existing = await reviewsAiSettings(ctx.projectId);
      // A different listing: the old one's reviews and replies don't belong here.
      if (existing?.gbpLocation && existing.gbpLocation !== match.location) {
        await db.delete(hubReview).where(and(eq(hubReview.projectId, ctx.projectId), eq(hubReview.source, "gbp")));
        await db.delete(hubReviewAiReply).where(eq(hubReviewAiReply.projectId, ctx.projectId));
      }
      const sameListing = existing?.gbpLocation === match.location;
      const now = new Date();
      const connection = {
        connectedUserId: ctx.user.id,
        gbpAccount: match.account,
        gbpLocation: match.location,
        locationTitle: match.title,
        address: match.address,
        mapsUri: match.mapsUri,
        newReviewUri: match.newReviewUri,
        websiteUri: match.websiteUri,
        googleEmail: await gbpEmail(token),
        lastError: null,
        updatedAt: now,
        // Only reviews written from now on are answered. Same listing again
        // (a reconnect) keeps its history.
        // A new listing always starts in Suggest: nothing posts until the client says so.
        ...(sameListing
          ? {}
          : { mode: "suggest" as const, enabledAt: now, lastSyncedAt: null, averageRating: null, totalReviewCount: null, toneExamples: [] }),
      };
      try {
        await db
          .insert(hubReviewAi)
          .values({ projectId: ctx.projectId, mode: "suggest", ...connection })
          .onConflictDoUpdate({ target: hubReviewAi.projectId, set: connection });
      } catch (err) {
        // uq_hub_review_ai_location: another project connected it a moment ago.
        if ((err as { code?: string; cause?: { code?: string } }).code === "23505" || (err as { cause?: { code?: string } }).cause?.code === "23505") {
          throw new TRPCError({ code: "CONFLICT", message: "That business is already connected to another website." });
        }
        throw err;
      }
      // A new listing only: a reconnect of the same one isn't a new user.
      if (!sameListing) {
        capture({ distinctId: ctx.user.id, event: "google_connected", properties: { project_id: ctx.projectId } });
      }
      // The first import runs in the background; the page shows it as it lands.
      void runReviewsAi(ctx.projectId, { full: true });
      // New reviews arrive by Pub/Sub from now on (the cron still polls as a fallback).
      void setGbpNotifications(token, match.account).catch((err) =>
        console.error(`[gbp] notifications for ${match.account}: ${err instanceof Error ? err.message : err}`)
      );
      return { ok: true, name: match.title };
    }),

  /** Stop syncing and replying, and take the saved reviews off the website. Settings stay. */
  disconnect: appCmsFullAccessProcedure.mutation(async ({ ctx }) => {
    await db
      .update(hubReviewAi)
      .set({
        connectedUserId: null,
        gbpAccount: null,
        gbpLocation: null,
        locationTitle: null,
        address: null,
        mapsUri: null,
        newReviewUri: null,
        websiteUri: null,
        googleEmail: null,
        averageRating: null,
        totalReviewCount: null,
        enabledAt: null,
        lastSyncedAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(hubReviewAi.projectId, ctx.projectId));
    await db.delete(hubReview).where(and(eq(hubReview.projectId, ctx.projectId), eq(hubReview.source, "gbp")));
    await db.delete(hubReviewAiReply).where(eq(hubReviewAiReply.projectId, ctx.projectId));
    return { ok: true };
  }),

  /** Read Google now instead of waiting for the next sync. */
  syncNow: appCmsFullAccessProcedure.mutation(async ({ ctx }) => {
    const settings = await reviewsAiSettings(ctx.projectId);
    if (isGbpConnected(settings)) {
      await rateLimit(SYNC_LIMIT.max, SYNC_LIMIT.windowMs, SYNC_LIMIT.scope);
      // Reads every review, so ones deleted on Google are removed too.
      const result = await runReviewsAi(ctx.projectId, { full: true });
      if (!result.ok) throw new TRPCError({ code: "BAD_GATEWAY", message: result.error });
      return { added: result.added };
    }
    if (!isApifyConfigured()) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect your Google Business Profile first." });
    }
    await rateLimit(SCRAPE_LIMIT.max, SCRAPE_LIMIT.windowMs, SCRAPE_LIMIT.scope);
    const result = await syncGoogleReviews(ctx.projectId);
    if (!result.ok) throw new TRPCError({ code: "BAD_GATEWAY", message: "Couldn't read your Google reviews. Try again later." });
    return { added: result.added };
  }),

  /** A new AI draft for a review (first one or "Try another"), capped per review. */
  draft: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      if (!isLlmConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI replies aren't set up yet." });
      const settings = await requireConnection(ctx.projectId);
      const review = await requireGbpReview(ctx.projectId, input.id);
      const row = await replyRowFor(review);
      if (!canRegenerate(row.generations)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That's the limit of ${MAX_GENERATIONS} AI replies for this review. Edit the last one instead.`,
        });
      }
      await rateLimit(AI_LIMIT.max, AI_LIMIT.windowMs, AI_LIMIT.scope);
      let draft: string;
      try {
        draft = withFooter(await draftReply(settings, row), settings.footer);
      } catch {
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Couldn't write a new reply. Try again in a minute." });
      }
      // Same rules as the first draft: a scheduled one stays scheduled.
      await db
        .update(hubReviewAiReply)
        .set({
          draft,
          generations: row.generations + 1,
          error: null,
          ...(row.status === "pending" ? {} : { status: "awaiting" as const }),
        })
        .where(eq(hubReviewAiReply.id, row.id));
      return { draft };
    }),

  /** The owner edited the draft: it waits for their Post click (cancels the auto-post). */
  saveDraft: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid(), text: z.string().max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const review = await requireGbpReview(ctx.projectId, input.id);
      const row = await replyRowFor(review);
      if (row.status === "posted") return { ok: true };
      await db
        .update(hubReviewAiReply)
        .set({ draft: input.text, edited: true, status: "awaiting" })
        .where(eq(hubReviewAiReply.id, row.id));
      return { ok: true };
    }),

  /** Post (or replace) the public reply on Google. */
  post: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const settings = await requireConnection(ctx.projectId);
      const review = await requireGbpReview(ctx.projectId, input.id);
      const row = await replyRowFor(review);
      await postReply(await gbpToken(settings.connectedUserId), row, input.text, ctx.user.id, ctx.user.id);
      return { ok: true };
    }),

  /** Remove the public reply from Google. */
  deleteReply: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const settings = await requireConnection(ctx.projectId);
      const review = await requireGbpReview(ctx.projectId, input.id);
      const token = await gbpToken(settings.connectedUserId);
      await deleteGbpReply(token, review.reviewName);
      await db.update(hubReview).set({ ownerReply: null, ownerReplyAt: null }).where(eq(hubReview.id, review.id));
      // Back to "not replied"; never re-queued for the AI on its own.
      await db
        .update(hubReviewAiReply)
        .set({ status: "skipped", postedAt: null, postedBy: null })
        .where(and(eq(hubReviewAiReply.projectId, ctx.projectId), eq(hubReviewAiReply.reviewName, review.reviewName)));
      return { ok: true };
    }),

  /** Leave this review unanswered (shows under Not replied). */
  skip: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const review = await requireGbpReview(ctx.projectId, input.id);
      const row = await replyRowFor(review);
      if (row.status === "posted") throw new TRPCError({ code: "BAD_REQUEST", message: "Already replied." });
      await db.update(hubReviewAiReply).set({ status: "skipped" }).where(eq(hubReviewAiReply.id, row.id));
      return { ok: true };
    }),

  /** Show on my website: true / false, or null to follow the automatic rule. */
  setShowOnSite: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid(), show: z.boolean().nullable() }))
    .mutation(async ({ ctx, input }) => {
      await db
        .update(hubReview)
        .set({ showOnSite: input.show })
        .where(and(eq(hubReview.id, input.id), eq(hubReview.projectId, ctx.projectId)));
      return { ok: true };
    }),

  updateSettings: appCmsFullAccessProcedure
    .input(
      z.object({
        mode: z.enum(REVIEW_AI_MODES),
        autoMinRating: z.union([z.literal(4), z.literal(5)]),
        waitMinutes: z.number().int().min(0).max(MAX_WAIT_MINUTES),
        footer: z.string().trim().max(300),
        styleNote: z.string().trim().max(2000),
        autoShowOnSite: z.boolean(),
        showReplyOnSite: z.boolean(),
        emailOnNeedsOk: z.boolean(),
        emailOnAutoReply: z.boolean(),
      })
    )
    .mutation(async ({ ctx, input: { projectId: _projectId, ...input } }) => {
      const values = {
        ...input,
        footer: input.footer || null,
        styleNote: input.styleNote || null,
        updatedAt: new Date(),
      };
      await db
        .insert(hubReviewAi)
        .values({ projectId: ctx.projectId, ...values })
        .onConflictDoUpdate({ target: hubReviewAi.projectId, set: values });
      return { ok: true };
    }),

  /** Settings › Test a reply: what the AI would write with the UNSAVED settings. Nothing is saved or posted. */
  testReply: appCmsProcedure
    .input(
      z.object({
        rating: z.number().int().min(1).max(5),
        reviewerName: z.string().trim().min(1).max(200),
        comment: z.string().max(5000).nullable(),
        footer: z.string().trim().max(300),
        styleNote: z.string().trim().max(2000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isLlmConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI replies aren't set up yet." });
      await rateLimit(TEST_LIMIT.max, TEST_LIMIT.windowMs, TEST_LIMIT.scope);
      const [settings, project] = await Promise.all([
        reviewsAiSettings(ctx.projectId),
        db.query.hubProject.findFirst({ where: eq(hubProject.id, ctx.projectId), columns: { name: true, phone: true } }),
      ]);
      try {
        const draft = await generateReviewReply({
          businessName: settings?.locationTitle || project?.name || "the business",
          businessPhone: project?.phone,
          rating: input.rating,
          reviewer: input.reviewerName,
          comment: input.comment,
          // A replied review must not get its own reply as a tone example, or the test just copies it.
          toneExamples: (settings?.toneExamples ?? []).filter((e) => e.review !== input.comment),
          styleNote: input.styleNote,
        });
        return { draft: withFooter(draft, input.footer) };
      } catch {
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Couldn't write a test reply. Try again in a minute." });
      }
    }),
  /** Google → Website widget: how the reviews look on the client's site. */
  widget: createTRPCRouter({
    /**
     * Saved settings + preview data. The preview gets every shown review (up
     * to 50) with replies; the hub applies count / replies itself so those
     * switches update instantly. autoShow re-reads with the unsaved toggle.
     */
    get: appCmsProcedure.input(z.object({ autoShow: z.boolean().optional() })).query(async ({ ctx, input }) => {
      const listing = await reviewsListing(ctx.projectId);
      const [{ settings, version }, payload] = await Promise.all([
        widgetSettings(ctx.projectId, listing),
        loadWidgetPayload(ctx.projectId, { count: 0, showReplies: true, autoShow: input.autoShow }),
      ]);
      return { saved: settings, version, connected: !!listing, payload };
    }),

    /** Save and publish. Replies + automatic 5★ also apply to the Google page (same setting). */
    save: appCmsFullAccessProcedure
      .input(
        z.object({
          layout: z.enum(REVIEW_WIDGET_LAYOUTS),
          accent: z.string().regex(HEX_RE),
          theme: z.enum(REVIEW_WIDGET_THEMES),
          count: z.union([z.literal(6), z.literal(12), z.literal(0)]),
          title: z.string().trim().min(1).max(120),
          badgeSide: z.enum(["left", "right"]),
          showReplies: z.boolean(),
          autoShow: z.boolean(),
        })
      )
      .mutation(async ({ ctx, input: { projectId: _projectId, showReplies, autoShow, ...widget } }) => {
        const now = new Date();
        await db
          .insert(hubReviewWidget)
          .values({ projectId: ctx.projectId, ...widget, updatedAt: now })
          .onConflictDoUpdate({
            target: hubReviewWidget.projectId,
            set: { ...widget, version: sql`${hubReviewWidget.version} + 1`, updatedAt: now },
          });
        const site = { showReplyOnSite: showReplies, autoShowOnSite: autoShow, updatedAt: now };
        await db
          .insert(hubReviewAi)
          .values({ projectId: ctx.projectId, ...site })
          .onConflictDoUpdate({ target: hubReviewAi.projectId, set: site });
        return { ok: true };
      }),
  }),

  /**
   * The signed link in the review emails (/r/<token> on the hub, no login):
   * see the review and the AI reply, edit it, post it. Opening it posts
   * nothing; only the page's button does. Single use by the reply's state.
   */
  replyLink: createTRPCRouter({
    get: baseProcedure.input(z.object({ token: z.string().max(2000) })).query(async ({ input }) => {
      const link = await loadReplyLink(input.token);
      if (link.state === "invalid" || link.state === "expired") return { state: link.state } as const;
      const { row, review, settings, projectId } = link;
      return {
        state: link.state,
        projectId,
        business: settings?.locationTitle ?? null,
        reviewer: row.reviewerName,
        photo: review?.authorPhotoUrl ?? null,
        rating: row.rating,
        comment: row.comment,
        date: row.reviewCreatedAt.toISOString(),
        draft: row.draft ?? "",
        reply: review?.ownerReply ?? (row.status === "posted" ? row.draft : null),
      };
    }),

    post: baseProcedure
      .input(z.object({ token: z.string().max(2000), text: z.string().trim().min(1).max(4000) }))
      .mutation(async ({ input }) => {
        await rateLimit(REPLY_LINK_LIMIT.max, REPLY_LINK_LIMIT.windowMs, REPLY_LINK_LIMIT.scope);
        const link = await loadReplyLink(input.token);
        if (link.state !== "open") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              link.state === "posted"
                ? "This review already has a reply."
                : link.state === "disconnected"
                  ? "Google is no longer connected. Open Client Hub to reconnect."
                  : "This link no longer works. Open Client Hub to reply.",
          });
        }
        await postReply(
          await gbpToken(link.settings!.connectedUserId!),
          link.row,
          input.text,
          "email",
          link.settings!.connectedUserId!
        );
        void notify(
          { projectId: link.projectId },
          notificationTemplates["review.reply_posted"].build({
            replyId: link.row.id,
            reviewer: link.row.reviewerName,
            rating: link.row.rating,
            reply: input.text,
          })
        );
        return { ok: true };
      }),
  }),
});
