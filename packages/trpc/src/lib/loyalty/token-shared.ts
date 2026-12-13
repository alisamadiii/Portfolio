import { createHmac, timingSafeEqual } from "crypto";

// Signed loyalty links (same HMAC format the old reply links used):
// base64url(payload).base64url(HMAC-SHA256). Two purposes, each with its own
// prefix so one never verifies as the other:
//  - staff:  the scanner link (/s/<token>); `v` = hub_loyalty_settings.scannerVersion,
//            so "Reset scanner link" kills every older link. No expiry.
//  - member: one customer's card (/<slug>/card/<token>, the .pkpass and Google save
//            links). No expiry: the card lives in the customer's Wallet.

const PURPOSES = { staff: "loyalty-staff:", member: "loyalty-member:" } as const;
type Purpose = keyof typeof PURPOSES;

export type StaffPayload = { projectId: string; v: number };
export type MemberPayload = { memberId: string };
type PayloadFor<P extends Purpose> = P extends "staff" ? StaffPayload : MemberPayload;

const sign = (purpose: Purpose, body: string, secret: string) =>
  createHmac("sha256", PURPOSES[purpose] + secret).update(body).digest();

export function signLoyaltyToken<P extends Purpose>(purpose: P, payload: PayloadFor<P>, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(purpose, body, secret).toString("base64url")}`;
}

/** The payload, or null when tampered, malformed or signed for the other purpose. */
export function verifyLoyaltyToken<P extends Purpose>(purpose: P, token: string, secret: string): PayloadFor<P> | null {
  const [body, sig] = (token ?? "").split(".");
  if (!body || !sig) return null;
  const expected = sign(purpose, body, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (purpose === "staff") {
    if (typeof payload?.projectId !== "string" || typeof payload.v !== "number") return null;
  } else if (typeof payload?.memberId !== "string") {
    return null;
  }
  return payload as PayloadFor<P>;
}
