import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Stripe subscription statuses (superset of the legacy Polar values still
// present on historical rows — only "paused" is Stripe-specific).
const SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "canceled",
  "unpaid",
  "incomplete",
  "incomplete_expired",
  "paused",
] as const;

// Stripe invoice statuses + legacy Polar order statuses kept so historical
// rows stay readable ("pending", "refunded", "partially_refunded").
const ORDER_STATUSES = [
  "paid",
  "open",
  "void",
  "uncollectible",
  "draft",
  "pending",
  "refunded",
  "partially_refunded",
] as const;

// Mirror of the Stripe product catalog. `id` holds the Stripe product id
// (prod_…) for new rows; historical rows keep their Polar UUIDs.
export const products = pgTable("product", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  trialInterval: text("trial_interval", {
    enum: ["day", "week", "month", "year"],
  }),
  trialIntervalCount: integer("trial_interval_count").default(0),
  popular: boolean("popular").notNull().default(false),
  priceAmount: integer("price_amount").notNull(),
  priceCurrency: text("price_currency").notNull().default("usd"),
  recurringInterval: text("recurring_interval", {
    enum: ["day", "week", "month", "year"],
  }),
  isRecurring: boolean("is_recurring").notNull().default(true),
  isArchived: boolean("is_archived").notNull().default(false),
  // Stripe price id (price_…) used to build checkout line items. Null on
  // historical Polar rows.
  stripePriceId: text("stripe_price_id"),
  metadata: jsonb("metadata").$type<unknown>().notNull().default({}),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

// Mirror of Stripe prices for products that carry MORE than one price (the
// `product` mirror keeps a single default `stripePriceId`). First consumer:
// the Lead Finder subscription product with three monthly tiers.
export const prices = pgTable(
  "price",
  {
    // Stripe price id (price_…).
    id: text("id").primaryKey(),
    // Stripe product id (prod_…) the price belongs to.
    productId: text("product_id").notNull(),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("usd"),
    recurringInterval: text("recurring_interval", {
      enum: ["day", "week", "month", "year"],
    }),
    active: boolean("active").notNull().default(true),
    // Per-tier data, e.g. { credits: "500", popular: "true" } for LEADS.
    metadata: jsonb("metadata").$type<unknown>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    idxPriceProduct: index("idx_price_product").on(table.productId),
  })
);

// The single subscription table — product subscriptions (Motion etc.) AND
// per-project CMS subscriptions live here, distinguished by metadata.projectId:
//   projectId NULL     -> product subscription, keyed/upserted on `id` (sub_…)
//   projectId NOT NULL -> per-project CMS subscription, one row per project,
//                      upserted on the partial-unique projectId index by the
//                      Stripe webhook's state-sync. Free access is a
//                      100%-off Stripe promotion code, so every row is a
//                      real Stripe subscription.
// Historical product rows keep their Polar UUID ids.
export const subscriptions = pgTable(
  "subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("usd"),
    productId: text("product_id").notNull(),
    status: text("status", {
      enum: [...SUBSCRIPTION_STATUSES] as [string, ...string[]],
    })
      .$type<(typeof SUBSCRIPTION_STATUSES)[number]>()
      .notNull(),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
    trialStart: timestamp("trial_start"),
    trialEnd: timestamp("trial_end"),
    startedAt: timestamp("started_at"),
    canceledAt: timestamp("canceled_at"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    recurringInterval: text("recurring_interval", {
      enum: ["day", "week", "month", "year"],
    }),
    customerCancellationReason: text("customer_cancellation_reason"),
    customerCancellationComment: text("customer_cancellation_comment"),
    // ── Per-project CMS columns (null on product rows) ──
    // The tenant key lives in metadata.projectId (hub_project.id, service-agnostic). Plan tier
    // drives gating + home badge; Stripe rows use "paid". The price id tells
    // the website plan apart from agency plans.
    plan: text("plan", { enum: ["paid"] }),
    stripeCustomerId: text("stripe_customer_id"),
    priceId: text("price_id"),
    currentPeriodEnd: timestamp("current_period_end"),
    metadata: jsonb("metadata").$type<unknown>().notNull().default({}),
  },
  (table) => ({
    // Fast webhook lookup by Stripe customer.
    idxSubscriptionCustomer: index("idx_subscription_customer").on(
      table.stripeCustomerId
    ),
    // metadata is the service-agnostic access key. One row per tenant is
    // enforced on the metadata projectId (hub_project.id); the lookup index
    // backs the entitlement query.
    idxSubscriptionMetaProject: index("idx_subscription_meta_project").on(
      sql`(${table.metadata} ->> 'projectId')`
    ),
    uqSubscriptionMetaProject: uniqueIndex("uq_subscription_meta_project")
      .on(sql`(${table.metadata} ->> 'projectId')`)
      .where(sql`${table.metadata} ->> 'projectId' is not null`),
    // Loyalty app subscriptions (lib/loyalty/plans.ts): their own key so they
    // never collide with the website plan above. Not unique: a canceled row
    // stays when the project subscribes again.
    idxSubscriptionMetaLoyalty: index("idx_subscription_meta_loyalty")
      .on(sql`(${table.metadata} ->> 'loyaltyProjectId')`)
      .where(sql`${table.metadata} ->> 'loyaltyProjectId' is not null`),
  })
);

// Admin-built payment for one project (hub Billing › "Payment"). Prices are
// per client, so there's no public plan: the admin picks catalog products
// and/or custom items (one-time or monthly), and the client pays through a
// Stripe Payment Link (never expires, unlike Checkout Sessions). The
// subscription it creates carries metadata { projectId, userId, plan }, which
// the entitlement reads when the price isn't in the catalog. At most one open
// offer per project. `amount` = recurring total per interval (0 when the link
// is one-time only), `setupAmount` = one-time total.
export const projectOffers = pgTable(
  "project_offer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // PlanKey whose features the plan grants ("website:paid", "agency:launch").
    plan: text("plan").notNull(),
    name: text("name").notNull(),
    amount: integer("amount").notNull(), // cents per interval
    interval: text("interval", { enum: ["month", "year"] }).notNull(),
    setupAmount: integer("setup_amount"), // one-time initial payment, cents
    currency: text("currency").notNull().default("usd"),
    stripePriceId: text("stripe_price_id"),
    // The link's line items as shown to the client:
    // [{ name, amount (cents, per unit), quantity, interval: "one_time"|"month"|"year" }]
    items: jsonb("items")
      .$type<{ name: string; amount: number; quantity: number; interval: string }[]>()
      .notNull()
      .default([]),
    stripeSetupPriceId: text("stripe_setup_price_id"),
    stripePaymentLinkId: text("stripe_payment_link_id").notNull(),
    url: text("url").notNull(),
    status: text("status", { enum: ["open", "paid", "canceled"] })
      .notNull()
      .default("open"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    paidAt: timestamp("paid_at"),
  },
  (table) => ({
    idxProjectOfferProject: index("idx_project_offer_project").on(table.projectId),
    uqProjectOfferOpen: uniqueIndex("uq_project_offer_open")
      .on(table.projectId)
      .where(sql`${table.status} = 'open'`),
  })
);

// Mercury invoices for a project's one-time charges (setup, build, custom
// work), sent from Billing › Client plan. Mercury emails the client and hosts
// the pay page (ACH / bank transfer); monthly plans stay on Stripe. Status is
// re-read from Mercury (no invoice webhook): on any Mercury transaction event
// and when Billing is opened. offerId = the Stripe link built in the same go.
export const projectInvoices = pgTable(
  "project_invoice",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    offerId: uuid("offer_id"),
    // Null only between our insert and Mercury's answer.
    mercuryInvoiceId: text("mercury_invoice_id").unique(),
    invoiceNumber: text("invoice_number").notNull(),
    email: text("email").notNull(),
    items: jsonb("items")
      .$type<{ name: string; amount: number; quantity: number; interval: string }[]>()
      .notNull()
      .default([]),
    amount: integer("amount").notNull(), // cents
    currency: text("currency").notNull().default("usd"),
    dueDate: date("due_date").notNull(),
    status: text("status", { enum: ["unpaid", "processing", "paid", "canceled"] })
      .notNull()
      .default("unpaid"),
    paymentPageUrl: text("payment_page_url"),
    pdfUrl: text("pdf_url"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    paidAt: timestamp("paid_at"),
    checkedAt: timestamp("checked_at"),
  },
  (table) => ({
    idxProjectInvoiceProject: index("idx_project_invoice_project").on(table.projectId),
  })
);

// Mirror of Stripe invoices / one-time payments (in_… / pi_…); historical
// rows keep Polar UUIDs.
export const orders = pgTable("order", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  email: text("email").notNull(),
  productId: text("product_id").notNull(),
  billingName: text("billing_name").notNull(),
  subscriptionId: text("subscription_id").notNull(),
  // Stripe invoice billing_reason (subscription_create, subscription_cycle,
  // manual, …) or the legacy Polar values ("purchase", "subscription_create").
  billingReason: text("billing_reason").notNull(),
  totalAmount: integer("total_amount").notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  status: text("status", {
    enum: [...ORDER_STATUSES] as [string, ...string[]],
  })
    .$type<(typeof ORDER_STATUSES)[number]>()
    .notNull(),
  discountAmount: integer("discount_amount").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: jsonb("metadata").$type<unknown>().notNull().default({}),
});

export const webhookEvents = pgTable("webhook_events", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  timestamp: timestamp("timestamp").notNull(),
  type: text("type").notNull(), // e.g. subscription.updated
  createdAt: timestamp("created_at").defaultNow(),
  payload: jsonb("payload").$type<unknown>().notNull(),
});
