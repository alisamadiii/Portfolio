import "server-only";

import { readAccountToken, sealAccountToken } from "@workspace/auth/tokens";

import { signScopedToken, verifyScopedToken } from "../../cms/edit-token";
import { API_URL } from "../../loyalty/token";
import { wixResumeCheckout, type WixCheckoutUrls } from "./wix";

// The Checkout button for a Wix store. Wix's hosted checkout URL carries a
// 5-minute session token, so a link pasted in a chat is dead by the time many
// visitors tap it (blank skeleton page). The button points at our own
// /api/widget/checkout/<token> instead: on every click the visitor identity is
// refreshed and a fresh hosted URL is built. The token is HMAC-signed and
// carries the visitor's refresh token sealed with the auth secret.

const SCOPE = "chat-checkout";
const TTL_SECONDS = 14 * 24 * 60 * 60;

export type CheckoutLinkPayload = {
  clientId: string;
  checkoutId: string;
  operationId: string | null;
  /** Sealed Wix refresh token of the visitor who owns the cart. */
  visitor: string;
  siteUrl: string | null;
  listingUrl: string | null;
};

const secret = () => {
  const s = process.env.EDIT_TOKEN_SECRET;
  if (!s) throw new Error("EDIT_TOKEN_SECRET is not set");
  return s;
};

export async function wixCheckoutLink(input: Omit<CheckoutLinkPayload, "visitor"> & { refreshToken: string }) {
  const { refreshToken, ...rest } = input;
  const payload: CheckoutLinkPayload = { ...rest, visitor: await sealAccountToken(refreshToken) };
  return `${API_URL}/api/widget/checkout/${signScopedToken({ scope: SCOPE, ...payload }, secret(), TTL_SECONDS)}`;
}

/** The hosted checkout URL for a link token, or null when the token is bad/expired or Wix refuses. */
export async function openCheckoutLink(token: string): Promise<string | null> {
  const p = verifyScopedToken<CheckoutLinkPayload>(token, SCOPE, process.env.EDIT_TOKEN_SECRET, { maxTtlSeconds: TTL_SECONDS });
  if (!p) return null;
  const refreshToken = await readAccountToken(p.visitor);
  if (!refreshToken) return null;
  const urls: WixCheckoutUrls = { siteUrl: p.siteUrl, listingUrl: p.listingUrl };
  try {
    return await wixResumeCheckout(p.clientId, refreshToken, p.checkoutId, p.operationId, urls);
  } catch (error) {
    console.error(`[ai-chat] checkout link failed for ${p.checkoutId}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
