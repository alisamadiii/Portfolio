import "server-only";

import { TRPCError } from "@trpc/server";
import type Stripe from "stripe";

import { urls } from "@workspace/ui/lib/company";

import { stripe } from "../payment/stripe";
import { LOYALTY_PLANS, type LoyaltyTier } from "./plans";
import { loyaltySubscription } from "./settings";

// The Loyalty app's own subscription: one Stripe product, three prices found
// by lookup key. Metadata carries `loyaltyProjectId`, never `projectId`, so
// the webhook leaves it to the generic mirror (lib/payment/stripe-sync.ts)
// and it never replaces the project's website plan.

const PRICE_TTL_MS = 10 * 60 * 1000;
const priceCache = new Map<string, { price: Stripe.Price; at: number }>();

export async function loyaltyPrice(tier: LoyaltyTier): Promise<Stripe.Price> {
  const key = LOYALTY_PLANS[tier].lookupKey;
  const hit = priceCache.get(key);
  if (hit && Date.now() - hit.at < PRICE_TTL_MS) return hit.price;
  const { data } = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  const price = data[0];
  if (!price) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Loyalty plans aren't set up in Stripe yet. Run the loyalty seed script." });
  }
  priceCache.set(key, { price, at: Date.now() });
  return price;
}

const loyaltyPageUrl = (query = "") => `${urls.cms.replace(/\/$/, "")}/loyalty${query}`;

export async function createLoyaltyCheckout(input: { projectId: string; tier: LoyaltyTier; customerId: string; userId: string; projectName: string | null }) {
  if (await loyaltySubscription(input.projectId)) {
    throw new TRPCError({ code: "CONFLICT", message: "This project already has a Loyalty plan. Change it from Billing." });
  }
  const price = await loyaltyPrice(input.tier);
  const metadata = { app: "loyalty", loyaltyProjectId: input.projectId, userId: input.userId, plan: input.tier, name: input.projectName ?? "" };
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: input.customerId,
    line_items: [{ price: price.id, quantity: 1 }],
    metadata,
    subscription_data: { metadata, description: `Loyalty ${LOYALTY_PLANS[input.tier].label}${input.projectName ? ` · ${input.projectName}` : ""}` },
    allow_promotion_codes: true,
    success_url: loyaltyPageUrl("?purchase=success"),
    cancel_url: loyaltyPageUrl(),
  });
  if (!session.url) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Stripe didn't return a checkout link." });
  return session.url;
}

/** Swap the plan's price. Upgrades bill the difference now; downgrades credit the next invoice. */
export async function changeLoyaltyTier(projectId: string, tier: LoyaltyTier) {
  const current = await loyaltySubscription(projectId);
  if (!current) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No Loyalty plan to change." });
  if (current.tier === tier) return;
  const sub = await stripe.subscriptions.retrieve(current.id);
  const item = sub.items.data[0];
  if (!item) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This plan has no price to change." });
  const price = await loyaltyPrice(tier);
  const upgrade = LOYALTY_PLANS[tier].amount > LOYALTY_PLANS[current.tier].amount;
  await stripe.subscriptions.update(current.id, {
    items: [{ id: item.id, price: price.id }],
    proration_behavior: upgrade ? "always_invoice" : "create_prorations",
    metadata: { ...sub.metadata, plan: tier },
  });
}

export async function loyaltyPortalUrl(projectId: string) {
  const current = await loyaltySubscription(projectId);
  if (!current) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No Loyalty plan yet." });
  const sub = await stripe.subscriptions.retrieve(current.id);
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const session = await stripe.billingPortal.sessions.create({ customer, return_url: loyaltyPageUrl("/billing") });
  return session.url;
}
