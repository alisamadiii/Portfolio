import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import {
  LOYALTY_CARD_STYLES,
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
import { fetchRemoteImage, saveCardImage, siteImages, takeRawUpload } from "../lib/loyalty/card-images";
import { changeLoyaltyTier, createLoyaltyCheckout, loyaltyPortalUrl } from "../lib/loyalty/billing";
import { isGoogleWalletConfigured, upsertGoogleClass } from "../lib/loyalty/google-wallet";
import {
  capProjectStamps,
  deleteMember,
  effectiveLimits,
  loyaltyOpen,
  memberActivity,
  memberById,
  memberBySerial,
  pushProjectPasses,
  redeemMember,
  reviewUrlFor,
  scanView,
  stampMember,
  undoLast,
  updateMember,
  type Actor,
} from "../lib/loyalty/members";
import { listMessages, nextMessageAt, sendMessage, walletCount } from "../lib/loyalty/messages";
import { FREE_LOYALTY_LIMITS, LOYALTY_PLANS, LOYALTY_TIERS } from "../lib/loyalty/plans";
import {
  draftDesign,
  ensureLoyaltySettings,
  formConfig,
  hasPendingDraft,
  loyaltyEntitlement,
  loyaltyProject,
  loyaltySlug,
  loyaltySubscription,
  memberCount,
  publishLoyaltyDesign,
  sweepLoyaltyImages,
  publishedDesign,
} from "../lib/loyalty/settings";
import { CARD_IMAGE_MAX_BYTES, MAX_STAMPS, MESSAGE_MAX, MIN_STAMPS, NEARBY_MAX } from "../lib/loyalty/shared";
import { searchPlacesLite } from "../lib/places";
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
  address: z.string().trim().max(200).optional(),
});

const designSchema = z.object({
  cardName: z.string().trim().max(40),
  stampsRequired: z.number().int().min(MIN_STAMPS).max(MAX_STAMPS),
  rewardText: z.string().trim().min(1).max(60),
  stampIcon: z.enum(LOYALTY_STAMP_ICONS),
  cardColor: z.string().regex(HEX_RE, "Use a hex color like #221F1C"),
  cardStyle: z.enum(LOYALTY_CARD_STYLES),
  coverKey: z.string().max(300).nullable(),
  posterKey: z.string().max(300).nullable(),
  locations: z.array(locationSchema).max(10),
  nearbyText: z.string().trim().max(NEARBY_MAX),
  accent: z.string().regex(HEX_RE, "Use a hex color like #FC8464"),
  theme: z.enum(LOYALTY_THEMES),
  logoKey: z.string().max(300).nullable(),
  heading: z.string().trim().max(80),
  subheading: z.string().trim().max(200),
  buttonLabel: z.string().trim().max(30),
  showPhone: z.boolean(),
  showBirthday: z.boolean(),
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
  return { projectId: payload.projectId, settings, design: publishedDesign(settings), businessName: project?.name ?? null, logoKey: project?.logoKey ?? null };
}

const scanLimit = () => rateLimit(120, 60_000, "loyalty-scan");

const SCANNER: Actor = { source: "scanner" };
const DAY_MS = 24 * 60 * 60 * 1000;

/** Members filters (Members tab): reward ready, 1-2 stamps away, not back in 30 days. */
const MEMBER_FILTERS = ["all", "ready", "close", "lapsed"] as const;
const filterWhere = (filter: (typeof MEMBER_FILTERS)[number], required: number, since: Date) => {
  switch (filter) {
    case "ready":
      return gte(hubLoyaltyMember.stamps, required);
    case "close":
      return and(gte(hubLoyaltyMember.stamps, required - 2), lt(hubLoyaltyMember.stamps, required));
    case "lapsed":
      return lt(sql`coalesce(${hubLoyaltyMember.lastStampAt}, ${hubLoyaltyMember.createdAt})`, since);
    default:
      return undefined;
  }
};

/** One member as the Members tab shows them. */
const memberRow = (m: typeof hubLoyaltyMember.$inferSelect) => ({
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
  walletStatus: m.walletStatus,
  source: m.source,
  lastVisitAt: m.lastStampAt?.toISOString() ?? null,
  createdAt: m.createdAt.toISOString(),
});

export const loyaltyRouter = createTRPCRouter({
  // ─── Header: plan state for every tab ───────────────────────
  status: projectProcedure.query(async ({ ctx }) => {
    const sub = await loyaltySubscription(ctx.projectId);
    const isAdmin = isAdminUser(ctx.user);
    const limits = effectiveLimits(
      sub ? { paid: true, tier: sub.tier, limits: LOYALTY_PLANS[sub.tier].limits } : { paid: false, tier: null, limits: FREE_LOYALTY_LIMITS },
      isAdmin
    );
    const settings = await ensureLoyaltySettings(ctx.projectId);
    return {
      /** Header badge: never published = draft; the Pause switch = paused. */
      state: !settings.publishedAt ? ("draft" as const) : settings.enabled ? ("live" as const) : ("paused" as const),
      enabled: settings.enabled,
      stampsRequired: settings.stampsRequired,
      rewardText: settings.rewardText,
      scannerUrl: ctx.canEdit ? scannerUrl(ctx.projectId, settings.scannerVersion) : null,
      walletCount: await walletCount(ctx.projectId),
      isAdmin,
      subscribed: !!sub,
      /** On the free tier (no plan, not an admin). */
      free: !sub && !isAdmin,
      tier: sub?.tier ?? null,
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
      limits,
      members: await memberCount(ctx.projectId),
      locations: settings.locations.length,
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
        /** The live card's logo (Members, Share); the draft one is preview.logoUrl. */
        logoUrl: publicObjectUrl(row.logoKey ?? project?.logoKey),
        /** The draft's cover photo and poster artwork (Design tab fields + preview). */
        coverUrl: publicObjectUrl(draft.coverKey),
        posterUrl: publicObjectUrl(draft.posterKey),
        /** The live card's images (Members). */
        liveImages: { coverUrl: publicObjectUrl(row.coverKey), posterUrl: publicObjectUrl(row.posterKey) },
        reviewUrl: project ? reviewUrlFor(project) : null,
        preview: formConfig(
          draft,
          { name: project?.name ?? null, logoKey: project?.logoKey ?? null },
          { enabled: true, full: false, reviewUrl: project ? reviewUrlFor(project) : null }
        ),
        allowedDomains: row.allowedDomains,
        websiteUrl: project?.websiteUrl ?? null,
        limits: ctx.limits,
        canEdit: ctx.canEdit,
      };
    }),
    saveDraft: planWriteProcedure.input(z.object({ design: designSchema.partial() })).mutation(async ({ ctx, input }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      // Card images are set by setCardImage (cropped, in this project's folder); a draft save can only clear them.
      const ownKey = (key: string | null | undefined) => key == null || key.startsWith(`loyalty/${ctx.projectId}/`);
      if (!ownKey(input.design.coverKey) || !ownKey(input.design.posterKey) || !ownKey(input.design.logoKey)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That image isn't part of this project." });
      }
      const draft = { ...(row.draft ?? {}), ...input.design };
      await db.update(hubLoyaltySettings).set({ draft, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
      return { pending: hasPendingDraft({ ...row, draft }) };
    }),
    discardDraft: planWriteProcedure.mutation(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      await db.update(hubLoyaltySettings).set({ draft: null, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
      sweepLoyaltyImages(ctx.projectId);
    }),
    publish: planWriteProcedure.mutation(async ({ ctx }) => {
      const design = await publishLoyaltyDesign(ctx.projectId, ctx.limits);
      sweepLoyaltyImages(ctx.projectId);
      await capProjectStamps(ctx.projectId, design.stampsRequired);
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
    /** A cover photo or poster artwork straight from the browser: the raw file, cropped by setCardImage. */
    presignImage: planWriteProcedure
      .input(z.object({ filename: z.string().min(1).max(200), contentType: z.string().regex(/^image\/(png|jpe?g|webp)$/), contentLength: z.number().int().positive().max(CARD_IMAGE_MAX_BYTES) }))
      .mutation(({ ctx, input }) => presignUpload({ ...input, path: `loyalty/${ctx.projectId}/raw`, naming: "uuid-filename" })),
    /** Crop an uploaded file (key) or a photo picked from the website (url) and put it on the draft. */
    setCardImage: planWriteProcedure
      .input(
        z
          .object({ kind: z.enum(["cover", "poster"]), key: z.string().max(300).optional(), url: z.string().url().max(2000).optional() })
          .refine((v) => !!v.key !== !!v.url, "Send a file or a link.")
      )
      .mutation(async ({ ctx, input }) => {
        let source: Buffer;
        if (input.key) {
          if (!input.key.startsWith(`loyalty/${ctx.projectId}/raw/`)) throw new TRPCError({ code: "BAD_REQUEST", message: "That image isn't part of this project." });
          source = await takeRawUpload(input.key);
        } else {
          // Only photos the scan itself found on the project's website, never an arbitrary link.
          const project = await loyaltyProject(ctx.projectId);
          const found = await siteImages(project?.websiteUrl ?? null);
          if (!found.includes(input.url!)) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a photo from the list." });
          source = await fetchRemoteImage(input.url!);
        }
        const key = await saveCardImage({ projectId: ctx.projectId, kind: input.kind, source });
        const row = await ensureLoyaltySettings(ctx.projectId);
        const draft = { ...(row.draft ?? {}), [input.kind === "cover" ? "coverKey" : "posterKey"]: key };
        await db.update(hubLoyaltySettings).set({ draft, updatedAt: new Date() }).where(eq(hubLoyaltySettings.id, row.id));
        sweepLoyaltyImages(ctx.projectId);
        return { key, url: publicObjectUrl(key)! };
      }),
    /** Photos found on the project's website, for "Pick from your website". */
    siteImages: planWriteProcedure.query(async ({ ctx }) => {
      const project = await loyaltyProject(ctx.projectId);
      return { websiteUrl: project?.websiteUrl ?? null, images: await siteImages(project?.websiteUrl ?? null) };
    }),
  }),

  // ─── Members tab ────────────────────────────────────────────
  members: createTRPCRouter({
    list: planProcedure
      .input(
        z.object({
          search: z.string().trim().max(100).optional(),
          filter: z.enum(MEMBER_FILTERS).default("all"),
          page: z.number().int().min(0).max(1000).default(0),
        })
      )
      .query(async ({ ctx, input }) => {
        const PAGE = 50;
        const settings = await ensureLoyaltySettings(ctx.projectId);
        const required = settings.stampsRequired;
        const since = new Date(Date.now() - 30 * DAY_MS);
        const q = input.search ? `%${input.search.replace(/[%_]/g, "")}%` : null;
        const base = and(
          eq(hubLoyaltyMember.projectId, ctx.projectId),
          q ? or(ilike(hubLoyaltyMember.name, q), ilike(hubLoyaltyMember.email, q), ilike(hubLoyaltyMember.phone, q), ilike(hubLoyaltyMember.serial, q)) : undefined
        );
        const where = and(base, filterWhere(input.filter, required, since));
        const rows = await db
          .select()
          .from(hubLoyaltyMember)
          .where(where)
          .orderBy(desc(sql`coalesce(${hubLoyaltyMember.lastStampAt}, ${hubLoyaltyMember.createdAt})`))
          .limit(PAGE + 1)
          .offset(input.page * PAGE);
        // Filter counts follow the search, so the chips match the list.
        const [counts] = await db
          .select({
            all: count(),
            ready: sql<number>`count(*) filter (where ${hubLoyaltyMember.stamps} >= ${required})`.mapWith(Number),
            close: sql<number>`count(*) filter (where ${hubLoyaltyMember.stamps} >= ${required - 2} and ${hubLoyaltyMember.stamps} < ${required})`.mapWith(Number),
            lapsed: sql<number>`count(*) filter (where coalesce(${hubLoyaltyMember.lastStampAt}, ${hubLoyaltyMember.createdAt}) < ${since})`.mapWith(Number),
          })
          .from(hubLoyaltyMember)
          .where(base);
        const [totals] = await db
          .select({
            members: count(),
            readyNow: sql<number>`count(*) filter (where ${hubLoyaltyMember.stamps} >= ${required})`.mapWith(Number),
          })
          .from(hubLoyaltyMember)
          .where(eq(hubLoyaltyMember.projectId, ctx.projectId));
        const [stats] = await db
          .select({
            stamps: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'stamp' and ${hubLoyaltyEvent.id} not in (select undone_id from hub_loyalty_event where undone_id is not null))`.mapWith(Number),
            redeems: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'redeem' and ${hubLoyaltyEvent.id} not in (select undone_id from hub_loyalty_event where undone_id is not null))`.mapWith(Number),
            joins: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'join')`.mapWith(Number),
          })
          .from(hubLoyaltyEvent)
          .where(and(eq(hubLoyaltyEvent.projectId, ctx.projectId), gte(hubLoyaltyEvent.createdAt, since)));
        return {
          required,
          total: totals?.members ?? 0,
          readyNow: totals?.readyNow ?? 0,
          counts: { all: counts?.all ?? 0, ready: counts?.ready ?? 0, close: counts?.close ?? 0, lapsed: counts?.lapsed ?? 0 },
          last30: { stamps: stats?.stamps ?? 0, redeems: stats?.redeems ?? 0, joins: stats?.joins ?? 0 },
          hasMore: rows.length > PAGE,
          rows: rows.slice(0, PAGE).map(memberRow),
        };
      }),
    detail: planProcedure.input(z.object({ memberId: z.string().uuid() })).query(async ({ ctx, input }) => {
      const member = await memberById(ctx.projectId, input.memberId);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This member doesn't exist anymore." });
      return { member: memberRow(member), activity: await memberActivity(member.id) };
    }),
    act: planWriteProcedure
      .input(z.object({ memberId: z.string().uuid(), action: z.enum(["stamp", "redeem", "undo"]) }))
      .mutation(async ({ ctx, input }) => {
        const member = await memberById(ctx.projectId, input.memberId);
        if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This member doesn't exist anymore." });
        const design = publishedDesign(await ensureLoyaltySettings(ctx.projectId));
        const actor: Actor = { source: "hub", actorUserId: ctx.user.id };
        const result =
          input.action === "stamp"
            ? await stampMember(member, design, actor)
            : input.action === "redeem"
              ? await redeemMember(member, design, actor)
              : await undoLast(member, design, actor);
        if (!result.ok) throw new TRPCError({ code: "CONFLICT", message: result.message });
        if (input.action !== "undo") {
          capture({
            distinctId: ctx.user.id,
            event: input.action === "stamp" ? "loyalty_stamp_added" : "loyalty_reward_redeemed",
            properties: { project_id: ctx.projectId, via: "hub" },
          });
        }
        return memberRow(result.member);
      }),
    update: planWriteProcedure
      .input(z.object({ memberId: z.string().uuid(), name: z.string().trim().min(1).max(80), phone: z.string().trim().max(40).nullable() }))
      .mutation(async ({ ctx, input }) => {
        const member = await memberById(ctx.projectId, input.memberId);
        if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This member doesn't exist anymore." });
        const row = await updateMember(member, { name: input.name, phone: input.phone });
        return row ? memberRow(row) : null;
      }),
    delete: planWriteProcedure.input(z.object({ memberId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const member = await memberById(ctx.projectId, input.memberId);
      if (member) await deleteMember(member);
    }),
  }),

  // ─── Messages tab (Pro and up) ──────────────────────────────
  messages: createTRPCRouter({
    list: planProcedure.query(async ({ ctx }) => {
      const [rows, next, inWallet] = await Promise.all([listMessages(ctx.projectId), nextMessageAt(ctx.projectId), walletCount(ctx.projectId)]);
      const admin = isAdminUser(ctx.user);
      return {
        allowed: ctx.limits.messages || admin,
        /** Admins skip the one-a-day limit (testing). */
        admin,
        walletCount: inWallet,
        nextAt: admin ? null : (next?.toISOString() ?? null),
        rows: rows.map((r) => ({ id: r.id, body: r.body, recipients: r.recipients, sentAt: r.sentAt.toISOString() })),
      };
    }),
    send: planWriteProcedure.input(z.object({ body: z.string().trim().min(1).max(MESSAGE_MAX) })).mutation(async ({ ctx, input }) => {
      if (!ctx.limits.messages && !isAdminUser(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Wallet messages come with the Pro and Business plans." });
      // Admins (account role, not project role) can always send: that's how the agency tests it.
      const result = await sendMessage(ctx.projectId, input.body, ctx.user.id, isAdminUser(ctx.user));
      if (!result.ok) throw new TRPCError({ code: "CONFLICT", message: result.message });
      capture({ distinctId: ctx.user.id, event: "loyalty_message_sent", properties: { project_id: ctx.projectId, recipients: result.recipients } });
      return result;
    }),
  }),

  // ─── Design tab: "Near your shop" address search ────────────
  places: createTRPCRouter({
    search: planWriteProcedure.input(z.object({ query: z.string().trim().min(3).max(200) })).query(async ({ input }) => {
      await rateLimit(30, 60_000, "loyalty-places");
      const { places } = await searchPlacesLite(input.query);
      return places
        .filter((p) => p.location?.latitude != null && p.location?.longitude != null)
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          label: p.displayName?.text ?? p.formattedAddress ?? "",
          address: p.formattedAddress ?? "",
          lat: p.location!.latitude!,
          lng: p.location!.longitude!,
        }));
    }),
  }),

  // ─── Share tab ──────────────────────────────────────────────
  links: createTRPCRouter({
    get: planProcedure.query(async ({ ctx }) => {
      const row = await ensureLoyaltySettings(ctx.projectId);
      return {
        joinUrl: joinUrl(await loyaltySlug(ctx.projectId)),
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
    if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "This card doesn't exist anymore." });
    const design = publishedDesign(settings);
    return {
      slug: project.slug,
      form: formConfig(design, { name: project?.name ?? null, logoKey: project?.logoKey ?? null }, { enabled: settings.enabled, full: false }),
      member: {
        name: member.name,
        stamps: member.stamps,
        rewardsRedeemed: member.rewardsRedeemed,
        serial: member.serial,
        full: member.stamps >= design.stampsRequired,
        walletStatus: member.walletStatus,
      },
      latestMessage: settings.latestMessage,
      theme: design.theme,
      phone: project?.phone ?? null,
      address: project?.address ?? null,
      reviewUrl: project ? reviewUrlFor(project) : null,
      appleUrl: isAppleWalletConfigured() ? applePassUrl(member.id) : null,
      googleUrl: isGoogleWalletConfigured() ? googleSaveUrl(member.id) : null,
      cardUrl: cardUrl(member.id, project.slug),
    };
  }),

  // ─── Public: the staff scanner (signed link, no login) ──────
  scan: createTRPCRouter({
    open: baseProcedure.input(staffInput).query(async ({ input }) => {
      await scanLimit();
      const s = await staffContext(input.staffToken);
      return {
        businessName: s.businessName,
        required: s.design.stampsRequired,
        rewardText: s.design.rewardText,
        cardColor: s.design.cardColor,
        accent: s.design.accent,
        stampIcon: s.design.stampIcon,
        cardStyle: s.design.cardStyle,
        coverUrl: publicObjectUrl(s.design.coverKey),
        theme: s.design.theme,
        logoUrl: publicObjectUrl(s.design.logoKey ?? s.logoKey),
      };
    }),
    lookup: baseProcedure.input(staffInput.extend({ serial: z.string().trim().min(4).max(40) })).mutation(async ({ input }) => {
      await scanLimit();
      const s = await staffContext(input.staffToken);
      const member = await memberBySerial(s.projectId, input.serial);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "No card with that code here." });
      return scanView(member, s.design, SCANNER);
    }),
    act: baseProcedure
      .input(staffInput.extend({ memberId: z.string().uuid(), action: z.enum(["stamp", "redeem", "undo"]) }))
      .mutation(async ({ input }) => {
        await scanLimit();
        const s = await staffContext(input.staffToken);
        const member = await memberById(s.projectId, input.memberId);
        if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This card doesn't exist anymore." });
        const result =
          input.action === "stamp"
            ? await stampMember(member, s.design, SCANNER)
            : input.action === "redeem"
              ? await redeemMember(member, s.design, SCANNER)
              : await undoLast(member, s.design, SCANNER);
        if (!result.ok) throw new TRPCError({ code: "CONFLICT", message: result.message });
        if (input.action !== "undo") {
          capture({
            distinctId: `loyalty:${s.projectId}`,
            anonymous: true,
            event: input.action === "stamp" ? "loyalty_stamp_added" : "loyalty_reward_redeemed",
            properties: { project_id: s.projectId, via: "scanner" },
          });
        }
        return scanView(result.member, s.design, SCANNER);
      }),
  }),
});
