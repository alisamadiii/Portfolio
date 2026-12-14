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
  // Business + Managed (Ali, 2026-12-13): the Local Rank and Ranking pages.
  "local-seo": "Local Rank and Ranking",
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
  /**
   * Monthly website tiers (Basic/Pro/Business/Managed): the Stripe price's
   * lookup_key and amount. scripts/sync-stripe-plans.mts creates them on every
   * api deploy, so no price id is hardcoded; the tier price can sit inside any
   * admin-built checkout next to setup fees and extras.
   */
  monthly?: { lookupKey: string; amount: number };
  /** Clients can move between switchable tiers themselves (Upgrade / Downgrade). */
  switchable?: boolean;
  /** Done for you: no Source Code page, code download or GitHub repo for the client. */
  noSource?: boolean;
  features: readonly Feature[];
  limits?: Partial<Limits>;
};

/**
 * Chat + AI-edit caps for the $25 Basic plan and admin-built Custom plans
 * (Ali, 2026-12-07). Worst case ≈ $11/mo of model spend.
 */
const WEBSITE_USAGE_LIMITS = {
  chatConversationsPerDay: 100,
  websiteEditsPerDay: 15,
  websiteEditsPerMonth: 60,
} as const satisfies Partial<Limits>;

/** Pro ($59/mo) caps. */
const PRO_USAGE_LIMITS = {
  chatConversationsPerDay: 300,
  websiteEditsPerDay: 30,
  websiteEditsPerMonth: 150,
} as const satisfies Partial<Limits>;

/** Business ($99/mo) and Managed ($297/mo) caps. */
const BUSINESS_USAGE_LIMITS = {
  chatConversationsPerDay: 1000,
  websiteEditsPerDay: 50,
  websiteEditsPerMonth: 300,
} as const satisfies Partial<Limits>;

const ALL_FEATURES = [
  "analytics",
  "speed",
  "ai-chat",
  "emails",
  "leads",
  "ads",
] as const satisfies readonly Feature[];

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
      // Key stays "paid": existing subscriptions carry it in metadata.plan.
      paid: {
        label: "Basic",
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
        // The sync script adopts the price above for this lookup key.
        monthly: { lookupKey: "website_basic_monthly", amount: 2500 },
        switchable: true,
        // Every monthly subscription unlocks every app (Ali, 2026-11-15).
        features: ALL_FEATURES,
        // Spam/cost guard sized for $25/mo (Ali, 2026-12-07): worst case ≈ $11
        // of model spend, a typical client uses ≈ $1.50.
        limits: WEBSITE_USAGE_LIMITS,
      },
      // Tiers in ascending order: Upgrade/Downgrade follow file order.
      pro: {
        label: "Pro",
        priceLabel: "$59/mo",
        prices: null,
        monthly: { lookupKey: "website_pro_monthly", amount: 5900 },
        switchable: true,
        features: ALL_FEATURES,
        limits: PRO_USAGE_LIMITS,
      },
      business: {
        label: "Business",
        priceLabel: "$99/mo",
        prices: null,
        monthly: { lookupKey: "website_business_monthly", amount: 9900 },
        switchable: true,
        // Local Rank + Ranking from Business up (Ali, 2026-12-13).
        features: [...ALL_FEATURES, "local-seo"],
        limits: BUSINESS_USAGE_LIMITS,
      },
      // Done for you (Ali, 2026-12-07): we build and run the site. The client
      // keeps the AI editor and MCP, never the code. Admin moves clients here.
      managed: {
        label: "Managed",
        priceLabel: "$297/mo",
        prices: null,
        monthly: { lookupKey: "website_managed_monthly", amount: 29700 },
        noSource: true,
        features: [...ALL_FEATURES, "local-seo"],
        limits: BUSINESS_USAGE_LIMITS,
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

/** Monthly website tiers (have a lookup-key price), ascending. */
export const TIER_PLANS = [
  "website:paid",
  "website:pro",
  "website:business",
  "website:managed",
] as const satisfies readonly PlanKey[];
export type TierPlan = (typeof TIER_PLANS)[number];

/** What every monthly website plan includes (the Plan page lists these under the tier cards). */
export const WEBSITE_INCLUDED = [
  "Edit your website by chatting with AI, then publish in one click",
  "Edit from Claude, ChatGPT or Gemini with a live preview",
  "Changes and requests handled by our team",
] as const;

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

/** The monthly tier a Stripe price's lookup_key belongs to, or null. */
export const planForLookupKey = (lookupKey: string | null | undefined): TierPlan | null =>
  (lookupKey && TIER_PLANS.find((plan) => tierDef(plan).monthly?.lookupKey === lookupKey)) || null;

/** The tier a Stripe price belongs to: its lookup_key first, else a hardcoded id. */
export const planForStripePrice = (
  price: { id: string; lookup_key?: string | null } | null | undefined
): PlanKey | null => (price ? (planForLookupKey(price.lookup_key) ?? planForPrice(price.id)) : null);

/** Lookup key + monthly amount (cents) of a tier, or null when it isn't a monthly tier. */
export const tierMonthly = (plan: PlanKey) => tierDef(plan).monthly ?? null;

export const isTierPlan = (plan: unknown): plan is TierPlan =>
  (TIER_PLANS as readonly unknown[]).includes(plan);

/** Clients can Upgrade / Downgrade from and to this tier themselves. */
export const isSwitchable = (plan: PlanKey) => tierDef(plan).switchable === true;

/** The client may see and download the site's code (Managed never does). */
export const planIncludesSource = (plan: PlanKey) => !tierDef(plan).noSource;

/**
 * Picks the tier item out of a subscription's items: an admin-built checkout
 * bills the tier next to extras, and only that item moves on Upgrade /
 * Downgrade. Null when no item is a monthly tier.
 */
export const findTierItem = <I extends { price: { id: string; lookup_key?: string | null } }>(
  items: readonly I[]
): { item: I; plan: TierPlan } | null => {
  for (const item of items) {
    const plan = planForStripePrice(item.price);
    if (plan && isTierPlan(plan)) return { item, plan };
  }
  return null;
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
 * The next switchable tier above this one, or null (top tier, Managed,
 * Custom and agency plans: "Upgrade" falls back to a request dialog).
 */
export const upgradeTarget = (plan: PlanKey): PlanKey | null => {
  if (!isSwitchable(plan)) return null;
  const after = PLAN_KEYS.slice(PLAN_KEYS.indexOf(plan) + 1);
  return after.find((key) => isSwitchable(key)) ?? null;
};

/** The switchable tiers, ascending (the Change plan dialog). */
export const SWITCHABLE_PLANS = TIER_PLANS.filter((plan) => isSwitchable(plan));

export type UsageLevel = "ok" | "warn" | "full";

/** ok below 80% of the limit, warn from 80%, full at the limit; null = unlimited. */
export const usageLevel = (used: number | null, limit: number | null): UsageLevel => {
  if (limit === null || used === null || limit <= 0) return "ok";
  if (used >= limit) return "full";
  return used / limit >= 0.8 ? "warn" : "ok";
};

/** The one access rule: the project's tier, for every user (admins too, 2026-12-13). */
export const canUse = (
  entitlement: Pick<Entitlement, "features"> | null | undefined,
  feature: Feature
): boolean => (entitlement ?? entitlementFor("", null)).features.includes(feature);
