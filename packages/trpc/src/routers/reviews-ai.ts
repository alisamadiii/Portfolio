import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, inArray, lt } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { REVIEW_AI_MODES, hubReviewAi, hubReviewAiReply } from "@workspace/drizzle/schema";

import { cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../init";
import { gbpToken, listGbpLocations, putGbpReply } from "../lib/gbp";
import { isLlmConfigured } from "../lib/llm";
import { requireApp } from "../lib/payment/entitlements";
import { draftReply, reviewsAiSettings } from "../lib/reviews-ai";
import { MAX_GENERATIONS, MAX_WAIT_MINUTES, canRegenerate, withFooter } from "../lib/reviews-ai-shared";
import { rateLimit } from "../middleware/rate-limit";

// Reviews AI app: AI replies to the project's Google reviews through the
// Google Business Profile API. Connect = the caller links Google with the
// business.manage scope (hub linkSocial) and picks a location; the cron in
// apps/api (/api/cron/reviews-ai) does the polling and auto replies. Here: the
// settings, the approval queue (send / edit / regenerate / skip) and history.
const appGate = <T extends { user: { email: string; role?: string | null }; projectId: string }>(ctx: T) =>
  requireApp(ctx.user, ctx.projectId, "reviews-ai");
const appCmsProcedure = cmsProcedure.use(async ({ ctx, next }) => {
  await appGate(ctx);
  return next();
});
const appCmsFullAccessProcedure = cmsFullAccessProcedure.use(async ({ ctx, next }) => {
  await appGate(ctx);
  return next();
});

const PAGE_SIZE = 30;
// Each regenerate is a paid AI call.
const REGENERATE_LIMIT = { max: 10, windowMs: 10 * 60 * 1000, scope: "reviews-ai-regenerate" };

const requireSettings = async (projectId: string) => {
  const settings = await reviewsAiSettings(projectId);
  if (!settings?.connectedUserId || !settings.gbpAccount || !settings.gbpLocation) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect your Google Business Profile first." });
  }
  return settings;
};

const findReply = async (projectId: string, id: string) => {
  const row = await db.query.hubReviewAiReply.findFirst({
    where: and(eq(hubReviewAiReply.id, id), eq(hubReviewAiReply.projectId, projectId)),
  });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Review not found." });
  return row;
};

const STATUS_FILTERS = {
  awaiting: ["awaiting", "failed"],
  posted: ["posted"],
  skipped: ["skipped"],
} as const;

export const reviewsAiRouter = createTRPCRouter({
  /** Connection + settings + counts. connected=false → show the connect card. */
  get: appCmsProcedure.query(async ({ ctx }) => {
    const settings = await reviewsAiSettings(ctx.projectId);
    const counts = await db
      .select({ status: hubReviewAiReply.status, n: count() })
      .from(hubReviewAiReply)
      .where(eq(hubReviewAiReply.projectId, ctx.projectId))
      .groupBy(hubReviewAiReply.status);
    const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
    return {
      connected: !!(settings?.connectedUserId && settings.gbpLocation),
      aiReady: isLlmConfigured(),
      location: settings?.locationTitle ?? null,
      mode: settings?.mode ?? "auto",
      autoMinRating: settings?.autoMinRating ?? 4,
      waitMinutes: settings?.waitMinutes ?? 30,
      footer: settings?.footer ?? "",
      styleNote: settings?.styleNote ?? "",
      toneExamples: settings?.toneExamples.length ?? 0,
      enabledAt: settings?.enabledAt?.toISOString() ?? null,
      lastPolledAt: settings?.lastPolledAt?.toISOString() ?? null,
      lastError: settings?.lastError ?? null,
      counts: {
        awaiting: n("awaiting") + n("failed"),
        pending: n("pending"),
        posted: n("posted"),
        skipped: n("skipped"),
      },
    };
  }),

  /** Locations the CALLER's freshly linked Google account manages (connect dropdown). */
  locations: appCmsFullAccessProcedure.query(async ({ ctx }) => {
    const token = await gbpToken(ctx.user.id);
    return listGbpLocations(token);
  }),

  /** Bind a location. The caller's Google token is the one the cron uses from now on. */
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
      const now = new Date();
      const connection = {
        connectedUserId: ctx.user.id,
        gbpAccount: match.account,
        gbpLocation: match.location,
        locationTitle: match.title,
        // Only reviews written from now on are answered.
        enabledAt: now,
        lastError: null,
        updatedAt: now,
      };
      await db
        .insert(hubReviewAi)
        .values({ projectId: ctx.projectId, ...connection })
        .onConflictDoUpdate({ target: hubReviewAi.projectId, set: connection });
      return { ok: true };
    }),

  /** Stop answering and forget the location. Settings and history stay. */
  disconnect: appCmsFullAccessProcedure.mutation(async ({ ctx }) => {
    await db
      .update(hubReviewAi)
      .set({ connectedUserId: null, gbpAccount: null, gbpLocation: null, locationTitle: null, enabledAt: null, updatedAt: new Date() })
      .where(eq(hubReviewAi.projectId, ctx.projectId));
    // Queued reviews would never be processed now.
    await db
      .update(hubReviewAiReply)
      .set({ status: "skipped" })
      .where(and(eq(hubReviewAiReply.projectId, ctx.projectId), eq(hubReviewAiReply.status, "pending")));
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
      })
    )
    .mutation(async ({ ctx, input }) => {
      const settings = await requireSettings(ctx.projectId);
      // Turning it back on after Off: don't answer what came in meanwhile.
      const reEnabled = settings.mode === "off" && input.mode !== "off";
      await db
        .update(hubReviewAi)
        .set({
          ...input,
          footer: input.footer || null,
          styleNote: input.styleNote || null,
          ...(reEnabled ? { enabledAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(hubReviewAi.id, settings.id));
      return { ok: true };
    }),

  list: appCmsProcedure
    .input(
      z.object({
        status: z.enum(["awaiting", "posted", "skipped"]).default("awaiting"),
        cursor: z.string().datetime().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const rows = await db
        .select()
        .from(hubReviewAiReply)
        .where(
          and(
            eq(hubReviewAiReply.projectId, ctx.projectId),
            inArray(hubReviewAiReply.status, [...STATUS_FILTERS[input.status]]),
            input.cursor ? lt(hubReviewAiReply.reviewCreatedAt, new Date(input.cursor)) : undefined
          )
        )
        .orderBy(desc(hubReviewAiReply.reviewCreatedAt))
        .limit(PAGE_SIZE + 1);
      const page = rows.slice(0, PAGE_SIZE);
      return {
        items: page.map((r) => ({
          id: r.id,
          reviewerName: r.reviewerName,
          rating: r.rating,
          comment: r.comment,
          reviewCreatedAt: r.reviewCreatedAt.toISOString(),
          status: r.status,
          draft: r.draft,
          generations: r.generations,
          canRegenerate: canRegenerate(r.generations),
          postedAt: r.postedAt?.toISOString() ?? null,
          postedBy: r.postedBy === "ai" ? "ai" : r.postedBy === "owner" ? "google" : r.postedBy ? "hub" : null,
          error: r.error,
        })),
        nextCursor: rows.length > PAGE_SIZE ? page[page.length - 1]!.reviewCreatedAt.toISOString() : null,
        maxGenerations: MAX_GENERATIONS,
      };
    }),

  /** A fresh AI draft for a review waiting on the owner (capped per review). */
  regenerate: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const settings = await requireSettings(ctx.projectId);
      const row = await findReply(ctx.projectId, input.id);
      if (row.status !== "awaiting" && row.status !== "failed") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This review is already handled." });
      }
      if (!canRegenerate(row.generations)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `That's the limit of ${MAX_GENERATIONS} AI replies for this review. Edit the last one instead.`,
        });
      }
      await rateLimit(REGENERATE_LIMIT.max, REGENERATE_LIMIT.windowMs, REGENERATE_LIMIT.scope);
      let draft: string;
      try {
        draft = withFooter(await draftReply(settings, row), settings.footer);
      } catch {
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Couldn't write a new reply. Try again in a minute." });
      }
      await db
        .update(hubReviewAiReply)
        .set({ draft, generations: row.generations + 1, status: "awaiting", error: null })
        .where(eq(hubReviewAiReply.id, row.id));
      return { draft, generations: row.generations + 1 };
    }),

  /** Post the (possibly edited) reply on Google. */
  send: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const settings = await requireSettings(ctx.projectId);
      const row = await findReply(ctx.projectId, input.id);
      if (row.status === "posted") throw new TRPCError({ code: "BAD_REQUEST", message: "Already replied." });
      const token = await gbpToken(settings.connectedUserId!);
      await putGbpReply(token, row.reviewName, input.text);
      await db
        .update(hubReviewAiReply)
        .set({ status: "posted", draft: input.text, postedAt: new Date(), postedBy: ctx.user.id, error: null })
        .where(eq(hubReviewAiReply.id, row.id));
      return { ok: true };
    }),

  /** Leave this review unanswered. */
  skip: appCmsFullAccessProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await findReply(ctx.projectId, input.id);
      if (row.status === "posted") throw new TRPCError({ code: "BAD_REQUEST", message: "Already replied." });
      await db.update(hubReviewAiReply).set({ status: "skipped" }).where(eq(hubReviewAiReply.id, row.id));
      return { ok: true };
    }),
});
