/**
 * Makes Stripe match the Loyalty plans in src/lib/loyalty/plans.ts: ONE
 * "Loyalty Cards" product (metadata.project = LOYALTY) with three monthly
 * prices, each under its lookup key (loyalty_basic_monthly, …). Runs on every
 * api build after stripe:sync-plans, and by hand:
 *   pnpm --filter @workspace/trpc stripe:sync-loyalty
 * The key decides the mode (sk_live_ = live, else sandbox). Idempotent: a run
 * with nothing to change makes no Stripe writes. A changed amount gets a new
 * price and the lookup key moves to it (transfer_lookup_key); current
 * subscribers stay on their old price until they switch. Nothing is archived.
 */

import * as path from "path";
import { fileURLToPath } from "url";
import * as dotenv from "dotenv";
import Stripe from "stripe";

import { LOYALTY_PLANS, LOYALTY_TIERS } from "../src/lib/loyalty/plans";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../apps/api/.env") });

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.log("[stripe:sync-loyalty] STRIPE_SECRET_KEY not set, skipping");
  process.exit(0);
}
const mode = key.includes("_live_") ? "live" : "test";
const stripe = new Stripe(key);
const log = (msg: string) => console.log(`[stripe:sync-loyalty:${mode}] ${msg}`);

const PRODUCT_NAME = "Loyalty Cards";
const PRODUCT_DESCRIPTION =
  "Stamp cards your customers keep in Apple Wallet or Google Wallet: sign-up page and website form, staff scanner, counter poster.";

async function findOrCreateProduct(): Promise<Stripe.Product> {
  // products.list, not search: search lags a few minutes, so two quick runs would make two products.
  const found: Stripe.Product[] = [];
  for await (const p of stripe.products.list({ active: true, limit: 100 })) if (p.metadata.project === "LOYALTY") found.push(p);
  found.sort((a, b) => a.created - b.created);
  if (found[0]) return found[0];
  const product = await stripe.products.create({
    name: PRODUCT_NAME,
    description: PRODUCT_DESCRIPTION,
    metadata: { project: "LOYALTY", scope: "per-project" },
  });
  log(`created product ${product.id}`);
  return product;
}

try {
  const product = await findOrCreateProduct();
  let defaultPrice: string | null = null;
  for (const tier of LOYALTY_TIERS) {
    const plan = LOYALTY_PLANS[tier];
    const [current] = (await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 })).data;
    const productOf = (p: Stripe.Price) => (typeof p.product === "string" ? p.product : p.product.id);
    if (current && current.unit_amount === plan.amount && productOf(current) === product.id && current.recurring?.interval === "month") {
      if (tier === "basic") defaultPrice = current.id;
      continue;
    }
    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: plan.amount,
      currency: "usd",
      recurring: { interval: "month" },
      nickname: `Loyalty ${plan.label}`,
      lookup_key: plan.lookupKey,
      transfer_lookup_key: true,
      metadata: { plan: tier },
    });
    if (tier === "basic") defaultPrice = price.id;
    log(`${plan.label}: $${plan.amount / 100}/mo -> ${price.id}${current ? ` (was ${current.id})` : ""}`);
  }
  const defaultId = typeof product.default_price === "string" ? product.default_price : product.default_price?.id;
  if (defaultPrice && defaultId !== defaultPrice) await stripe.products.update(product.id, { default_price: defaultPrice });
  log(`ok: product ${product.id}`);
  process.exit(0);
} catch (error) {
  console.error(`[stripe:sync-loyalty:${mode}]`, error);
  // A live deploy must not ship plans Stripe can't bill.
  process.exit(mode === "live" ? 1 : 0);
}
