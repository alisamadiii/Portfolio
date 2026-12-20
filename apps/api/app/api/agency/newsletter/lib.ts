import { createHmac, timingSafeEqual } from "node:crypto";

import { UseSendError, usesendFetch } from "@workspace/email/usesend";

// ─── Newsletter constants ───────────────────────────────────────
// The agency newsletter's contacts live in the useSend contact book below.
// The blog's "Get new notes by email" form adds to it (agency/send route);
// the unsubscribe link in sent broadcasts removes.

export const AGENCY_SITE = "https://www.alisamadii.com";

const contactBook = () => {
  const id = process.env.USESEND_CONTACT_BOOK_ID;
  if (!id) throw new Error("Missing USESEND_CONTACT_BOOK_ID in environment");
  return id;
};

// Upsert-by-email into the newsletter contact book. Create first (covers the
// common case); an existing contact answers with a conflict, at which point
// the contactId is resolved by email and patched.
export async function setSubscription(email: string, subscribed: boolean) {
  const book = contactBook();
  const base = `/api/v1/contactBooks/${encodeURIComponent(book)}/contacts`;

  try {
    await usesendFetch(base, { method: "POST", body: { email, subscribed } });
    return;
  } catch (error) {
    // Anything but a duplicate-contact conflict is a real failure.
    if (!(error instanceof UseSendError) || error.status >= 500) throw error;
  }

  const contacts = await usesendFetch<
    { id: string; email: string }[] | { contacts: { id: string; email: string }[] }
  >(base, { query: { emails: email } });
  const list = Array.isArray(contacts) ? contacts : contacts.contacts;
  const contact = list?.find(
    (c) => c.email.toLowerCase() === email.toLowerCase()
  );
  if (!contact) {
    throw new Error(`useSend contact not found for ${email}`);
  }

  await usesendFetch(`${base}/${encodeURIComponent(contact.id)}`, {
    method: "PATCH",
    body: { subscribed },
  });
}

// ─── Signed tokens (no DB) ──────────────────────────────────────
// token = base64url(email) + "." + expiryMs + "." + base64url(hmac)
// hmac = SHA-256(email + "." + expiryMs, INTERNAL_API_SECRET)
// expiryMs = 0 → never expires (unsubscribe links).

const secret = () => {
  const s = process.env.INTERNAL_API_SECRET;
  if (!s) throw new Error("Missing INTERNAL_API_SECRET in environment");
  return s;
};

const hmac = (payload: string) =>
  createHmac("sha256", secret()).update(payload).digest("base64url");

// Counterpart of verifyToken: the format broadcast unsubscribe links use.
export const signToken = (email: string, ttlMs: number) => {
  const exp = ttlMs > 0 ? Date.now() + ttlMs : 0;
  const sig = hmac(`${email}.${exp}`);
  return `${Buffer.from(email).toString("base64url")}.${exp}.${sig}`;
};

export const verifyToken = (token: string): string | null => {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [emailB64, expStr, sig] = parts as [string, string, string];

  let email: string;
  try {
    email = Buffer.from(emailB64, "base64url").toString("utf8");
  } catch {
    return null;
  }

  const exp = Number(expStr);
  if (!Number.isFinite(exp)) return null;
  if (exp !== 0 && Date.now() > exp) return null;

  const expected = hmac(`${email}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return email;
};
