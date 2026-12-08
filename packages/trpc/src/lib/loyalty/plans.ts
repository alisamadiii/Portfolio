// Loyalty app plans: its own Stripe product ("Loyalty Cards") with three
// monthly prices found by lookup key (scripts/seed-loyalty-product.mts). A
// project buys it on its own, separate from the website plan. Shared by the
// hub (plan cards) and the server (limits). No server imports here.

export const LOYALTY_TIERS = ["basic", "pro", "business"] as const;
export type LoyaltyTier = (typeof LOYALTY_TIERS)[number];

export type LoyaltyLimits = {
  /** Members the card can hold; null = unlimited. */
  members: number | null;
  /** Shop locations on the pass. */
  locations: number;
  /** The pass shows on the lock screen near a location (Apple Wallet). */
  geo: boolean;
  /** Wallet messages (lock-screen notifications to every card), one a day. */
  messages: boolean;
};

export type LoyaltyPlan = {
  tier: LoyaltyTier;
  label: string;
  amount: number;
  lookupKey: string;
  limits: LoyaltyLimits;
};

export const LOYALTY_PLANS: Record<LoyaltyTier, LoyaltyPlan> = {
  basic: {
    tier: "basic",
    label: "Basic",
    amount: 1900,
    lookupKey: "loyalty_basic_monthly",
    limits: { members: 300, locations: 1, geo: false, messages: false },
  },
  pro: {
    tier: "pro",
    label: "Pro",
    amount: 3900,
    lookupKey: "loyalty_pro_monthly",
    limits: { members: 2000, locations: 3, geo: true, messages: true },
  },
  business: {
    tier: "business",
    label: "Business",
    amount: 6900,
    lookupKey: "loyalty_business_monthly",
    limits: { members: null, locations: 10, geo: true, messages: true },
  },
};

/** Every project without a Loyalty plan: try it with up to 5 members (Ali, 2026-12-08). */
export const FREE_LOYALTY_LIMITS: LoyaltyLimits = { members: 5, locations: 1, geo: false, messages: false };

/** Admins (no subscription) get the top tier's limits. */
export const ADMIN_LOYALTY_LIMITS: LoyaltyLimits = LOYALTY_PLANS.business.limits;

export const loyaltyTierForLookupKey = (key: string | null | undefined): LoyaltyTier | null =>
  LOYALTY_TIERS.find((t) => LOYALTY_PLANS[t].lookupKey === key) ?? null;

export const isLoyaltyTier = (value: unknown): value is LoyaltyTier =>
  typeof value === "string" && (LOYALTY_TIERS as readonly string[]).includes(value);

/** What every plan includes (the plan cards list these under the limits). */
export const LOYALTY_INCLUDED = [
  // Free without a plan: up to FREE_LOYALTY_LIMITS.members members.
  "Apple Wallet cards (Google Wallet coming soon)",
  "Sign-up page and website form",
  "Staff scanner on any phone",
  "Counter poster with QR code",
  "Google review link on the card",
  "Members in your Inbox",
];
