import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import {
  LOYALTY_STAMP_ICONS,
  LOYALTY_THEMES,
  hubLoyaltyEvent,
  hubLoyaltyMember,
  hubLoyaltySettings,
  hubProject,
  type LoyaltyDesign,
} from "@workspace/drizzle/schema";
import { capture } from "@workspace/posthog/server";

import { authenticatedProcedure, baseProcedure, createTRPCRouter } from "../init";
import { HEX_RE } from "../lib/ai-chat/shared";
import { isAdminUser } from "../lib/authz-shared";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import { resolveProjectRole } from "../lib/cms/project-access";
import { isAppleWalletConfigured } from "../lib/loyalty/apple-pass";
import { changeLoyaltyTier, createLoyaltyCheckout, loyaltyPortalUrl } from "../lib/loyalty/billing";
import { isGoogleWalletConfigured, upsertGoogleClass } from "../lib/loyalty/google-wallet";
import {
  effectiveLimits,
  loyaltyOpen,
  memberById,
  memberBySerial,
  pushProjectPasses,
  redeemMember,
  reviewUrlFor,
  scanView,
  stampMember,
  undoLast,
} from "../lib/loyalty/members";
import { FREE_LOYALTY_LIMITS, LOYALTY_PLANS, LOYALTY_TIERS } from "../lib/loyalty/plans";
import {
  draftDesign,
  ensureLoyaltySettings,
  formConfig,
  hasPendingDraft,
  loyaltyEntitlement,
  loyaltyProject,
  loyaltySubscription,
  memberCount,
  publishLoyaltyDesign,
  publishedDesign,
} from "../lib/loyalty/settings";
import { MAX_STAMPS, MIN_STAMPS } from "../lib/loyalty/shared";
import { applePassUrl, cardUrl, googleSaveUrl, joinUrl, readMemberToken, readStaffToken, scannerUrl } from "../lib/loyalty/token";
import { publicObjectUrl, presignUpload } from "../lib/r2";
import { ensureStripeCustomer } from "./payments";
import { rateLimit } from "../middleware/rate-limit";

// Loyalty app: a stamp card per project in Apple / Google Wallet, sold as its
// own subscription (lib/loyalty/plans.ts). Hub procedures need project access
// (DB-only, no GitHub token); everything but Billing also needs a live
// Loyalty plan (admins pass). Writes need full access. The public procedures
// serve the hosted card page and the staff scanner (signed tokens).

const projectProcedure = authenticatedProcedure
  .input(z.object({ projectId: z.string().uuid() }))
  .use(async ({ next, ctx, input }) => {
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, input.projectId),
      columns: { id: true, githubConnectedUserId: true, name: true },
    });
    if (!project) throw new TRPCError({ code: "NOT_FOUND" });
    const role = await resolveProjectRole(ctx.session.user, { projectId: project.id, githubConnectedUserId: project.githubConnectedUserId });
    if (!role) throw new TRPCError({ code: "FORBIDDEN", message: "No access to this project." });
    const canEdit = role === "full-access" || (await isProjectOwnerOrAdmin(ctx.session.user, input.projectId));
    return next({ ctx: { ...ctx, user: ctx.session.user, role, canEdit, projectId: input.projectId, projectName: project.name } });
  });

const writeProcedure = projectProcedure.use(async ({ next, ctx }) => {
  if (!ctx.canEdit) throw new TRPCError({ code: "FORBIDDEN", message: "Only full-access members can change Loyalty." });
  return next({ ctx });
});

/** The plan's limits (free tier without one; admins get the top tier). Loyalty itself is never locked. */
const withPlan = async <T extends { user: { email: string; role?: string | null }; projectId: string }>(ctx: T) => {
  const entitlement = await loyaltyEntitlement(ctx.projectId);
  return { entitlement, limits: effectiveLimits(entitlement, isAdminUser(ctx.user)) };
};

const planProcedure = projectProcedure.use(async ({ next, ctx }) => next({ ctx: { ...ctx, ...(await withPlan(ctx)) } }));
const planWriteProcedure = writeProcedure.use(async ({ next, ctx }) => next({ ctx: { ...ctx, ...(await withPlan(ctx)) } }));

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string().trim().max(80),
});

const designSchema = z.object({
  cardName: z.string().trim().max(40),
  stampsRequired: z.number().int().min(MIN_STAMPS).max(MAX_STAMPS),
  rewardText: z.string().trim().min(1).max(60),
  stampIcon: z.enum(LOYALTY_STAMP_ICONS),
  cardColor: z.string().regex(HEX_RE, "Use a hex color like #221F1C"),
  locations: z.array(locationSchema).max(10),
  nearbyText: z.string().trim().max(80),
  accent: z.string().regex(HEX_RE, "Use a hex color like #FC8464"),
  theme: z.enum(LOYALTY_THEMES),
  logoKey: z.string().max(300).nullable(),
  heading: z.string().trim().max(80),
  subheading: z.string().trim().max(200),
  buttonLabel: z.string().trim().max(30),
  showPhone: z.boolean(),
  showBirthday: z.boolean(),
  poweredBy: z.boolean(),
}) satisfies z.ZodType<LoyaltyDesign>;

const staffInput = z.object({ staffToken: z.string().min(10).max(400) });

/** The project behind a scanner link; throws when the link was reset or the plan is off. */
async function staffContext(token: string) {
  const payload = readStaffToken(token);
  if (!payload) throw new TRPCError({ code: "UNAUTHORIZED", message: "This scanner link isn't valid." });
  const { settings, open } = await loyaltyOpen(payload.projectId);
  if (settings.scannerVersion !== payload.v) throw new TRPCError({ code: "UNAUTHORIZED", message: "This scanner link was reset. Ask the owner for the new one." });
  if (!open) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The loyalty card is turned off for this business." });
  const project = await loyaltyProject(payload.projectId);
  return { projectId: payload.projectId, settings, design: publishedDesign(settings), businessName: project?.name ?? null };
}

const scanLimit = () => rateLimit(120, 60_000, "loyalty-scan");

export const loyaltyRouter = createTRPCRouter({
  // ─── Header: plan state for every tab ───────────────────────
  status: projectProcedure.query(async ({ ctx }) => {
    const sub = await loyaltySubscription(ctx.projectId);
    const isAdmin = isAdminUser(ctx.user);
    const limits = effectiveLimits(
      sub ? { paid: true, tier: sub.tier, limits: LOYALTY_PLANS[sub.tier].limits } : { paid: false, tier: null, limits: FREE_LOYALTY_LIMITS },
      isAdmin
    );
    return {
      subscribed: !!sub,
      /** On the free tier (no plan, not an admin). */
      free: !sub && !isAdmin,
      tier: sub?.tier ?? null,
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
      limits,
      members: await memberCount(ctx.projectId),
      canEdit: ctx.canEdit,
      wallets: { apple: isAppleWalletConfigured(), google: isGoogleWalletConfigured() },
    };
  }),

  // ─── Card + Sign-up form tabs ───────────────────────────────
  settings: createTRPCRouter({
    get: planProcedure.query(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      const project = await loyaltyProject(ctx.projectId);
      const draft = draftDesign(row);
      return {
        enabled: row.enabled,
        published: publishedDesign(row),
        draft,
        pending: hasPendingDraft(row),
        publishedAt: row.publishedAt?.toISOString() ?? null,
        businessName: project?.name ?? null,
        projectLogoUrl: publicObjectUrl(project?.logoKey),
        reviewUrl: project ? reviewUrlFor(project) : null,
        preview: formConfig(draft, { name: project?.name ?? null, logoKey: project?.logoKey ?? null }, { enabled: true, full: false }),
        allowedDomains: row.allowedDomains,
        websiteUrl: project?.websiteUrl ?? null,
        limits: ctx.limits,
        canEdit: ctx.canEdit,
      };
    }),
    saveDraft: planWriteProcedure.input(z.object({ design: designSchema.partial() })).mutation(async ({ ctx, input }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      const draft = { ...(row.draft ?? {}), ...input.design };
      await db.update(hubLoyaltySettings).set({ draft, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
      return { pending: hasPendingDraft({ ...row, draft }) };
    }),
    discardDraft: planWriteProcedure.mutation(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      await db.update(hubLoyaltySettings).set({ draft: null, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
    }),
    publish: planWriteProcedure.mutation(async ({ ctx }) => {
      const design = await publishLoyaltyDesign(ctx.projectId, ctx.limits);
      const project = await loyaltyProject(ctx.projectId);
      // Wallet refreshes never block the publish.
      if (project) {
        void upsertGoogleClass(design, project, reviewUrlFor(project)).catch((e) => console.error("[loyalty] Google class update failed", e));
      }
      void pushProjectPasses(ctx.projectId).catch((e) => console.error("[loyalty] pass push failed", e));
      capture({ distinctId: ctx.user.id, event: "loyalty_form_published", properties: { project_id: ctx.projectId } });
      return design;
    }),
    setEnabled: planWriteProcedure.input(z.object({ enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      await db.update(hubLoyaltySettings).set({ enabled: input.enabled, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
    }),
    setAllowedDomains: planWriteProcedure
      .input(z.object({ domains: z.array(z.string().trim().min(3).max(200)).max(10) }))
      .mutation(async ({ ctx, input }) => {
        const row = await ensureLoyaltySettings(ctx.projectId);
        const domains = [...new Set(input.domains.map((d) => d.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase()))];
        await db.update(hubLoyaltySettings).set({ allowedDomains: domains, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
      }),
    presignLogo: planWriteProcedure
      .input(z.object({ filename: z.string().min(1).max(200), contentType: z.string().regex(/^image\/(png|jpe?g|webp)$/), contentLength: z.number().int().positive().max(2_000_000) }))
      .mutation(({ ctx, input }) => presignUpload({ ...input, path: `loyalty/${ctx.projectId}`, naming: "uuid-filename" })),
  }),

  // ─── Members tab ────────────────────────────────────────────
  members: createTRPCRouter({
    list: planProcedure
      .input(z.object({ search: z.string().trim().max(100).optional(), page: z.number().int().min(0).max(1000).default(0) }))
      .query(async ({ ctx, input }) => {
        const PAGE = 50;
        const q = input.search ? `%${input.search.replace(/[%_]/g, "")}%` : null;
        const where = and(
          eq(hubLoyaltyMember.projectId, ctx.projectId),
          q ? or(ilike(hubLoyaltyMember.name, q), ilike(hubLoyaltyMember.email, q), ilike(hubLoyaltyMember.phone, q), ilike(hubLoyaltyMember.serial, q)) : undefined
        );
        const rows = await db
          .select()
          .from(hubLoyaltyMember)
          .where(where)
          .orderBy(desc(hubLoyaltyMember.createdAt))
          .limit(PAGE + 1)
          .offset(input.page * PAGE);
        const settings = await ensureLoyaltySettings(ctx.projectId);
        const [total] = await db.select({ n: count() }).from(hubLoyaltyMember).where(where);
        const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const [stats] = await db
          .select({
            stamps: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'stamp')`.mapWith(Number),
            redeems: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'redeem')`.mapWith(Number),
            joins: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'join')`.mapWith(Number),
          })
          .from(hubLoyaltyEvent)
          .where(and(eq(hubLoyaltyEvent.projectId, ctx.projectId), gte(hubLoyaltyEvent.createdAt, since)));
        return {
          required: settings.stampsRequired,
          total: total?.n ?? 0,
          last30: { stamps: stats?.stamps ?? 0, redeems: stats?.redeems ?? 0, joins: stats?.joins ?? 0 },
          hasMore: rows.length > PAGE,
          rows: rows.slice(0, PAGE).map((m) => ({
            id: m.id,
            leadId: m.leadId,
            name: m.name,
            email: m.email,
            phone: m.phone,
            birthday: m.birthday,
            stamps: m.stamps,
            rewardsEarned: m.rewardsEarned,
            rewardsRedeemed: m.rewardsRedeemed,
            serial: m.serial,
            lastStampAt: m.lastStampAt?.toISOString() ?? null,
            createdAt: m.createdAt.toISOString(),
          })),
        };
      }),
  }),

  // ─── Share tab ──────────────────────────────────────────────
  links: createTRPCRouter({
    get: planProcedure.query(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      return {
        joinUrl: joinUrl(ctx.projectId),
        // Only full access sees the scanner link (it adds stamps without a login).
        scannerUrl: ctx.canEdit ? scannerUrl(ctx.projectId, row.scannerVersion) : null,
      };
    }),
    resetScanner: planWriteProcedure.mutation(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      const [next] = await db
        .update(hubLoyaltySettings)
        .set({ scannerVersion: sql`${hubLoyaltySettings.scannerVersion} + 1`, updatedAt: new Date() })
        .where(eq(hubLoyaltySettings.id, row.id))
        .returning({ v: hubLoyaltySettings.scannerVersion });
      return { scannerUrl: scannerUrl(ctx.projectId, next!.v) };
    }),
  }),

  // ─── Billing (no plan needed) ───────────────────────────────
  billing: createTRPCRouter({
    checkout: writeProcedure.input(z.object({ tier: z.enum(LOYALTY_TIERS) })).mutation(async ({ ctx, input }) => {
      const customerId = await ensureStripeCustomer(ctx.user);
      const url = await createLoyaltyCheckout({ projectId: ctx.projectId, tier: input.tier, customerId, userId: ctx.user.id, projectName: ctx.projectName });
      capture({ distinctId: ctx.user.id, event: "loyalty_checkout_started", properties: { project_id: ctx.projectId, tier: input.tier } });
      return { url };
    }),
    changeTier: writeProcedure.input(z.object({ tier: z.enum(LOYALTY_TIERS) })).mutation(async ({ ctx, input }) => {
      await changeLoyaltyTier(ctx.projectId, input.tier);
    }),
    portal: writeProcedure.mutation(async ({ ctx }) => ({ url: await loyaltyPortalUrl(ctx.projectId) })),
  }),

  // ─── Public: the customer's web card ────────────────────────
  card: baseProcedure.input(z.object({ token: z.string().min(10).max(400) })).query(async ({ input }) => {
    await rateLimit(60, 60_000, "loyalty-card");
    const payload = readMemberToken(input.token);
    if (!payload) throw new TRPCError({ code: "NOT_FOUND", message: "This card link isn't valid." });
    const member = await db.query.hubLoyaltyMember.findFirst({ where: eq(hubLoyaltyMember.id, payload.memberId) });
    if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This card doesn't exist anymore." });
    const settings = await ensureLoyaltySettings(member.projectId);
    const project = await loyaltyProject(member.projectId);
    const design = publishedDesign(settings);
    return {
      form: formConfig(design, { name: project?.name ?? null, logoKey: project?.logoKey ?? null }, { enabled: settings.enabled, full: false }),
      member: {
        name: member.name,
        stamps: member.stamps,
        rewardsRedeemed: member.rewardsRedeemed,
        serial: member.serial,
        full: member.stamps >= design.stampsRequired,
      },
      reviewUrl: project ? reviewUrlFor(project) : null,
      appleUrl: isAppleWalletConfigured() ? applePassUrl(member.id) : null,
      googleUrl: isGoogleWalletConfigured() ? googleSaveUrl(member.id) : null,
      cardUrl: cardUrl(member.id),
    };
  }),

  // ─── Public: the staff scanner (signed link, no login) ──────
  scan: createTRPCRouter({
    open: baseProcedure.input(staffInput).query(async ({ input }) => {
      await scanLimit();
      const s = await staffContext(input.staffToken);
      return { businessName: s.businessName, required: s.design.stampsRequired, rewardText: s.design.rewardText };
    }),
    lookup: baseProcedure.input(staffInput.extend({ serial: z.string().trim().min(4).max(40) })).mutation(async ({ input }) => {
      await scanLimit();
      const s = await staffContext(input.staffToken);
      const member = await memberBySerial(s.projectId, input.serial);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "No card with that code here." });
      return scanView(member, s.design);
    }),
    act: baseProcedure
      .input(staffInput.extend({ memberId: z.string().uuid(), action: z.enum(["stamp", "redeem", "undo"]) }))
      .mutation(async ({ input }) => {
        await scanLimit();
        const s = await staffContext(input.staffToken);
        const member = await memberById(s.projectId, input.memberId);
        if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This card doesn't exist anymore." });
        const result =
          input.action === "stamp" ? await stampMember(member, s.design) : input.action === "redeem" ? await redeemMember(member, s.design) : await undoLast(member, s.design);
        if (!result.ok) throw new TRPCError({ code: "CONFLICT", message: result.message });
        if (input.action !== "undo") {
          capture({
            distinctId: `loyalty:${s.projectId}`,
            anonymous: true,
            event: input.action === "stamp" ? "loyalty_stamp_added" : "loyalty_reward_redeemed",
            properties: { project_id: s.projectId },
          });
        }
        return scanView(result.member, s.design);
      }),
  }),
});
