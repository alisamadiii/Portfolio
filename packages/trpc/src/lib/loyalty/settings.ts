import "server-only";

import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubLoyaltyMember,
  hubLoyaltySettings,
  hubProject,
  subscriptions,
  type LoyaltyDesign,
} from "@workspace/drizzle/schema";

import { publicObjectUrl } from "../r2";
import { sweepCardImages } from "./card-images";
import { isGoogleWalletConfigured } from "./google-wallet";
import { LIVE_STATUSES } from "../payment/plans";
import { FREE_LOYALTY_LIMITS, LOYALTY_PLANS, loyaltyTierForLookupKey, isLoyaltyTier, type LoyaltyLimits, type LoyaltyTier } from "./plans";
import { DEFAULT_LOYALTY_DESIGN, LOYALTY_DESIGN_KEYS, defaultHeading, defaultSubheading, type LoyaltyFormConfig } from "./shared";

export type LoyaltySettingsRow = typeof hubLoyaltySettings.$inferSelect;

/** The project's settings row, created with defaults on first use. */
export async function ensureLoyaltySettings(projectId: string): Promise<LoyaltySettingsRow> {
  const existing = await db.query.hubLoyaltySettings.findFirst({ where: eq(hubLoyaltySettings.projectId, projectId) });
  if (existing) return existing;
  const [row] = await db
    .insert(hubLoyaltySettings)
    .values({ projectId })
    .onConflictDoNothing({ target: hubLoyaltySettings.projectId })
    .returning();
  if (row) return row;
  return (await db.query.hubLoyaltySettings.findFirst({ where: eq(hubLoyaltySettings.projectId, projectId) }))!;
}

/** The published design (the columns). */
export const publishedDesign = (row: LoyaltySettingsRow): LoyaltyDesign =>
  Object.fromEntries(LOYALTY_DESIGN_KEYS.map((k) => [k, row[k]])) as LoyaltyDesign;

/** Published design with the unpublished edits on top. */
export const draftDesign = (row: LoyaltySettingsRow): LoyaltyDesign => {
  const merged = { ...DEFAULT_LOYALTY_DESIGN, ...publishedDesign(row), ...(row.draft ?? {}) };
  // Old drafts can hold keys that no longer exist (poweredBy): keep the known ones.
  return Object.fromEntries(LOYALTY_DESIGN_KEYS.map((k) => [k, merged[k]])) as LoyaltyDesign;
};

export const hasPendingDraft = (row: LoyaltySettingsRow) => {
  if (!row.draft) return false;
  const live = publishedDesign(row);
  return LOYALTY_DESIGN_KEYS.some((k) => k in row.draft! && JSON.stringify(row.draft![k]) !== JSON.stringify(live[k]));
};

/** Drop the cover / poster crops that neither the published design nor the draft uses. Never blocks. */
export function sweepLoyaltyImages(projectId: string) {
  void (async () => {
    const row = await db.query.hubLoyaltySettings.findFirst({ where: eq(hubLoyaltySettings.projectId, projectId) });
    if (row) await sweepCardImages(projectId, [row.coverKey, row.posterKey, row.draft?.coverKey, row.draft?.posterKey]);
  })().catch((e) => console.error("[loyalty] card image sweep failed", projectId, e));
}

/** Copy the draft onto the published columns. Locations are capped to the plan. */
export async function publishLoyaltyDesign(projectId: string, limits: LoyaltyLimits) {
  const row = await ensureLoyaltySettings(projectId);
  const design = draftDesign(row);
  if (design.cardStyle === "poster" && !design.posterKey) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Add poster artwork before you publish the Poster style." });
  }
  design.locations = design.locations.slice(0, limits.locations);
  const now = new Date();
  await db
    .update(hubLoyaltySettings)
    .set({ ...design, draft: null, publishedAt: now, updatedAt: now })
    .where(eq(hubLoyaltySettings.id, row.id));
  return design;
}

export type LoyaltyProject = {
  id: string;
  /** hub_project.slug: the public pages live at /<slug>. */
  slug: string;
  name: string | null;
  websiteUrl: string | null;
  origins: string[] | null;
  logoKey: string | null;
  googleReviewUrl: string | null;
  googlePlaceId: string | null;
  phone: string | null;
  address: string | null;
  hours: string | null;
};

export const loyaltyProject = (projectId: string) =>
  db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { id: true, slug: true, name: true, websiteUrl: true, origins: true, logoKey: true, googleReviewUrl: true, googlePlaceId: true, phone: true, address: true, hours: true },
  }) as Promise<LoyaltyProject | undefined>;

/** The project's URL name, for joinUrl / cardUrl where no project row is at hand. */
export const loyaltySlug = async (projectId: string) => {
  const row = await db.query.hubProject.findFirst({ where: eq(hubProject.id, projectId), columns: { slug: true } });
  if (!row) throw new Error(`loyalty: project ${projectId} not found`);
  return row.slug;
};

export const memberCount = async (projectId: string) => {
  const [row] = await db.select({ n: count() }).from(hubLoyaltyMember).where(eq(hubLoyaltyMember.projectId, projectId));
  return row?.n ?? 0;
};

/** What the form shows. `design` is the published one for visitors, the draft for the hub preview. */
export const formConfig = (
  design: LoyaltyDesign,
  project: Pick<LoyaltyProject, "name" | "logoKey">,
  state: { enabled: boolean; full: boolean; reviewUrl?: string | null }
): LoyaltyFormConfig => {
  const businessName = project.name?.trim() || "Our shop";
  const googleWallet = isGoogleWalletConfigured();
  return {
    enabled: state.enabled,
    full: state.full,
    businessName,
    logoUrl: publicObjectUrl(design.logoKey ?? project.logoKey),
    accent: design.accent,
    theme: design.theme,
    heading: design.heading.trim() || defaultHeading(project.name),
    subheading: design.subheading.trim() || defaultSubheading(design, googleWallet),
    buttonLabel: design.buttonLabel.trim() || DEFAULT_LOYALTY_DESIGN.buttonLabel,
    showPhone: design.showPhone,
    showBirthday: design.showBirthday,
    googleWallet,
    reviewUrl: state.reviewUrl ?? null,
    card: {
      name: design.cardName.trim() || businessName,
      color: design.cardColor,
      stampsRequired: design.stampsRequired,
      rewardText: design.rewardText,
      stampIcon: design.stampIcon,
      style: design.cardStyle,
      coverUrl: publicObjectUrl(design.coverKey),
      posterUrl: publicObjectUrl(design.posterKey),
    },
  };
};

// ─── Subscription (its own Stripe product, metadata.loyaltyProjectId) ───

const metaLoyaltyProject = sql<string>`${subscriptions.metadata} ->> 'loyaltyProjectId'`;

export type LoyaltySubscription = {
  id: string;
  tier: LoyaltyTier;
  status: string;
  priceId: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  stripeCustomerId: string | null;
};

/** The project's live Loyalty subscription, or null. */
export async function loyaltySubscription(projectId: string): Promise<LoyaltySubscription | null> {
  const rows = await db
    .select({
      id: subscriptions.id,
      status: subscriptions.status,
      priceId: subscriptions.priceId,
      cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      stripeCustomerId: subscriptions.stripeCustomerId,
      metaPlan: sql<string | null>`${subscriptions.metadata} ->> 'plan'`,
      lookupKey: sql<string | null>`${subscriptions.metadata} ->> 'lookupKey'`,
    })
    .from(subscriptions)
    .where(and(eq(metaLoyaltyProject, projectId), inArray(subscriptions.status, [...LIVE_STATUSES])))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const tier = isLoyaltyTier(row.metaPlan) ? row.metaPlan : (loyaltyTierForLookupKey(row.lookupKey) ?? "basic");
  return {
    id: row.id,
    tier,
    status: row.status,
    priceId: row.priceId,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd ?? false,
    currentPeriodEnd: row.currentPeriodEnd ?? null,
    stripeCustomerId: row.stripeCustomerId ?? null,
  };
}

/** `paid` = a live Loyalty plan; without one the project is on the free tier (FREE_LOYALTY_LIMITS). */
export type LoyaltyEntitlement = { paid: boolean; tier: LoyaltyTier | null; limits: LoyaltyLimits };

/** Plan + limits. No admin bypass here: callers with a signed-in user add it. */
export async function loyaltyEntitlement(projectId: string): Promise<LoyaltyEntitlement> {
  const sub = await loyaltySubscription(projectId);
  if (!sub) return { paid: false, tier: null, limits: FREE_LOYALTY_LIMITS };
  return { paid: true, tier: sub.tier, limits: LOYALTY_PLANS[sub.tier].limits };
}
