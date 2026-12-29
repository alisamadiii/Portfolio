import "server-only";

import type {
  MercuryArCustomer,
  MercuryArInvoice,
  MercuryInvite,
  MercuryRecipient,
  MercuryTransaction,
} from "./mercury-shared";

// ─── Mercury API client (server) ─────────────────────────────────
// One token, MERCURY_API_TOKEN, for partner payouts (recipients, invites,
// transactions) and client invoices (accounts, AR). Invoicing needs a Read
// and Write token bound to allowlisted IPs (the api server's); scopes can't
// be added to an existing token, so a payouts-only token simply leaves
// invoicing off (isMercuryInvoicingConfigured finds no account).
// MERCURY_API_BASE points local runs at the sandbox
// (https://api-sandbox.mercury.com/api/v1).
// Tokens unused for 45 days are deleted by Mercury; approvals keep it alive.

const BASE = () => (process.env.MERCURY_API_BASE || "https://api.mercury.com/api/v1").replace(/\/$/, "");

export const isMercuryConfigured = () => Boolean(process.env.MERCURY_API_TOKEN);


/** Mercury wants the "secret-token:" prefix in the header; the dashboard shows the token with it, people paste it without. */
const bearer = (token: string) => (token.startsWith("secret-token:") ? token : `secret-token:${token}`);

async function mercuryFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = process.env.MERCURY_API_TOKEN?.trim();
  if (!token) throw new Error("MERCURY_API_TOKEN is not set");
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

type MercuryAccount = { id: string; kind: string; status: string; name: string };

// The checking account invoices pay into, found once per process. A token
// without the accounts scope (403) means invoicing is off; retried after
// 5 minutes so a new token is picked up without a restart.
let account: { id: string | null; at: number } | null = null;
const ACCOUNT_RETRY_MS = 5 * 60_000;

async function invoiceAccountId(): Promise<string | null> {
  if (!isMercuryConfigured()) return null;
  if (account && (account.id || Date.now() - account.at < ACCOUNT_RETRY_MS)) return account.id;
  try {
    const { accounts } = await mercuryFetch<{ accounts: MercuryAccount[] }>("/accounts");
    const live = accounts.filter((a) => a.status === "active");
    const id = (live.find((a) => a.kind === "checking") ?? null)?.id ?? null;
    account = { id, at: Date.now() };
  } catch (error) {
    console.warn("[mercury] invoicing off:", error instanceof Error ? error.message : error);
    account = { id: null, at: Date.now() };
  }
  return account.id;
}

/** Invoicing works when the token can read accounts and there is an active checking account. */
export const isMercuryInvoicingConfigured = async () => Boolean(await invoiceAccountId());

const ar = mercuryFetch;

export const createArCustomer = (input: { name: string; email: string }) =>
  ar<MercuryArCustomer>("/ar/customers", { method: "POST", body: JSON.stringify(input) });

/**
 * Creates AND emails the invoice (SendNow): Mercury can't send a DontSend
 * invoice later, so this is only called after the admin confirms. ACH debit
 * and bank transfer only (card would need Stripe connected inside Mercury).
 */
export const createArInvoice = async (input: {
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
      destinationAccountId: await invoiceAccountId(),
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
