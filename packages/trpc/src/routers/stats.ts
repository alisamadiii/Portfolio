import type Stripe from "stripe";
import { count, gte, inArray, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { source, subscriptions, user } from "@workspace/drizzle/schema";

import { adminProcedure, createTRPCRouter } from "../init";
import { stripe } from "../lib/payment/stripe";

// Revenue comes straight from Stripe: the order table only mirrors product
// invoices (client project invoices are skipped by the webhook), so it can't
// tell the whole story. One Stripe account covers products and clients.
let paidCache: { at: number; invoices: Stripe.Invoice[] } | null = null;
const listPaidInvoices = async () => {
  if (paidCache && Date.now() - paidCache.at < 60_000) return paidCache.invoices;
  const invoices: Stripe.Invoice[] = [];
  for await (const invoice of stripe.invoices.list({ status: "paid", limit: 100 })) {
    if (invoice.amount_paid > 0 && !isJavably(invoice)) invoices.push(invoice);
  }
  paidCache = { at: Date.now(), invoices };
  return invoices;
};

// Javably (javably.com) shares this Stripe account; its revenue isn't the agency's.
const isJavably = (invoice: Stripe.Invoice) =>
  invoice.parent?.subscription_details?.metadata?.app === "javably" ||
  invoice.metadata?.app === "javably";

const paidAt = (invoice: Stripe.Invoice) =>
  new Date((invoice.status_transitions?.paid_at ?? invoice.created) * 1000);

// Client project subs carry a name in metadata; products fall back to the line.
const invoiceLabel = (invoice: Stripe.Invoice) =>
  invoice.parent?.subscription_details?.metadata?.name ||
  invoice.metadata?.name ||
  invoice.lines?.data?.[0]?.description ||
  null;

export const statsRouter = createTRPCRouter({
  overview: adminProcedure.query(async () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const live = inArray(subscriptions.status, ["active", "trialing"]);

    const [usersTotal, usersRecent, paid, subsLive, sourcesTotal] =
      await Promise.all([
        db.select({ count: count() }).from(user),
        db
          .select({ count: count() })
          .from(user)
          .where(gte(user.createdAt, thirtyDaysAgo)),
        listPaidInvoices(),
        db
          .select({
            total: count(),
            // Client website rows have metadata.projectId set.
            clients: sql<number>`count(*) filter (where ${subscriptions.metadata} ->> 'projectId' is not null)`.mapWith(Number),
          })
          .from(subscriptions)
          .where(live),
        db.select({ count: count() }).from(source),
      ]);

    const total = subsLive[0]?.total ?? 0;
    const clients = subsLive[0]?.clients ?? 0;

    return {
      users: {
        total: usersTotal[0]?.count ?? 0,
        last30d: usersRecent[0]?.count ?? 0,
      },
      orders: {
        paidCount: paid.length,
        paidRevenue: paid.reduce((sum, i) => sum + i.amount_paid, 0),
      },
      subscriptions: {
        active: total,
        clients,
        products: total - clients,
      },
      sources: {
        total: sourcesTotal[0]?.count ?? 0,
      },
    };
  }),

  /** Paid revenue per month for the last 12 months, oldest first, zero-filled. */
  revenueByMonth: adminProcedure.query(async () => {
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCMonth(start.getUTCMonth() - 11);

    const byMonth = new Map<string, number>();
    for (const invoice of await listPaidInvoices()) {
      const at = paidAt(invoice);
      if (at < start) continue;
      const key = at.toISOString().slice(0, 7);
      byMonth.set(key, (byMonth.get(key) ?? 0) + invoice.amount_paid);
    }

    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(start);
      d.setUTCMonth(d.getUTCMonth() + i);
      const key = d.toISOString().slice(0, 7);
      return { month: key, revenue: byMonth.get(key) ?? 0 };
    });
  }),

  /** Latest Stripe invoices (products and client projects), drafts and $0 skipped. */
  recentOrders: adminProcedure
    .input(
      z
        .object({ limit: z.number().min(1).max(20).default(8) })
        .optional()
    )
    .query(async ({ input }) => {
      const limit = input?.limit ?? 8;
      const page = await stripe.invoices.list({ limit: 50 });

      return page.data
        .filter((i) => i.status !== "draft" && i.status !== "void" && i.total > 0 && !isJavably(i))
        .slice(0, limit)
        .map((i) => ({
          id: i.id ?? "",
          email: i.customer_email ?? "",
          billingName: i.customer_name,
          productName: invoiceLabel(i),
          totalAmount: i.status === "paid" ? i.amount_paid : i.amount_due,
          status: i.status ?? "open",
          createdAt: new Date(i.created * 1000),
        }));
    }),
});
