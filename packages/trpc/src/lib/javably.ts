import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";

// Javably (www.javably.com, Ali's reviews SaaS) inside the hub. The api provisions the hub
// user's Javably account server-to-server, then the hub frames www.javably.com with a
// one-time SSO token (Javably's cookies are SameSite=None + Partitioned for the frame).
// One shared secret (JAVABLY_CLIENTHUB_SECRET = Javably's CLIENTHUB_SECRET). Mirror of
// javably server/lib/clienthub-sign.ts: change both together.

const SSO_TTL_MS = 60 * 1000;

/** Javably's address, for the API calls and the iframe. */
export const javablyUrl = () => (process.env.JAVABLY_URL || "https://www.javably.com").replace(/\/$/, "");

const secret = () => process.env.JAVABLY_CLIENTHUB_SECRET ?? "";
export const isJavablyConfigured = () => Boolean(secret());

const mac = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export type JavablyProvisionInput = {
  hubUserId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  image: string | null;
  google: { accountId: string } | null;
  passwordHash: string | null;
};

/** Creates or links the Javably account. Idempotent: same user → same Javably id. */
export async function provisionJavablyUser(input: JavablyProvisionInput): Promise<{ userId: string; created: boolean }> {
  if (!isJavablyConfigured()) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Javably isn't connected yet (JAVABLY_CLIENTHUB_SECRET)." });
  }
  const body = JSON.stringify(input);
  const timestamp = Date.now();
  let res: Response;
  try {
    res = await fetch(`${javablyUrl()}/api/clienthub/provision`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-clienthub-timestamp": String(timestamp),
        "x-clienthub-signature": mac(`${timestamp}.${body}`),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new TRPCError({ code: "BAD_GATEWAY", message: "Javably is unreachable. Try again in a moment." });
  }
  const json = (await res.json().catch(() => ({}))) as { userId?: string; created?: boolean; error?: string };
  if (!res.ok || !json.userId) {
    throw new TRPCError({
      code: res.status === 409 ? "CONFLICT" : "BAD_GATEWAY",
      message: json.error || `Javably couldn't set up your account (${res.status}).`,
    });
  }
  return { userId: json.userId, created: Boolean(json.created) };
}

/** Signs the person in on Javably, once, within 60 s; then `next` (a Javably path) or home. */
export function javablySsoUrl(javablyUserId: string, email: string, next?: string, now = Date.now()): string {
  const payload = { uid: javablyUserId, email, nonce: randomBytes(16).toString("base64url"), exp: now + SSO_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const token = `${body}.${mac(`sso.${body}`)}`;
  return `${javablyUrl()}/api/auth/clienthub/sso?token=${encodeURIComponent(token)}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
}
