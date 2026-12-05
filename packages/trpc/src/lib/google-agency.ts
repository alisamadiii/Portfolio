import "server-only";

import { TRPCError } from "@trpc/server";

// ─── Agency Google credential ────────────────────────────────────
// One refresh token for the agency's own Google account (the "Ali Samadii
// LLC" Analytics account + its Search Console), same shape as lib/google-ads:
// minted once in OAuth Playground with the hub's Google OAuth client
// (GOOGLE_CLIENT_ID/SECRET) and the analytics.edit, analytics.readonly,
// webmasters and siteverification scopes.
// The hub uses it to create GA4 properties for client sites, read them, and
// verify + add those sites to Search Console, so clients never link Google.

export const isAgencyGoogleConfigured = () =>
  Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_ANALYTICS_REFRESH_TOKEN &&
      process.env.GOOGLE_ANALYTICS_ACCOUNT_ID
  );

/** GA account the hub creates client properties under, digits only. */
export const agencyGaAccountId = () => (process.env.GOOGLE_ANALYTICS_ACCOUNT_ID ?? "").replace(/\D/g, "");

/** The Google account behind the token, for "add us as Viewer" copy. */
export const agencyGaEmail = () => process.env.GOOGLE_ANALYTICS_EMAIL || null;

/** Reporting time zone for new properties. `||`: an empty env line falls back too. */
export const agencyGaTimeZone = () => process.env.GOOGLE_ANALYTICS_TIME_ZONE || "America/New_York";

let cachedToken: { value: string; expiresAt: number } | null = null;

export async function getAgencyGoogleToken(): Promise<string> {
  if (!isAgencyGoogleConfigured()) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "The agency Google account isn't configured on this server.",
    });
  }
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_ANALYTICS_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: `Agency Google sign-in failed (${res.status}): ${(await res.text()).slice(0, 300)}`,
    });
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}
