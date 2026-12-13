import "server-only";

import { urls } from "@workspace/ui/lib/company";

import { signLoyaltyToken, verifyLoyaltyToken } from "./token-shared";

// Server side of the loyalty links. LOYALTY_TOKEN_SECRET signs them (falls
// back to INTERNAL_API_SECRET so local dev works without a new env).

const secret = () => {
  const s = process.env.LOYALTY_TOKEN_SECRET || process.env.INTERNAL_API_SECRET;
  if (!s) throw new Error("LOYALTY_TOKEN_SECRET is not set");
  return s;
};

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");
const HUB_URL = urls.cms.replace(/\/$/, "");

export const memberToken = (memberId: string) => signLoyaltyToken("member", { memberId }, secret());
export const readMemberToken = (token: string) => verifyLoyaltyToken("member", token, secret());
export const staffToken = (projectId: string, v: number) => signLoyaltyToken("staff", { projectId, v }, secret());
export const readStaffToken = (token: string) => verifyLoyaltyToken("staff", token, secret());

/** The hosted sign-up page (the counter QR): /<project slug>. */
export const joinUrl = (slug: string) => `${HUB_URL}/${slug}`;
/** One customer's web card. The token alone finds the card; a stale slug redirects. */
export const cardUrl = (memberId: string, slug: string) => `${HUB_URL}/${slug}/card/${memberToken(memberId)}`;
export const scannerUrl = (projectId: string, v: number) => `${HUB_URL}/s/${staffToken(projectId, v)}`;
export const applePassUrl = (memberId: string) => `${API_URL}/api/wallet/apple/pass/${memberToken(memberId)}`;
export const googleSaveUrl = (memberId: string) => `${API_URL}/api/wallet/google/save/${memberToken(memberId)}`;
