import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { hubGbpConnection, hubRankingListing, hubRankingStep, type RankingListingValues } from "@workspace/drizzle/schema";

import { cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../init";
import { isAdminUser } from "../lib/authz-shared";
import { getConnectedAccount, GBP_SCOPE } from "../lib/integrations";
import { requireFeature } from "../lib/payment/entitlements";
import { COMPARE_FIELDS, LISTING_SITES, type CompareField } from "../lib/ranking/compare";
import { gbpToken, listGbpLocations } from "../lib/ranking/gbp";
import { masterValues, rankingData, syncGbp } from "../lib/ranking/server";
import { rankingPeriod, rankingStepById } from "../lib/ranking/steps";
import { isRateLimited } from "../middleware/rate-limit";

// Ranking (Business + Managed, feature "local-seo", 2026-12-13): the tracked
// Local SEO checklist. Every role reads it (clients get the read-only Client
// view); only platform admins tick steps, write notes and edit listings. The
// 13 Google steps come from the project's Google Business Profile sync
// (lib/ranking/gbp.ts): on page load when older than 6 h, nightly by
// /api/cron/ranking-gbp, or Sync now.
const gate = <T extends { user: { email: string; role?: string | null }; projectId: string }>(ctx: T) =>
  requireFeature(ctx.user, ctx.projectId, "local-seo");

const readProcedure = cmsProcedure.use(async ({ ctx, next }) => {
  await gate(ctx);
  return next();
});
// Agency only: clients see the same page read-only.
const agencyProcedure = readProcedure.use(async ({ ctx, next }) => {
  if (!isAdminUser(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the agency updates Ranking." });
  return next();
});
// Connecting Google: an admin, or whoever has full access and manages the listing.
const connectProcedure = cmsFullAccessProcedure.use(async ({ ctx, next }) => {
  await gate(ctx);
  return next();
});

// Sync now: once a minute per project (each sync is ~6 Google calls).
const SYNC_LIMIT = { max: 1, windowMs: 60 * 1000 };

const fieldIds = COMPARE_FIELDS.map((f) => f.id) as [CompareField, ...CompareField[]];
const valuesInput = z.partialRecord(z.enum(fieldIds), z.string().trim().max(2000).nullable());
const listingInput = z.object({
  site: z.enum([LISTING_SITES[0]!.id, ...LISTING_SITES.slice(1).map((s) => s.id)] as [string, ...string[]]),
  name: z.string().trim().min(1).max(80),
  status: z.enum(["live", "submitted", "not_started"]),
  url: z.string().trim().url().max(500).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

/** The listing, scoped to the project. */
async function projectListing(projectId: string, id: string) {
  const row = await db.query.hubRankingListing.findFirst({
    where: and(eq(hubRankingListing.id, id), eq(hubRankingListing.projectId, projectId)),
  });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That listing doesn't exist." });
  return row;
}

const cleanValues = (v: Record<string, string | null | undefined>): RankingListingValues =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => x)) as RankingListingValues;

export const rankingRouter = createTRPCRouter({
  /** The whole page: sections + steps, listings, progress, next up, Google. */
  get: readProcedure.query(async ({ ctx }) => {
    const data = await rankingData(ctx.projectId);
    if (data.google.connected && data.google.stale) after(() => syncGbp(ctx.projectId));
    return { ...data, canEdit: isAdminUser(ctx.user) };
  }),

  step: createTRPCRouter({
    /** Tick or untick a manual step. Monthly steps are stored for the current month. */
    toggle: agencyProcedure
      .input(z.object({ stepId: z.string(), done: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const step = rankingStepById(input.stepId);
        if (!step) throw new TRPCError({ code: "NOT_FOUND", message: "Unknown step." });
        if (step.source === "google") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Google checks this step for you." });
        }
        const now = new Date();
        const set = { done: input.done, doneAt: input.done ? now : null, doneBy: input.done ? ctx.user.id : null, updatedAt: now };
        await db
          .insert(hubRankingStep)
          .values({ projectId: ctx.projectId, stepId: step.id, period: rankingPeriod(step.id, now), ...set })
          .onConflictDoUpdate({ target: [hubRankingStep.projectId, hubRankingStep.stepId, hubRankingStep.period], set });
        return { ok: true };
      }),

    /** Add, change or clear (empty) a step's note. */
    setNote: agencyProcedure
      .input(z.object({ stepId: z.string(), note: z.string().trim().max(1000) }))
      .mutation(async ({ ctx, input }) => {
        const step = rankingStepById(input.stepId);
        if (!step) throw new TRPCError({ code: "NOT_FOUND", message: "Unknown step." });
        const note = input.note || null;
        const now = new Date();
        await db
          .insert(hubRankingStep)
          .values({ projectId: ctx.projectId, stepId: step.id, period: rankingPeriod(step.id, now), note, updatedAt: now })
          .onConflictDoUpdate({
            target: [hubRankingStep.projectId, hubRankingStep.stepId, hubRankingStep.period],
            set: { note, updatedAt: now },
          });
        return { ok: true };
      }),
  }),

  listing: createTRPCRouter({
    add: agencyProcedure.input(listingInput).mutation(async ({ ctx, input }) => {
      const [row] = await db
        .insert(hubRankingListing)
        .values({
          projectId: ctx.projectId,
          site: input.site,
          name: input.name,
          status: input.status,
          url: input.url ?? null,
          note: input.note ?? null,
        })
        .returning({ id: hubRankingListing.id });
      return { id: row!.id };
    }),

    update: agencyProcedure
      .input(listingInput.extend({ id: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        await projectListing(ctx.projectId, input.id);
        await db
          .update(hubRankingListing)
          .set({ site: input.site, name: input.name, status: input.status, url: input.url ?? null, note: input.note ?? null })
          .where(eq(hubRankingListing.id, input.id));
        return { ok: true };
      }),

    remove: agencyProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      await projectListing(ctx.projectId, input.id);
      await db.delete(hubRankingListing).where(eq(hubRankingListing.id, input.id));
      return { ok: true };
    }),

    /** The values the agency pasted from the listing site. */
    setValues: agencyProcedure
      .input(z.object({ id: z.string().uuid(), values: valuesInput }))
      .mutation(async ({ ctx, input }) => {
        const row = await projectListing(ctx.projectId, input.id);
        await db
          .update(hubRankingListing)
          .set({ values: cleanValues({ ...row.values, ...input.values }), pastedAt: new Date() })
          .where(eq(hubRankingListing.id, input.id));
        return { ok: true };
      }),

    /** The agency updated the site: store the master value as the site's value. */
    markFixed: agencyProcedure
      .input(z.object({ id: z.string().uuid(), field: z.enum(fieldIds) }))
      .mutation(async ({ ctx, input }) => {
        const row = await projectListing(ctx.projectId, input.id);
        const master = await masterValues(ctx.projectId);
        const value = input.field === "logo" ? "same" : master.values[input.field];
        if (!value) throw new TRPCError({ code: "BAD_REQUEST", message: "Add it to Business info first." });
        await db
          .update(hubRankingListing)
          .set({ values: cleanValues({ ...row.values, [input.field]: value }) })
          .where(eq(hubRankingListing.id, input.id));
        return { ok: true };
      }),
  }),

  google: createTRPCRouter({
    /** Locations the caller's linked Google account manages. PRECONDITION_FAILED = link Google first. */
    locations: connectProcedure.query(async ({ ctx }) => {
      const token = await gbpToken(ctx.user.id);
      const [locations, project] = await Promise.all([
        listGbpLocations(token),
        db.query.hubProject.findFirst({ where: (p, { eq: e }) => e(p.id, ctx.projectId), columns: { googlePlaceId: true } }),
      ]);
      return {
        locations,
        // Preselect the listing Business info points at.
        suggested: locations.find((l) => l.placeId && l.placeId === project?.googlePlaceId)?.location ?? null,
      };
    }),

    connect: connectProcedure
      .input(z.object({ gbpAccount: z.string().regex(/^accounts\/\d+$/), location: z.string().regex(/^locations\/\d+$/) }))
      .mutation(async ({ ctx, input }) => {
        const token = await gbpToken(ctx.user.id);
        const match = (await listGbpLocations(token)).find((l) => l.location === input.location && l.account === input.gbpAccount);
        if (!match) throw new TRPCError({ code: "NOT_FOUND", message: "That business isn't on this Google account." });
        const linked = await getConnectedAccount(ctx.user.id, "google", GBP_SCOPE);
        if (!linked) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect Google first." });
        const set = {
          userId: ctx.user.id,
          accountId: linked.accountId,
          gbpAccount: input.gbpAccount,
          location: input.location,
          title: match.title,
          snapshot: null,
          syncedAt: null,
          lastError: null,
        };
        await db
          .insert(hubGbpConnection)
          .values({ projectId: ctx.projectId, ...set })
          .onConflictDoUpdate({ target: hubGbpConnection.projectId, set });
        await syncGbp(ctx.projectId);
        return { title: match.title };
      }),

    disconnect: connectProcedure.mutation(async ({ ctx }) => {
      await db.delete(hubGbpConnection).where(eq(hubGbpConnection.projectId, ctx.projectId));
      return { ok: true };
    }),

    syncNow: readProcedure.mutation(async ({ ctx }) => {
      if (isRateLimited(`ranking-gbp-sync:${ctx.projectId}`, SYNC_LIMIT.max, SYNC_LIMIT.windowMs)) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Synced a moment ago. Try again in a minute." });
      }
      const snapshot = await syncGbp(ctx.projectId);
      if (!snapshot) throw new TRPCError({ code: "BAD_GATEWAY", message: "Couldn't read Google right now. Try again in a minute." });
      return { ok: true };
    }),
  }),
});
