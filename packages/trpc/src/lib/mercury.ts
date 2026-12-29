import "server-only";

import type {
  MercuryArCustomer,
  MercuryArInvoice,
  MercuryInvite,
  MercuryRecipient,
  MercuryTransaction,
} from "./mercury-shared";

// ─── Mercury API client (server) ─────────────────────────────────
// A Custom API token with recipients (read + invite) and transactions (read)
// scopes only: nothing here can move money. MERCURY_API_BASE points local
// runs at the sandbox (https://api-sandbox.mercury.com/api/v1).
// Tokens unused for 45 days are deleted by Mercury; approvals keep it alive.
//
// Invoicing uses its own token, MERCURY_INVOICE_TOKEN: creating invoices
// needs a Read & Write token bound to allowlisted IPs (the api server's), so
// the payouts token above stays read/invite only. MERCURY_INVOICE_ACCOUNT_ID
// is the checking account invoices pay into.

const BASE = () => (process.env.MERCURY_API_BASE || "https://api.mercury.com/api/v1").replace(/\/$/, "");

export const isMercuryConfigured = () => Boolean(process.env.MERCURY_API_TOKEN);

export const isMercuryInvoicingConfigured = () =>
  Boolean(process.env.MERCURY_INVOICE_TOKEN?.trim() && process.env.MERCURY_INVOICE_ACCOUNT_ID?.trim());

type TokenEnv = "MERCURY_API_TOKEN" | "MERCURY_INVOICE_TOKEN";

/** Mercury wants the "secret-token:" prefix in the header; the dashboard shows the token with it, people paste it without. */
const bearer = (token: string) => (token.startsWith("secret-token:") ? token : `secret-token:${token}`);

async function mercuryFetch<T>(path: string, init?: RequestInit, tokenEnv: TokenEnv = "MERCURY_API_TOKEN"): Promise<T> {
  const token = process.env[tokenEnv]?.trim();
  if (!token) throw new Error(`${tokenEnv} is not set`);
  const res = await fetch(`${BASE()}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${bearer(token)}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Mercury ${res.status}: ${text.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/**
 * Invites someone to add their own bank details (and W-9) on Mercury's
 * form. Mercury emails the link; `recipientId` re-invites an existing recipient.
 */
export const createRecipientInvite = (input: {
  name: string;
  contactEmail: string;
  recipientId?: string | null;
  notes?: string;
}) =>
  mercuryFetch<MercuryInvite>("/recipients/invites", {
    method: "POST",
    body: JSON.stringify({
      name: input.name,
      contactEmail: input.contactEmail,
      paymentMethods: ["ach"],
      requireTaxDocument: true,
      sendEmail: true,
      organizationNameOnRequest: "Ali Samadii LLC",
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.recipientId ? { recipientId: input.recipientId } : {}),
    }),
  });

export const getRecipientInvite = (inviteId: string) =>
  mercuryFetch<MercuryInvite>(`/recipients/invites/${encodeURIComponent(inviteId)}`);

export const getRecipient = (recipientId: string) =>
  mercuryFetch<MercuryRecipient>(`/recipient/${encodeURIComponent(recipientId)}`);

export const getTransaction = (transactionId: string) =>
  mercuryFetch<MercuryTransaction>(`/transaction/${encodeURIComponent(transactionId)}`);

// ─── Invoicing ───────────────────────────────────────────────────

const ar = <T>(path: string, init?: RequestInit) => mercuryFetch<T>(path, init, "MERCURY_INVOICE_TOKEN");

export const createArCustomer = (input: { name: string; email: string }) =>
  ar<MercuryArCustomer>("/ar/customers", { method: "POST", body: JSON.stringify(input) });

/**
 * Creates AND emails the invoice (SendNow): Mercury can't send a DontSend
 * invoice later, so this is only called after the admin confirms. ACH debit
 * and bank transfer only (card would need Stripe connected inside Mercury).
 */
export const createArInvoice = (input: {
  customerId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  lineItems: { name: string; unitPrice: number; quantity: number }[];
  internalNote?: string;
}) =>
  ar<MercuryArInvoice>("/ar/invoices", {
    method: "POST",
    body: JSON.stringify({
      ...input,
      destinationAccountId: process.env.MERCURY_INVOICE_ACCOUNT_ID?.trim(),
      ccEmails: [],
      creditCardEnabled: false,
      achDebitEnabled: true,
      useRealAccountNumber: false,
      sendEmailOption: "SendNow",
      autoRemindersEnabled: true,
    }),
  });

export const getArInvoice = (invoiceId: string) => ar<MercuryArInvoice>(`/ar/invoices/${encodeURIComponent(invoiceId)}`);

/** Unpaid invoices only; can't be undone. */
export const cancelArInvoice = (invoiceId: string) =>
  ar<MercuryArInvoice>(`/ar/invoices/${encodeURIComponent(invoiceId)}/cancel`, { method: "POST" });
