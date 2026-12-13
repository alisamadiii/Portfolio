import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyClient, hubLoyaltyMember, hubLoyaltySettings, hubProject, type CollaboratorRole } from "@workspace/drizzle/schema";
import { urls } from "@workspace/ui/lib/company";

import { authenticatedProcedure, collaboratorProcedure, createTRPCRouter } from "../init";
import { isAdminUser } from "../lib/authz-shared";
import { accessibleProjectsWhere } from "../lib/cms/accessible-projects";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import { resolveProjectRole } from "../lib/cms/project-access";
import { isAppleWalletConfigured } from "../lib/loyalty/apple-pass";
import { effectiveLimits, joinLoyalty, memberById, memberBySerial, scanView, updateMember, type Actor, type MemberRow } from "../lib/loyalty/members";
import { ensureLoyaltySettings, loyaltyEntitlement, loyaltyProject, loyaltySlug, loyaltySubscription, memberCount, publishedDesign, type LoyaltySettingsRow } from "../lib/loyalty/settings";
import { DEFAULT_LOYALTY_DESIGN } from "../lib/loyalty/shared";
import { applePassUrl, cardUrl, joinUrl } from "../lib/loyalty/token";
import { googleRating, todayCounts } from "../lib/owner-app";
import { hostOf, shortName, startOfDayIn } from "../lib/owner-app-shared";
import { getEntitlement, getEntitlements } from "../lib/payment/entitlements";
import { getProjectBusiness } from "../lib/project-business";
import { googleMapsUrl, reviewTargetUrl } from "../lib/project-business-shared";
import { publicObjectUrl } from "../lib/r2";
import { rateLimit } from "../middleware/rate-limit";
import { checkWebsiteStatus, normalizeDomain } from "./stripe/websites";

// Owner app (iOS, apps/client-hub-ios): the few reads the native app needs
// that the hub routers don't shape, plus the staff "Add member" write. The
// app calls loyalty.members.list / detail / act directly for everything else.
// Same access rule as the loyalty router: any project role reads, full access
// writes. Bearer sessions come from Better Auth's bearer plugin.

const HUB_URL = urls.cms.replace(/\/$/, "");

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
    return next({ ctx: { ...ctx, user: ctx.session.user, role, canEdit, projectId: input.projectId } });
  });

const writeProcedure = projectProcedure.use(async ({ next, ctx }) => {
  if (!ctx.canEdit) throw new TRPCError({ code: "FORBIDDEN", message: "Only full-access members can change Loyalty." });
  return next({ ctx });
});

type LoyaltyState = "draft" | "live" | "paused";
/** draft = never published (the app shows the intro screen); then the pause switch. */
const loyaltyState = (row: Pick<LoyaltySettingsRow, "publishedAt" | "enabled"> | undefined): LoyaltyState =>
  !row || !row.publishedAt ? "draft" : row.enabled ? "live" : "paused";

// A member matched by join session who was created longer ago than this already had a card.
const JOIN_SESSION_NEW_MS = 2 * 60 * 1000;

const HUB_ACTOR = (userId: string): Actor => ({ source: "hub", actorUserId: userId });

/** A member as the scanner and Add member screens show it. */
const appMember = async (member: MemberRow, settings: LoyaltySettingsRow, actor: Actor) => ({
  ...(await scanView(member, publishedDesign(settings), actor)),
  email: member.email,
  phone: member.phone,
  serial: member.serial,
  walletStatus: member.walletStatus,
  createdAt: member.createdAt.toISOString(),
});

export const ownerAppRouter = createTRPCRouter({
  // ─── Launch: every project the user can open, with plan + loyalty state ───
  projects: collaboratorProcedure.query(async ({ ctx }) => {
    const rows = await db
      .select({
        id: hubProject.id,
        name: hubProject.name,
        websiteUrl: hubProject.websiteUrl,
        logoKey: hubProject.logoKey,
        githubConnectedUserId: hubProject.githubConnectedUserId,
        updatedAt: hubProject.githubUpdatedAt,
      })
      .from(hubProject)
      .where(accessibleProjectsWhere(ctx))
      .orderBy(desc(hubProject.githubUpdatedAt));
    const ids = rows.map((r) => r.id);
    const userId = ctx.session.user.id;
    const [agencyOwned, entitlements, settings, subs] = await Promise.all([
      db.select({ projectId: agencyClient.projectId }).from(agencyClient).where(eq(agencyClient.userId, userId)),
      getEntitlements(ids),
      ids.length ? db.select().from(hubLoyaltySettings).where(inArray(hubLoyaltySettings.projectId, ids)) : Promise.resolve([]),
      Promise.all(ids.map((id) => loyaltySubscription(id))),
    ]);
    const owned = new Set(agencyOwned.map((r) => r.projectId));
    const settingsById = new Map(settings.map((s) => [s.projectId, s]));
    const entitlementById = new Map(entitlements.map((e) => [e.projectId, e]));
    const subById = new Map(ids.map((id, i) => [id, subs[i]]));
    return {
      user: {
        id: userId,
        name: ctx.session.user.name,
        email: ctx.session.user.email,
        isAdmin: ctx.isAdmin,
      },
      projects: rows.map((row) => {
        const owner = row.githubConnectedUserId === userId || owned.has(row.id);
        const role: CollaboratorRole =
          ctx.isAdmin || owner ? "full-access" : (ctx.collaborations?.find((c) => c.projectId === row.id)?.role ?? "view-only");
        const entitlement = entitlementById.get(row.id);
        const s = settingsById.get(row.id);
        return {
          id: row.id,
          name: row.name?.trim() || hostOf(row.websiteUrl) || "Your website",
          shortName: shortName(row.name?.trim() || hostOf(row.websiteUrl)),
          domain: hostOf(row.websiteUrl),
          websiteUrl: row.websiteUrl ?? null,
          logoUrl: publicObjectUrl(row.logoKey),
          plan: { key: entitlement?.plan ?? "website:free", label: entitlement?.label ?? "Free" },
          role,
          canEdit: role === "full-access",
          loyalty: {
            state: loyaltyState(s),
            tier: subById.get(row.id)?.tier ?? null,
            stampsRequired: s?.stampsRequired ?? DEFAULT_LOYALTY_DESIGN.stampsRequired,
            rewardText: s?.rewardText ?? DEFAULT_LOYALTY_DESIGN.rewardText,
          },
        };
      }),
    };
  }),

  // ─── Business tab ─────────────────────────────────────────────
  business: projectProcedure.query(async ({ ctx }) => {
    const business = await getProjectBusiness(ctx.projectId);
    if (!business) throw new TRPCError({ code: "NOT_FOUND" });
    const domain = business.websiteUrl ? normalizeDomain(business.websiteUrl) : null;
    const [entitlement, website, google] = await Promise.all([
      getEntitlement(ctx.projectId),
      domain ? checkWebsiteStatus(domain) : Promise.resolve(null),
      googleRating(business.googlePlaceId),
    ]);
    return {
      name: business.name?.trim() || domain || "Your website",
      phone: business.phone,
      address: business.address,
      hours: business.hours,
      websiteUrl: business.websiteUrl,
      logoUrl: publicObjectUrl(business.logoKey),
      googlePlaceId: business.googlePlaceId,
      reviewUrl: reviewTargetUrl(business),
      mapsUrl: business.googlePlaceId ? googleMapsUrl(business.googlePlaceId) : null,
      hubUrl: HUB_URL,
      plan: { key: entitlement.plan, label: entitlement.label },
      website: website && domain ? { domain, up: website.up, httpStatus: website.httpStatus, checkedAt: website.checkedAt } : null,
      google,
      canEdit: ctx.canEdit,
    };
  }),

  loyalty: createTRPCRouter({
    // ─── Loyalty tab header: design, plan, today's numbers ───────
    overview: projectProcedure.input(z.object({ tz: z.string().max(64).optional() })).query(async ({ ctx, input }) => {
      const [settings, project, entitlement] = await Promise.all([
        ensureLoyaltySettings(ctx.projectId),
        loyaltyProject(ctx.projectId),
        loyaltyEntitlement(ctx.projectId),
      ]);
      const design = publishedDesign(settings);
      const isAdmin = isAdminUser(ctx.user);
      const [members, today] = await Promise.all([memberCount(ctx.projectId), todayCounts(ctx.projectId, startOfDayIn(input.tz))]);
      const businessName = project?.name?.trim() || "Our shop";
      return {
        state: loyaltyState(settings),
        enabled: settings.enabled,
        design: {
          cardName: design.cardName.trim() || businessName,
          stampsRequired: design.stampsRequired,
          rewardText: design.rewardText,
          cardColor: design.cardColor,
          accent: design.accent,
          stampIcon: design.stampIcon,
          cardStyle: design.cardStyle,
          coverUrl: publicObjectUrl(design.coverKey),
          posterUrl: publicObjectUrl(design.posterKey),
          logoUrl: publicObjectUrl(design.logoKey ?? project?.logoKey),
          businessName,
        },
        tier: entitlement.tier,
        free: !entitlement.paid,
        isAdmin,
        limits: effectiveLimits(entitlement, isAdmin),
        members,
        joinUrl: joinUrl(project?.slug ?? (await loyaltySlug(ctx.projectId))),
        plansUrl: `${HUB_URL}/loyalty/plan`,
        designUrl: `${HUB_URL}/loyalty/design`,
        today,
        canEdit: ctx.canEdit,
      };
    }),

    // ─── Scanner / typed code ────────────────────────────────────
    lookup: projectProcedure.input(z.object({ serial: z.string().trim().min(4).max(40) })).query(async ({ ctx, input }) => {
      await rateLimit(120, 60_000, "owner-app-lookup");
      const member = await memberBySerial(ctx.projectId, input.serial);
      if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "No card with that code here." });
      return appMember(member, await ensureLoyaltySettings(ctx.projectId), HUB_ACTOR(ctx.user.id));
    }),

    // ─── Join QR screen: who joined since the last poll ──────────
    // With `session` (the ?s= the app put in its QR) only the customer who
    // scanned THAT code comes back, new or already a member (`existed`).
    // Without it (older builds): everyone who joined since `since`.
    signups: projectProcedure
      .input(z.object({ since: z.string().datetime({ offset: true }), session: z.string().uuid().optional() }))
      .query(async ({ ctx, input }) => {
        const now = new Date();
        const rows = await db
          .select({ id: hubLoyaltyMember.id, name: hubLoyaltyMember.name, stamps: hubLoyaltyMember.stamps, createdAt: hubLoyaltyMember.createdAt })
          .from(hubLoyaltyMember)
          .where(
            and(
              eq(hubLoyaltyMember.projectId, ctx.projectId),
              input.session ? eq(hubLoyaltyMember.joinSession, input.session) : gt(hubLoyaltyMember.createdAt, new Date(input.since))
            )
          )
          .orderBy(asc(hubLoyaltyMember.createdAt))
          .limit(5);
        return {
          now: now.toISOString(),
          rows: rows.map((r) => ({
            ...r,
            createdAt: r.createdAt.toISOString(),
            existed: !!input.session && now.getTime() - r.createdAt.getTime() > JOIN_SESSION_NEW_MS,
          })),
        };
      }),

    // ─── Staff signs a customer up at the counter ────────────────
    addMember: writeProcedure
      .input(
        z.object({
          name: z.string().trim().min(1).max(80),
          email: z.string().trim().email().max(200),
          phone: z.string().trim().max(40).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const result = await joinLoyalty(ctx.projectId, { name: input.name, email: input.email, phone: input.phone ?? null, source: "hub" });
        if (result.status === "full") throw new TRPCError({ code: "CONFLICT", message: "The card is full for this plan. Upgrade it in the Hub." });
        if (result.status === "off") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The loyalty card is turned off. Turn it on in the Hub." });
        const settings = await ensureLoyaltySettings(ctx.projectId);
        let member = await db.query.hubLoyaltyMember.findFirst({
          where: and(eq(hubLoyaltyMember.projectId, ctx.projectId), sql`lower(${hubLoyaltyMember.email}) = ${input.email.toLowerCase()}`),
        });
        if (!member) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The member was not saved. Try again." });
        // The form drops the phone when the design hides that field; staff typed it on purpose.
        if (result.status === "joined" && input.phone && !member.phone) member = (await updateMember(member, { phone: input.phone })) ?? member;
        return {
          existed: result.status === "exists",
          member: await appMember(member, settings, HUB_ACTOR(ctx.user.id)),
          cardUrl: cardUrl(member.id, await loyaltySlug(ctx.projectId)),
          applePassUrl: isAppleWalletConfigured() ? applePassUrl(member.id) : null,
        };
      }),
  }),
});
