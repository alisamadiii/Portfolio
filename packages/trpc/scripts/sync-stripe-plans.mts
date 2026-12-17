/**
 * Makes Stripe match the monthly website tiers in plans.ts (Basic, Managed). Runs on every api build, after migrations and before
 * `next build`, so a price change pushed to main reaches live Stripe in the
 * same deploy:
 *   pnpm --filter @workspace/trpc stripe:sync-plans
 * The key decides the mode (sk_live_ = live, else sandbox). Idempotent: a run
 * with nothing to change makes no Stripe writes.
 *
 * Per tier: one product (metadata.plan = the tier key) holding one active
 * price under the tier's lookup_key at the tier's amount. The app finds tier
 * prices by lookup_key, so no price id is hardcoded anywhere.
 * - Basic adopts the existing $25 "Website Management" price (its hardcoded
 *   id in plans.ts), so current clients don't move.
 * - A changed amount gets a new price and the lookup key moves to it; current
 *   subscribers stay on the old price until they switch. Nothing is archived.
 * - Backfill: live project subscriptions that bill a tier price but still say
 *   metadata.plan = agency:custom get the tier key (metadata only, no charge);
 *   the webhook then resyncs the row.
 * - Retired tiers (Pro, Business; RETIRED_TIERS): live subscriptions naming
 *   them in metadata.plan move to agency:custom (metadata only, they keep
 *   billing the same price), then the price is archived, its lookup key
 *   cleared and the product archived. Nothing to retire = no writes.
 */

import * as path from "path";
import { fileURLToPath } from "url";
import * as dotenv from "dotenv";
import Stripe from "stripe";

import {
  findTierItem,
  planLabel,
  priceIdVariants,
  pricesFor,
  RETIRED_TIERS,
  TIER_PLANS,
  tierMonthly,
  type TierPlan,
} from "../src/lib/payment/plans";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../apps/api/.env") });

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.log("[stripe:sync-plans] STRIPE_SECRET_KEY not set, skipping");
  process.exit(0);
}
const mode = key.includes("_live_") ? "live" : "test";
const stripe = new Stripe(key);
const log = (msg: string) => console.log(`[stripe:sync-plans:${mode}] ${msg}`);

const DESCRIPTION: Record<TierPlan, string> = {
  "website:paid": "Your website with the AI editor, AI chat widget and every hub app.",
  "website:managed": "Done for you: we build and run your website, you keep the AI editor and chat.",
};

/** The existing $25 price Basic adopts (live id first, sandbox second in plans.ts). */
const basicAdoptId = () => {
  const [live, sandbox] = priceIdVariants(pricesFor("website:paid")!.recurring);
  return mode === "live" ? live : sandbox;
};

const productId = (price: Stripe.Price) =>
  typeof price.product === "string" ? price.product : price.product.id;

async function syncTier(plan: TierPlan, products: Stripe.Product[]) {
  const { lookupKey, amount } = tierMonthly(plan)!;
  const name = `Website ${planLabel(plan)}`;
  const [current] = (
    await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })
  ).data;

  // The product: the lookup-key price's, else metadata.plan, else (Basic) the
  // adopted price's, else a new one.
  let adopt: Stripe.Price | null = null;
  if (!current && plan === "website:paid") {
    const id = basicAdoptId();
    adopt = id ? await stripe.prices.retrieve(id).catch(() => null) : null;
    if (adopt && (!adopt.active || adopt.unit_amount !== amount)) adopt = null;
  }
  const knownProductId = current ? productId(current) : adopt ? productId(adopt) : null;
  let product =
    products.find((p) => p.id === knownProductId) ??
    products.find((p) => p.metadata.plan === plan) ??
    null;
  if (!product) {
    product = await stripe.products.create({
      name,
      description: DESCRIPTION[plan],
      metadata: { project: "AGENCY", scope: "per-project", plan },
    });
    log(`created product ${product.id} (${name})`);
  }

  let priceId: string;
  if (current && current.unit_amount === amount && current.currency === "usd" && current.recurring?.interval === "month") {
    priceId = current.id;
  } else if (adopt) {
    await stripe.prices.update(adopt.id, { lookup_key: lookupKey });
    priceId = adopt.id;
    log(`${plan}: adopted existing price ${priceId}`);
  } else {
    const created = await stripe.prices.create({
      product: product.id,
      unit_amount: amount,
      currency: "usd",
      recurring: { interval: "month" },
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      nickname: planLabel(plan),
    });
    priceId = created.id;
    log(`${plan}: created price ${priceId} ($${amount / 100}/month)`);
  }

  const defaultPrice =
    typeof product.default_price === "string" ? product.default_price : (product.default_price?.id ?? null);
  if (
    product.name !== name ||
    product.description !== DESCRIPTION[plan] ||
    product.metadata.plan !== plan ||
    defaultPrice !== priceId
  ) {
    await stripe.products.update(product.id, {
      name,
      description: DESCRIPTION[plan],
      default_price: priceId,
      metadata: { project: "AGENCY", scope: "per-project", plan },
    });
    log(`${plan}: updated product ${product.id}`);
  }
  log(`${plan} -> ${priceId}`);
}

const LIVE = new Set(["active", "trialing", "past_due"]);

async function backfillPlanMetadata() {
  let updated = 0;
  for await (const sub of stripe.subscriptions.list({
    status: "all",
    limit: 100,
    expand: ["data.items.data.price"],
  })) {
    if (!LIVE.has(sub.status) || !sub.metadata.projectId) continue;
    const tier = findTierItem(sub.items.data);
    if (!tier || sub.metadata.plan === tier.plan) continue;
    if (sub.metadata.plan && sub.metadata.plan !== "agency:custom") continue;
    await stripe.subscriptions.update(sub.id, { metadata: { ...sub.metadata, plan: tier.plan } });
    log(`backfill: ${sub.id} (project ${sub.metadata.projectId}) -> ${tier.plan}`);
    updated++;
  }
  if (updated) log(`backfill: ${updated} subscription(s) updated`);
}

async function retireTiers() {
  for (const [plan, lookupKey] of Object.entries(RETIRED_TIERS)) {
    // Subscriptions first, while the price still carries its lookup key.
    for await (const sub of stripe.subscriptions.list({ status: "all", limit: 100 })) {
      if (!LIVE.has(sub.status) || sub.metadata.plan !== plan) continue;
      await stripe.subscriptions.update(sub.id, { metadata: { ...sub.metadata, plan: "agency:custom" } });
      log(`retire ${plan}: ${sub.id} (project ${sub.metadata.projectId ?? "?"}) -> agency:custom`);
    }
    const { data } = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 10 });
    for (const price of data) {
      // A product's default price can't be archived, so the product goes first.
      const product = await stripe.products.retrieve(productId(price));
      if (product.active || product.default_price) {
        await stripe.products.update(product.id, { default_price: "", active: false });
        log(`retire ${plan}: archived product ${product.id}`);
      }
      await stripe.prices.update(price.id, { active: false, lookup_key: "" });
      log(`retire ${plan}: archived price ${price.id}`);
    }
  }
}

try {
  const products: Stripe.Product[] = [];
  for await (const product of stripe.products.list({ active: true, limit: 100 })) products.push(product);
  for (const plan of TIER_PLANS) await syncTier(plan, products);
  await backfillPlanMetadata();
  await retireTiers();
  process.exit(0);
} catch (error) {
  console.error(`[stripe:sync-plans:${mode}]`, error);
  // A live deploy must not ship plans Stripe can't bill.
  process.exit(mode === "live" ? 1 : 0);
}
