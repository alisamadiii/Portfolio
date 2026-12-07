import { NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import type Stripe from "stripe";

import { stripe } from "@workspace/trpc/lib/payment/stripe";
import { markOfferPaid } from "@workspace/trpc/lib/payment/offers";
import { asPlanKey, findTierItem, planForPrice, planLabel } from "@workspace/trpc/lib/payment/plans";
import { notify } from "@workspace/trpc/lib/notifications/notify";
import { notificationTemplates } from "@workspace/trpc/lib/notifications/templates";
import { MIRROR_EVENTS, syncStripeEvent } from "@workspace/trpc/lib/payment/stripe-sync";
import { trackPurchase } from "@workspace/google-analytics/server";
import { db } from "@workspace/drizzle/index";
import { subscriptions, user, webhookEvents } from "@workspace/drizzle/schema";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Standalone Stripe webhook — the single billing sync point.
//
// Two concerns in ONE subscription table, split by metadata.projectId:
//  1. Per-project CMS subscriptions (metadata.projectId) -> upserted on the
//     projectId partial-unique index via syncCmsSubscription.
//  2. Everything else (Motion/agency/template purchases) -> the product /
//     subscription / order mirror rows via the stripe-sync helpers (keyed on
//     the Stripe sub id).
//
// State-sync pattern: we do NOT trust the event body where ordering matters.
// CMS events funnel to syncCmsSubscription, which re-fetches the event's
// subscription from Stripe and upserts one row per project; product events re-fetch the product + price. This is idempotent
// and order-independent — duplicate or out-of-order events all converge to
// the same final state, sidestepping Stripe's event-ordering pain.
//
// The project<->payment join key is `subscription.metadata.projectId` (set on
// both website checkouts and raw payment links), NEVER email — Stripe emails
// aren't unique and a payment link lets the client pay with any email.

const CMS_EVENTS = new Set<string>([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "checkout.session.completed",
  "invoice.paid",
]);

/** Statuses that keep a project unlocked (matches the hub's plan gate). */
const LIVE_STATUSES = new Set<string>(["active", "trialing", "past_due"]);

/** The subscription a CMS event is about, when the event names one. */
function subscriptionIdOf(event: Stripe.Event): string | null {
  const ref = (value: string | { id: string } | null | undefined) =>
    typeof value === "string" ? value : (value?.id ?? null);
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return event.data.object.id;
    case "checkout.session.completed":
      return ref(event.data.object.subscription);
    case "invoice.paid":
      // API v22 nests the invoice's subscription under parent.subscription_details.
      return ref(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
}

async function syncCmsSubscription(customerId: string, subscriptionId: string | null) {
  // Sync the subscription the event is about: a customer can hold several
  // (one per project, or a website plan being replaced by an agency plan),
  // and "the newest one" would miss updates to the others.
  const sub = subscriptionId
    ? await stripe.subscriptions.retrieve(subscriptionId, {
        expand: ["items.data.price"],
      })
    : (
        await stripe.subscriptions.list({
          customer: customerId,
          status: "all",
          limit: 1,
          expand: ["data.items.data.price"],
        })
      ).data[0];
  if (!sub) return;

  // The project this sub unlocks: the row we already synced for this sub wins
  // (covers subs whose Stripe metadata still says repoId until the one-time
  // backfill runs), else metadata.projectId (hub_project.id).
  const [synced] = await db
    .select({ projectId: sql<string | null>`${subscriptions.metadata} ->> 'projectId'` })
    .from(subscriptions)
    .where(eq(subscriptions.id, sub.id))
    .limit(1);
  const projectId = synced?.projectId ?? sub.metadata.projectId;
  if (!projectId || !UUID_RE.test(projectId)) return; // not a project sub

  // One row per project. When a different subscription already holds it:
  // - a live row is never overwritten by a sub that isn't live (e.g. the old
  //   website plan's "deleted" event arriving after the agency plan started);
  // - a new live sub replaces the old live one, which is canceled with a
  //   prorated credit so the client never pays twice for the same project.
  // One live row per tenant, keyed on metadata (the projectId column is gone).
  const metaProjectId = sql`${subscriptions.metadata} ->> 'projectId'`;
  const [current] = await db
    .select({ id: subscriptions.id, status: subscriptions.status, cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd })
    .from(subscriptions)
    .where(eq(metaProjectId, projectId))
    .limit(1);
  if (current && current.id !== sub.id && LIVE_STATUSES.has(current.status)) {
    if (!LIVE_STATUSES.has(sub.status)) return;
    if (current.id.startsWith("sub_")) {
      await stripe.subscriptions.cancel(current.id, { prorate: true }).catch((error) => {
        console.error(`Failed to cancel replaced subscription ${current.id}`, error);
      });
    }
  }

  const userId = sub.metadata.userId || null;

  // Reconcile: bind this Stripe customer to the user if not already bound.
  // Covers raw payment-link purchases where the client used any email.
  if (userId) {
    await db
      .update(user)
      .set({ stripeCustomerId: customerId })
      .where(and(eq(user.id, userId), isNull(user.stripeCustomerId)));
  }

  // A monthly website tier (Basic/Pro/Business/Managed) can sit anywhere in an
  // admin-built checkout next to extras: that item is the plan.
  const tier = findTierItem(sub.items.data);
  const item = tier?.item ?? sub.items.data[0];
  const price = item?.price;
  const productId =
    price?.product == null
      ? ""
      : typeof price.product === "string"
        ? price.product
        : price.product.id;
  // API v22 nests current_period_end on the item, not the subscription.
  const periodEnd = item?.current_period_end
    ? new Date(item.current_period_end * 1000)
    : null;

  // What this subscription grants lives entirely in metadata — the
  // service-agnostic key every entitlement query reads.
  // The tier item decides first (it is what Upgrade / Downgrade swaps, so a
  // switch is right even before metadata catches up); else an admin-built
  // client plan's metadata.plan (agency:custom); else the catalog price.
  const plan = tier?.plan ?? asPlanKey(sub.metadata.plan) ?? planForPrice(price?.id);
  const product = plan?.split(":")[0] ?? "";
  const metadata = {
    projectId,
    userId: userId ?? "",
    product,
    ...(plan ? { plan } : {}),
    name: sub.metadata.name || "",
  };

  const values = {
    // Also set on replacement: the row follows the project's live sub.
    id: sub.id,
    userId: userId ?? "",
    email: sub.metadata.email || "",
    plan: "paid" as const,
    // Everything the subscription bills each month, extras included.
    amount: sub.items.data.reduce(
      (sum, line) => sum + (line.price.unit_amount ?? 0) * (line.quantity ?? 1),
      0
    ),
    currency: sub.currency,
    stripeCustomerId: customerId,
    status: sub.status,
    priceId: price?.id ?? null,
    productId,
    recurringInterval: price?.recurring?.interval ?? null,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    metadata,
    updatedAt: new Date(),
  };

  // Select-then-write keyed on metadata (no onConflict on an expression index).
  // The row for this tenant follows its live sub, so update it by id even when
  // the Stripe sub id changed (plan replacement); the unique metadata index
  // backstops any race.
  if (current) {
    await db
      .update(subscriptions)
      .set(values)
      .where(eq(subscriptions.id, current.id));
  } else {
    await db
      .insert(subscriptions)
      .values({ ...values, createdAt: new Date(sub.created * 1000) });
  }

  // The hub bell: what changed for this subscription (the row before vs now).
  // Every Stripe event re-runs this, so the dedupe keys keep it to one each.
  notifyBillingChange(projectId, sub, current?.id === sub.id ? current : null, {
    plan: plan ? planLabel(plan) : "Your plan",
    amountCents: values.amount,
    periodEnd,
  });
}

function notifyBillingChange(
  projectId: string,
  sub: Stripe.Subscription,
  before: { status: string; cancelAtPeriodEnd: boolean | null } | null,
  info: { plan: string; amountCents: number; periodEnd: Date | null }
) {
  const to = { projectId };
  const t = notificationTemplates;
  const base = { subscriptionId: sub.id, plan: info.plan };
  const wasLive = before ? LIVE_STATUSES.has(before.status) : false;
  if ((sub.status === "active" || sub.status === "trialing") && !wasLive) {
    void notify(to, t["billing.started"].build({ ...base, amountCents: info.amountCents, currency: sub.currency }));
  }
  if (sub.status === "past_due" && before?.status !== "past_due") {
    void notify(to, t["billing.failed"].build(base));
  }
  if (sub.status === "canceled" && before && before.status !== "canceled") {
    void notify(to, t["billing.canceled"].build(base));
  }
  if (sub.cancel_at_period_end && !before?.cancelAtPeriodEnd && LIVE_STATUSES.has(sub.status)) {
    void notify(to, t["billing.cancel_scheduled"].build({ ...base, endsAt: info.periodEnd?.toISOString() ?? null }));
  }
}

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !secret) {
    return NextResponse.json(
      { error: "Missing signature or webhook secret" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch (error) {
    console.error("Stripe webhook signature verification failed", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Audit log — every received event lands in webhook_events.
  try {
    await db.insert(webhookEvents).values({
      timestamp: new Date(event.created * 1000),
      type: event.type,
      payload: event.data.object,
    });
  } catch (error) {
    console.error("Failed to log Stripe webhook event", error);
  }

  if (!CMS_EVENTS.has(event.type) && !MIRROR_EVENTS.has(event.type)) {
    return NextResponse.json({ received: true });
  }

  const object = event.data.object as { customer?: string | Stripe.Customer };
  const customerId =
    typeof object.customer === "string"
      ? object.customer
      : object.customer?.id;

  // GA4 Monetization: fire a discrete purchase per actual payment — NOT from
  // the state-sync below, which re-runs on every subscription update. GA
  // dedupes on transaction_id, so Stripe retries are safe. Fire-and-forget:
  // trackPurchase never throws, and analytics must never 500 the webhook.
  if (event.type === "checkout.session.completed" && customerId) {
    // Covers one-time payments and the first subscription payment.
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status === "paid" && session.amount_total != null) {
      const value = session.amount_total / 100;
      void trackPurchase({
        clientId: customerId,
        transactionId: session.id,
        value,
        currency: session.currency ?? "usd",
        items: [
          { item_name: session.metadata?.plan ?? "unknown", price: value, quantity: 1 },
        ],
      });
    }
  } else if (event.type === "invoice.paid" && customerId) {
    // Renewals only — the first invoice (subscription_create) is already
    // counted by checkout.session.completed under a different transaction_id,
    // and one-time checkout invoices (billing_reason "manual") are likewise
    // counted by their checkout.session.completed event.
    const invoice = event.data.object as Stripe.Invoice;
    if (
      invoice.billing_reason !== "subscription_create" &&
      invoice.billing_reason !== "manual"
    ) {
      const value = invoice.amount_paid / 100;
      const renewedProjectId = invoice.parent?.subscription_details?.metadata?.projectId;
      if (renewedProjectId && UUID_RE.test(renewedProjectId) && invoice.id) {
        void notify(
          { projectId: renewedProjectId },
          notificationTemplates["billing.paid"].build({ invoiceId: invoice.id, amountCents: invoice.amount_paid, currency: invoice.currency })
        );
      }
      void trackPurchase({
        clientId: customerId,
        transactionId: invoice.id,
        value,
        currency: invoice.currency,
        items: [
          {
            item_name: invoice.lines.data[0]?.description ?? "subscription renewal",
            price: value,
            quantity: 1,
          },
        ],
      });
    }
  }

  try {
    // Catalog/billing mirror (product / subscription / order tables).
    // One dynamic entry point — the event only identifies WHICH object
    // changed; syncStripeEvent re-fetches it fresh from the Stripe API
    // before writing, so duplicate or out-of-order events (Stripe does not
    // guarantee ordering) always converge to the current state.
    if (MIRROR_EVENTS.has(event.type)) {
      await syncStripeEvent(event);
    }

    // Per-project CMS subscription (hub_subscription).
    if (CMS_EVENTS.has(event.type) && customerId) {
      await syncCmsSubscription(customerId, subscriptionIdOf(event));
    }

    // A client plan's Payment Link was paid: close the offer and its link.
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const link =
        typeof session.payment_link === "string"
          ? session.payment_link
          : session.payment_link?.id;
      if (link && session.status === "complete") await markOfferPaid(link);
    }
  } catch (error) {
    // Return 500 so Stripe retries.
    console.error("Stripe webhook sync failed", error);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
