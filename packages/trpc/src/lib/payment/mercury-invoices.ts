import "server-only";

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject, projectInvoices, user } from "@workspace/drizzle/schema";

import {
  cancelArInvoice,
  createArCustomer,
  createArInvoice,
  getArInvoice,
  isMercuryInvoicingConfigured,
} from "../mercury";
import { invoiceNumberFor, invoiceStatusFrom, isoDate, toMercuryLineItems } from "../mercury-shared";
import { notificationTemplates } from "../notifications/templates";
import { notify } from "../notifications/notify";
import { createOffer, publicOffer, type OfferInput, type OfferItems } from "./offers";
import { stripe } from "./stripe";

// ─── Mercury invoices for one-time charges ───────────────────────
// The Client plan builder bills one-time items (setup, build, custom work) as
// a Mercury invoice: ACH / bank transfer, no card fees. Monthly items and the
// tier stay a Stripe Payment Link (Mercury has no recurring invoices, and the
// Stripe subscription is what unlocks apps). Creating a Mercury invoice
// emails the client right away, so sendInvoice only runs from the admin's
// "Send invoice" confirm.

type Line = { name: string; amount: number; quantity: number; interval: string };
type InvoiceRow = typeof projectInvoices.$inferSelect;

const badRequest = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

const mercuryError = (error: unknown) =>
  error instanceof TRPCError
    ? error
    : new TRPCError({
        code: "BAD_GATEWAY",
        message: error instanceof Error ? error.message : "Mercury didn't answer.",
      });

/**
 * Splits builder items into the Stripe part (monthly) and the Mercury part
 * (one-time, resolved to name + amount). Catalog prices are re-read from
 * Stripe: names and recurrence never come from the browser.
 */
export async function splitOfferItems(items: OfferItems) {
  const monthly: OfferItems = [];
  const oneTime: Line[] = [];
  for (const item of items) {
    if (item.kind === "custom") {
      if (item.interval === "one_time") {
        oneTime.push({ name: item.name, amount: item.unitAmount, quantity: item.quantity, interval: "one_time" });
      } else monthly.push(item);
      continue;
    }
    const price = await stripe.prices.retrieve(item.priceId, { expand: ["product"] });
    if (!price.active) throw badRequest(`Price ${item.priceId} isn't active in Stripe.`);
    if (price.recurring) {
      monthly.push(item);
      continue;
    }
    if (price.currency !== "usd") throw badRequest("Mercury invoices are in US dollars only.");
    const name = typeof price.product === "object" && "name" in price.product ? price.product.name : "Item";
    oneTime.push({ name, amount: item.unitAmount, quantity: item.quantity, interval: "one_time" });
  }
  return { monthly, oneTime };
}

/** Who the invoice goes to: the project owner's email, like the Stripe link. */
async function billingContact(projectId: string) {
  const [row] = await db
    .select({
      name: hubProject.name,
      repo: hubProject.repo,
      email: user.email,
      mercuryCustomerId: hubProject.mercuryCustomerId,
    })
    .from(hubProject)
    .leftJoin(user, eq(user.id, hubProject.githubConnectedUserId))
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
  if (!row.email) throw badRequest("This project has no owner email to send the invoice to.");
  return { name: row.name || row.repo, email: row.email, mercuryCustomerId: row.mercuryCustomerId };
}

const total = (lines: Line[]) => lines.reduce((sum, line) => sum + line.amount * line.quantity, 0);

const assertConfigured = async () => {
  if (!(await isMercuryInvoicingConfigured())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Mercury invoicing is not connected." });
  }
};

/** What the confirm step shows. Nothing is created. */
export async function previewInvoice(input: { projectId: string; items: OfferItems; dueDate: string }) {
  await assertConfigured();
  const [{ oneTime, monthly }, contact] = await Promise.all([
    splitOfferItems(input.items),
    billingContact(input.projectId),
  ]);
  return {
    email: contact.email,
    name: contact.name,
    lines: oneTime,
    total: total(oneTime),
    dueDate: input.dueDate,
    hasMonthly: monthly.length > 0,
  };
}

/**
 * Creates the Mercury invoice, which emails the client. The row goes in first
 * so its id gives the invoice number (a retry can't double-bill); a failed
 * create removes it again.
 */
async function sendInvoice(input: {
  projectId: string;
  lines: Line[];
  dueDate: string;
  offerId: string | null;
  note: string;
  createdBy: string;
}) {
  await assertConfigured();
  if (input.lines.length === 0) throw badRequest("Add a one-time item to invoice.");
  const contact = await billingContact(input.projectId);

  let customerId = contact.mercuryCustomerId;
  if (!customerId) {
    customerId = (await createArCustomer({ name: contact.name, email: contact.email }).catch((error) => {
      throw mercuryError(error);
    })).id;
    await db.update(hubProject).set({ mercuryCustomerId: customerId }).where(eq(hubProject.id, input.projectId));
  }

  const id = randomUUID();
  const invoiceNumber = invoiceNumberFor(id);
  await db.insert(projectInvoices).values({
    id,
    projectId: input.projectId,
    offerId: input.offerId,
    invoiceNumber,
    email: contact.email,
    items: input.lines,
    amount: total(input.lines),
    dueDate: input.dueDate,
    createdBy: input.createdBy,
  });

  try {
    const invoice = await createArInvoice({
      customerId,
      invoiceNumber,
      invoiceDate: isoDate(),
      dueDate: input.dueDate,
      lineItems: toMercuryLineItems(input.lines),
      internalNote: input.note,
    });
    const [row] = await db
      .update(projectInvoices)
      .set({
        mercuryInvoiceId: invoice.id,
        status: invoiceStatusFrom(invoice.status),
        paymentPageUrl: invoice.paymentPageUrl,
        pdfUrl: invoice.pdfUrl,
        checkedAt: new Date(),
      })
      .where(eq(projectInvoices.id, id))
      .returning();
    return row!;
  } catch (error) {
    await db.delete(projectInvoices).where(eq(projectInvoices.id, id));
    throw mercuryError(error);
  }
}

/**
 * The builder's submit when one-time items go to Mercury: the Stripe link for
 * the tier + monthly items (only if there are any, so a one-time-only plan
 * leaves the current link alone), then the Mercury invoice. The link goes
 * first: it sends nothing, so a failed invoice can simply be retried.
 */
export async function createOfferWithInvoice(input: OfferInput & { dueDate: string }) {
  await assertConfigured();
  const { monthly, oneTime } = await splitOfferItems(input.items);
  if (oneTime.length === 0) throw badRequest("Add a one-time item to invoice, or bill with Stripe.");

  const offer = input.tier || monthly.length > 0 ? await createOffer({ ...input, items: monthly }) : null;
  const invoice = await sendInvoice({
    projectId: input.projectId,
    lines: oneTime,
    dueDate: input.dueDate,
    offerId: offer?.id ?? null,
    note: `Hub project ${input.projectId}: ${input.name}`,
    createdBy: input.createdBy,
  });
  return { offer: offer ? publicOffer(offer) : null, invoice: publicInvoice(invoice) };
}

export const publicInvoice = (row: InvoiceRow) => ({
  id: row.id,
  number: row.invoiceNumber,
  email: row.email,
  items: row.items,
  amount: row.amount,
  currency: row.currency,
  dueDate: row.dueDate,
  status: row.status,
  paymentPageUrl: row.paymentPageUrl,
  pdfUrl: row.pdfUrl,
  createdAt: row.createdAt,
  paidAt: row.paidAt,
});

const OPEN = ["unpaid", "processing"] as const;
const SYNC_EVERY_MS = 60_000;

/**
 * Re-reads open invoices from Mercury (there is no invoice webhook) and
 * notifies the project when one is paid. One project, or all of them (the
 * Mercury transaction webhook). `stale` skips rows checked in the last minute.
 */
export async function syncOpenInvoices(opts: { projectId?: string; stale?: boolean } = {}) {
  if (!(await isMercuryInvoicingConfigured())) return [];
  const rows = await db
    .select()
    .from(projectInvoices)
    .where(
      and(
        inArray(projectInvoices.status, [...OPEN]),
        isNotNull(projectInvoices.mercuryInvoiceId),
        opts.projectId ? eq(projectInvoices.projectId, opts.projectId) : undefined
      )
    );
  const due = opts.stale
    ? rows.filter((row) => !row.checkedAt || Date.now() - row.checkedAt.getTime() > SYNC_EVERY_MS)
    : rows;

  const changed: InvoiceRow[] = [];
  for (const row of due) {
    try {
      const invoice = await getArInvoice(row.mercuryInvoiceId!);
      const status = invoiceStatusFrom(invoice.status);
      const paid = status === "paid" && row.status !== "paid";
      const [next] = await db
        .update(projectInvoices)
        .set({
          status,
          paymentPageUrl: invoice.paymentPageUrl,
          pdfUrl: invoice.pdfUrl ?? row.pdfUrl,
          checkedAt: new Date(),
          ...(paid ? { paidAt: new Date() } : {}),
        })
        .where(eq(projectInvoices.id, row.id))
        .returning();
      if (status !== row.status) changed.push(next!);
      if (paid) {
        void notify(
          { projectId: row.projectId },
          notificationTemplates["billing.invoice_paid"].build({
            invoiceId: row.id,
            amountCents: row.amount,
            currency: row.currency,
            number: row.invoiceNumber,
          })
        );
      }
    } catch (error) {
      console.error("[mercury-invoices] sync failed", row.id, error);
    }
  }
  return changed;
}

/** A project's Mercury invoices, newest first, open ones refreshed. */
export async function listInvoices(projectId: string, opts: { openOnly?: boolean } = {}) {
  await syncOpenInvoices({ projectId, stale: true });
  const rows = await db
    .select()
    .from(projectInvoices)
    .where(
      and(
        eq(projectInvoices.projectId, projectId),
        isNotNull(projectInvoices.mercuryInvoiceId),
        opts.openOnly ? inArray(projectInvoices.status, [...OPEN]) : undefined
      )
    )
    .orderBy(desc(projectInvoices.createdAt))
    .limit(50);
  return rows.map(publicInvoice);
}

/** Cancels an unpaid invoice in Mercury (can't be undone). */
export async function cancelInvoice(projectId: string, invoiceId: string) {
  await assertConfigured();
  const [row] = await db
    .select()
    .from(projectInvoices)
    .where(and(eq(projectInvoices.id, invoiceId), eq(projectInvoices.projectId, projectId)))
    .limit(1);
  if (!row?.mercuryInvoiceId) throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
  if (row.status !== "unpaid") throw badRequest("Only unpaid invoices can be canceled.");
  await cancelArInvoice(row.mercuryInvoiceId).catch((error) => {
    throw mercuryError(error);
  });
  const [next] = await db
    .update(projectInvoices)
    .set({ status: "canceled", paymentPageUrl: null, checkedAt: new Date() })
    .where(eq(projectInvoices.id, row.id))
    .returning();
  return publicInvoice(next!);
}
