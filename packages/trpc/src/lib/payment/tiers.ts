import "server-only";

import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

import { db } from "@workspace/drizzle/index";
import { subscriptions } from "@workspace/drizzle/schema";

import {
  findTierItem,
  isSwitchable,
  LIVE_STATUSES,
  PLAN_KEYS,
  planLabel,
  tierMonthly,
  type PlanKey,
  type TierPlan,
} from "./plans";
import { stripe } from "./stripe";

// ─── Monthly website tiers in Stripe ─────────────────────────────
// Tier prices are found by lookup_key (scripts/sync-stripe-plans.mts creates
// them on every api deploy), so the same code works in sandbox and live.
// Upgrade / Downgrade swaps only the tier item of the project's subscription:
// setup fees were one-time and extras stay as they are.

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

/** The project's live Stripe subscription with its tier item, or null. */
async function liveProjectSubscription(projectId: string) {
  const [row] = await db
    .select({ id: subscriptions.id, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(sql`${subscriptions.metadata} ->> 'projectId'`, projectId))
    .limit(1);
  if (!row || !row.id.startsWith("sub_") || !LIVE_STATUSES.includes(row.status)) return null;
  const sub = await stripe.subscriptions.retrieve(row.id, { expand: ["items.data.price"] });
  if (!LIVE_STATUSES.includes(sub.status as (typeof LIVE_STATUSES)[number])) return null;
  return { sub, tier: findTierItem(sub.items.data) };
}

export type PlanChangeState = {
  /** The tier the subscription bills today, null when it has no tier item. */
  current: TierPlan | null;
  canSwitch: boolean;
  /** Why switching is off (shown instead of the button). */
  reason: string | null;
};

/** Whether this project can Upgrade / Downgrade by itself, and from what. */
export async function planChangeState(projectId: string): Promise<PlanChangeState> {
  const live = await liveProjectSubscription(projectId);
  if (!live) return { current: null, canSwitch: false, reason: "No active subscription." };
  if (!live.tier) return { current: null, canSwitch: false, reason: "This plan is set up by our team." };
  if (live.sub.cancel_at_period_end) {
    return { current: live.tier.plan, canSwitch: false, reason: "The plan is set to cancel." };
  }
  if (!isSwitchable(live.tier.plan)) {
    return { current: live.tier.plan, canSwitch: false, reason: "This plan is set up by our team." };
  }
  return { current: live.tier.plan, canSwitch: true, reason: null };
}

const switchError = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

async function switchContext(projectId: string, to: TierPlan) {
  if (!isSwitchable(to)) throw switchError("That plan is set up by our team.");
  const live = await liveProjectSubscription(projectId);
  if (!live?.tier) throw switchError("This website has no plan to change.");
  if (live.sub.cancel_at_period_end) throw switchError("The plan is set to cancel. Turn auto-renewal back on first.");
  if (!isSwitchable(live.tier.plan)) throw switchError("This plan is set up by our team.");
  if (live.tier.plan === to) throw switchError(`You're already on ${planLabel(to)}.`);
  const price = await tierPrice(to);
  const upgrade = (price.unit_amount ?? 0) > (live.tier.item.price.unit_amount ?? 0);
  return { sub: live.sub, item: live.tier.item, from: live.tier.plan, price, upgrade };
}

// Upgrade: the difference is charged now and the higher caps apply at once.
// Downgrade: the unused part becomes a credit on the next invoice.
const prorationFor = (upgrade: boolean): "always_invoice" | "create_prorations" =>
  upgrade ? "always_invoice" : "create_prorations";

/** What switching costs: charged today (upgrade) and the new monthly total. */
export async function previewPlanChange(projectId: string, to: TierPlan) {
  const ctx = await switchContext(projectId, to);
  const preview = await stripe.invoices.createPreview({
    customer: typeof ctx.sub.customer === "string" ? ctx.sub.customer : ctx.sub.customer.id,
    subscription: ctx.sub.id,
    subscription_details: {
      items: [{ id: ctx.item.id, price: ctx.price.id }],
      proration_behavior: prorationFor(ctx.upgrade),
    },
  });
  // Proration lines are what changes now; the rest is the next regular bill.
  const prorations = preview.lines.data.filter((line) => line.parent?.subscription_item_details?.proration);
  const prorationTotal = prorations.reduce((sum, line) => sum + line.amount, 0);
  const monthly = ctx.sub.items.data.reduce(
    (sum, item) =>
      sum + (item.id === ctx.item.id ? (ctx.price.unit_amount ?? 0) : (item.price.unit_amount ?? 0)) * (item.quantity ?? 1),
    0
  );
  return {
    from: ctx.from,
    to,
    upgrade: ctx.upgrade,
    currency: ctx.sub.currency,
    /** Upgrade: charged now. Downgrade: negative, credited on the next invoice. */
    prorationAmount: prorationTotal,
    monthlyAmount: monthly,
  };
}

/** Swaps the tier item to `to` and records it in metadata.plan; the webhook updates the row. */
export async function changePlan(projectId: string, to: TierPlan): Promise<PlanKey> {
  const ctx = await switchContext(projectId, to);
  const updated = await stripe.subscriptions.update(ctx.sub.id, {
    items: [{ id: ctx.item.id, price: ctx.price.id }],
    proration_behavior: prorationFor(ctx.upgrade),
    // An upgrade whose invoice can't be paid leaves the old tier in place.
    ...(ctx.upgrade ? { payment_behavior: "pending_if_incomplete" as const } : {}),
  });
  if (updated.pending_update) {
    throw new TRPCError({
      code: "PAYMENT_REQUIRED",
      message: "The card on file was declined, so the plan didn't change. Update it in Manage billing.",
    });
  }
  // Pending updates can't carry metadata, so it follows in its own call. The
  // webhook reads the tier item first anyway; metadata is for humans in Stripe.
  await stripe.subscriptions.update(ctx.sub.id, { metadata: { ...ctx.sub.metadata, plan: to } });
  // New caps apply on the next read, not after the webhook lands; the webhook
  // then rewrites the row from Stripe as usual.
  await db
    .update(subscriptions)
    .set({
      priceId: ctx.price.id,
      metadata: sql`${subscriptions.metadata} || ${JSON.stringify({ plan: to })}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.id, ctx.sub.id));
  return to;
}
