import "server-only";

import { TRPCError } from "@trpc/server";
import type Stripe from "stripe";

import { PLAN_KEYS, planLabel, tierMonthly, type TierPlan } from "./plans";
import { stripe } from "./stripe";

// ─── Monthly website tiers in Stripe ─────────────────────────────
// Tier prices are found by lookup_key (scripts/sync-stripe-plans.mts creates
// them on every api deploy), so the same code works in sandbox and live.

const PRICE_TTL_MS = 10 * 60 * 1000;
const priceCache = new Map<string, { price: Stripe.Price; at: number }>();

/** The active Stripe price of a monthly tier. Throws when the sync script hasn't run in this mode. */
export async function tierPrice(plan: TierPlan): Promise<Stripe.Price> {
  const monthly = tierMonthly(plan)!;
  const hit = priceCache.get(monthly.lookupKey);
  if (hit && Date.now() - hit.at < PRICE_TTL_MS) return hit.price;
  const { data } = await stripe.prices.list({
    lookup_keys: [monthly.lookupKey],
    active: true,
    limit: 1,
  });
  const price = data[0];
  if (!price) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `${planLabel(plan)} isn't set up in Stripe yet. Run the plan sync script.`,
    });
  }
  priceCache.set(monthly.lookupKey, { price, at: Date.now() });
  return price;
}

/** Every lookup key that names a tier (catalog listings hide these prices). */
export const TIER_LOOKUP_KEYS = new Set(
  PLAN_KEYS.flatMap((plan) => {
    const monthly = tierMonthly(plan);
    return monthly ? [monthly.lookupKey] : [];
  })
);
