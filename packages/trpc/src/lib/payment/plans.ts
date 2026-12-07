// ─── Plans: the one file for products, tiers, prices and features ─────
// Stripe only bills. What each plan unlocks lives here: a subscription's
// price id maps to a tier, and the tier lists the features (and limits) the
// project gets. A project with no live subscription is on website/free.
//
// Server gates (requireFeature) and the hub's usePlans hook both read this
// file, so moving a feature between tiers is a one-line change.
// Keep it client-safe: constants, types and pure helpers only.

import type { subscriptions } from "@workspace/drizzle/schema";

// Production when the Node process runs in production mode (next build/start,
// or the Coolify container), NOT Vercel-specific, so self-hosting picks the
// live Stripe prices instead of silently falling back to sandbox.
const IS_PROD = process.env.NODE_ENV === "production";
// Both modes' ids per resolved price, so a DB mirror synced from the other
// Stripe mode (e.g. live rows in the testing DB) still matches.
const PRICE_PAIRS = new Map<string, readonly [string, string]>();
const price = (live: string, sandbox: string) => {
  const id = IS_PROD ? live : sandbox;
  PRICE_PAIRS.set(id, [live, sandbox]);
  return id;
};

/** A resolved price id plus its other-mode twin (live ⇄ sandbox). */
export const priceIdVariants = (id: string): readonly string[] =>
  PRICE_PAIRS.get(id) ?? [id];

// ─── Features ───────────────────────────────────────────────────

export const FEATURES = {
  emails: "Emails",
  analytics: "Analytics",
  speed: "Speed",
  "ai-chat": "AI chat",
  leads: "Leads",
  ads: "Google Ads reports",
} as const;

export type Feature = keyof typeof FEATURES;

/** Numeric caps per tier. null = unlimited. */
export type Limits = {
  /** Google Ads campaigns we run for the client. */
  adCampaigns: number | null;
  /** Monthly ad spend (USD) the tier covers. */
  adSpendCap: number | null;
  /** Website chat widget: new conversations per UTC day (hub Test chat never counts). */
  chatConversationsPerDay: number | null;
  /** AI canvas edits (one chat message = one edit) per UTC day. Edits made from
   *  the client's own Claude/ChatGPT over MCP are never counted. */
  websiteEditsPerDay: number | null;
  /** AI canvas edits per UTC calendar month. */
  websiteEditsPerMonth: number | null;
};

const NO_LIMITS: Limits = {
  adCampaigns: null,
  adSpendCap: null,
  chatConversationsPerDay: null,
  websiteEditsPerDay: null,
  websiteEditsPerMonth: null,
};

type TierDef = {
  label: string;
  /** Shown in UI next to the label; null for free. */
  priceLabel: string | null;
  /**
   * Stripe prices. `recurring` is the subscription price that identifies the
   * tier; `setup` is a one-time fee on the first invoice. null = not sold
   * (free, or not launched yet). An empty string = id not created in this
   * Stripe mode yet (run the seed script).
   */
  prices: { recurring: string; setup?: string } | null;
  /** Retired recurring prices that existing subscribers may still bill on;
   *  they map to this tier too. */
  legacyRecurring?: readonly string[];
  features: readonly Feature[];
  limits?: Partial<Limits>;
};

/**
 * Chat + AI-edit caps for the $25 Website plan and admin-built Custom plans
 * (Ali, 2026-12-07). Worst case ≈ $11/mo of model spend.
 */
const WEBSITE_USAGE_LIMITS = {
  chatConversationsPerDay: 100,
  websiteEditsPerDay: 15,
  websiteEditsPerMonth: 60,
} as const satisfies Partial<Limits>;

const WEBSITE_PAID_FEATURES = [
  "analytics",
  "speed",
  "ai-chat",
] as const satisfies readonly Feature[];

// ─── Catalog ────────────────────────────────────────────────────

export const PLANS = {
  website: {
    label: "Website",
    tiers: {
      free: {
        label: "Free",
        priceLabel: null,
        prices: null,
        features: ["analytics", "speed"],
      },
      paid: {
        label: "Website plan",
        priceLabel: "$25/mo",
        // "Website Management" product, $25/mo
        prices: {
          recurring: price(
            "price_1UWD3rEhKQbL1BLmxW6K00PL",
            "price_1UWCvOEhKQbL1BLmIFadya35"
          ),
        },
        // The original $100/mo price (live, sandbox).
        legacyRecurring: [
          "price_1UMr7QEhKQbL1BLm2o3DHJ1P",
          "price_1UMoKjEhKQbL1BLm0xZuUQiw",
        ],
        // Every monthly subscription unlocks every app (Ali, 2026-11-15).
        features: [...WEBSITE_PAID_FEATURES, "emails", "leads", "ads"],
        // Spam/cost guard sized for $25/mo (Ali, 2026-12-07): worst case ≈ $11
        // of model spend, a typical client uses ≈ $1.50. A higher tier is a
        // new tier object here with its own prices + limits.
        limits: WEBSITE_USAGE_LIMITS,
      },
    },
  },
  agency: {
    label: "Agency",
    tiers: {
      launch: {
        label: "Launch",
        priceLabel: "$1,200/mo + $300 setup",
        // scripts/seed-agency-launch.mts
        prices: {
          recurring: price(
            "price_1UUBAFEhKQbL1BLmlSe2sisf",
            "price_1UTKyOEhKQbL1BLmeqzyho6l"
          ),
          setup: price(
            "price_1UUBAGEhKQbL1BLm3qrm1zXz",
            "price_1UTKyPEhKQbL1BLmoPB4xRAO"
          ),
        },
        features: [...WEBSITE_PAID_FEATURES, "emails", "leads", "ads"],
        limits: { adCampaigns: 1, adSpendCap: 3000 },
      },
      // Admin-built client plan (project_offer): custom monthly price per
      // client, sold through a Stripe Payment Link. Unlocks everything; the
      // subscription names this tier in metadata.plan.
      custom: {
        label: "Custom plan",
        priceLabel: null,
        prices: null,
        features: [...WEBSITE_PAID_FEATURES, "emails", "leads", "ads"],
        limits: WEBSITE_USAGE_LIMITS,
      },
      growth: {
        label: "Growth",
        priceLabel: "Coming soon",
        prices: null,
        features: [...WEBSITE_PAID_FEATURES, "emails", "leads", "ads"],
        limits: { adCampaigns: 5, adSpendCap: 6000 },
      },
      scale: {
        label: "Scale",
        priceLabel: "Coming soon",
        prices: null,
        features: [...WEBSITE_PAID_FEATURES, "emails", "leads", "ads"],
        limits: { adCampaigns: null, adSpendCap: 10000 },
      },
    },
  },
} as const satisfies Record<
  string,
  { label: string; tiers: Record<string, TierDef> }
>;

// ─── Types ──────────────────────────────────────────────────────

export type ProductId = keyof typeof PLANS;
export type TierId<P extends ProductId = ProductId> = Extract<
  keyof (typeof PLANS)[P]["tiers"],
  string
>;
/** "website:free" | "website:paid" | "agency:launch" | … */
export type PlanKey = { [P in ProductId]: `${P}:${TierId<P>}` }[ProductId];

export type SubscriptionStatus = (typeof subscriptions.$inferSelect)["status"];

/** What one project is entitled to. Same shape on server and client. */
export type Entitlement = {
  projectId: string;
  plan: PlanKey;
  product: ProductId;
  /** e.g. "Website plan", "Agency · Launch" */
  label: string;
  /** Stripe state of the project's subscription; null when on website:free. */
  status: SubscriptionStatus | null;
  priceId: string | null;
  cancelAtPeriodEnd: boolean;
  features: Feature[];
  limits: Limits;
};

export const FREE_PLAN = "website:free" satisfies PlanKey;

/** Plans a user can buy themselves from the hub (the rest are sales-led). */
export const SELF_SERVE_PLANS = ["website:paid"] as const satisfies readonly PlanKey[];
export type SelfServePlan = (typeof SELF_SERVE_PLANS)[number];

// ─── Helpers ────────────────────────────────────────────────────

/** Statuses that keep a subscription's tier unlocked (past_due = card retry grace). */
export const LIVE_STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "trialing",
  "past_due",
];

const tierDef = (plan: PlanKey): TierDef => {
  const [product, tier] = plan.split(":") as [ProductId, string];
  return (PLANS[product].tiers as Record<string, TierDef>)[tier]!;
};

/** Every plan in the catalog, in file order. */
export const PLAN_KEYS = (Object.keys(PLANS) as ProductId[]).flatMap((product) =>
  Object.keys(PLANS[product].tiers).map((tier) => `${product}:${tier}` as PlanKey)
);

/** The tier a Stripe recurring price belongs to, or null if it is not ours. */
export const planForPrice = (
  priceId: string | null | undefined
): PlanKey | null => {
  if (!priceId) return null;
  return (
    PLAN_KEYS.find((plan) => {
      const tier = tierDef(plan);
      return (
        tier.prices?.recurring === priceId ||
        !!tier.legacyRecurring?.includes(priceId)
      );
    }) ?? null
  );
};

/** A catalog PlanKey from untrusted text (subscription metadata), else null. */
export const asPlanKey = (value: unknown): PlanKey | null =>
  typeof value === "string" && (PLAN_KEYS as readonly string[]).includes(value)
    ? (value as PlanKey)
    : null;

/** Stripe price ids for a tier (null when the tier isn't sold in this mode). */
export const pricesFor = (plan: PlanKey) => {
  const prices = tierDef(plan).prices;
  return prices?.recurring ? prices : null;
};

export const planLabel = (plan: PlanKey): string => {
  const [product] = plan.split(":") as [ProductId];
  const tier = tierDef(plan);
  return product === "website" ? tier.label : `${PLANS[product].label} · ${tier.label}`;
};

/**
 * Resolves a project's entitlement from its subscription row (or none).
 * The row's metadata plan decides the tier when set (admin-built client
 * plans, which may mix catalog and custom prices); otherwise the catalog price. A row that isn't
 * live, or matches neither, falls back to website:free; the Stripe state is
 * still reported so billing can show it.
 */
export const entitlementFor = (
  projectId: string,
  row: {
    status: SubscriptionStatus;
    priceId: string | null;
    cancelAtPeriodEnd: boolean;
    metaPlan?: string | null;
  } | null
): Entitlement => {
  const live = row && LIVE_STATUSES.includes(row.status);
  const plan =
    // metadata.plan first: an admin-built client plan can include a catalog
    // price (e.g. Website Management) yet grants its own tier.
    (live && (asPlanKey(row.metaPlan) ?? planForPrice(row.priceId))) || FREE_PLAN;
  const tier = tierDef(plan);
  return {
    projectId,
    plan,
    product: plan.split(":")[0] as ProductId,
    label: planLabel(plan),
    status: row?.status ?? null,
    priceId: row?.priceId ?? null,
    cancelAtPeriodEnd: row?.cancelAtPeriodEnd ?? false,
    features: [...tier.features],
    limits: { ...NO_LIMITS, ...tier.limits },
  };
};

/** Whether a tier caps chat conversations or website edits (drives the header meter). */
export const hasUsageLimits = (limits: Limits): boolean =>
  limits.chatConversationsPerDay !== null ||
  limits.websiteEditsPerDay !== null ||
  limits.websiteEditsPerMonth !== null;

/**
 * The next self-serve tier of the same product that is actually sold, or null
 * (today: null for every plan, so "Upgrade" falls back to a request dialog).
 */
export const upgradeTarget = (plan: PlanKey): PlanKey | null => {
  const [product] = plan.split(":") as [ProductId];
  const after = PLAN_KEYS.slice(PLAN_KEYS.indexOf(plan) + 1);
  return (
    after.find(
      (key) =>
        key.startsWith(`${product}:`) &&
        key !== plan &&
        (SELF_SERVE_PLANS as readonly PlanKey[]).includes(key) &&
        pricesFor(key) !== null
    ) ?? null
  );
};

export type UsageLevel = "ok" | "warn" | "full";

/** ok below 80% of the limit, warn from 80%, full at the limit; null = unlimited. */
export const usageLevel = (used: number | null, limit: number | null): UsageLevel => {
  if (limit === null || used === null || limit <= 0) return "ok";
  if (used >= limit) return "full";
  return used / limit >= 0.8 ? "warn" : "ok";
};

/** The one access rule: admins get everything, everyone else gets their tier. */
export const canUse = (
  entitlement: Pick<Entitlement, "features"> | null | undefined,
  feature: Feature,
  options?: { isAdmin?: boolean }
): boolean =>
  Boolean(options?.isAdmin) ||
  (entitlement ?? entitlementFor("", null)).features.includes(feature);
