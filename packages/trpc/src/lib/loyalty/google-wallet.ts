import "server-only";

import { SignJWT, importPKCS8 } from "jose";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";

import { publicObjectUrl } from "../r2";
import type { PassMember } from "./apple-pass";
import type { LoyaltyProject } from "./settings";
import { API_URL, cardUrl } from "./token";

// Google Wallet loyalty passes through the Wallet REST API, signed with the
// agency's service account (GOOGLE_WALLET_SA = base64 of its JSON key). One
// loyaltyClass per project, one loyaltyObject per member. "Save to Google
// Wallet" is a signed JWT link; stamp changes PATCH the object and Google
// pushes them to the phone. Google dropped geo notifications, so no locations.

const WALLET_API = "https://walletobjects.googleapis.com/walletobjects/v1";
const SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";

type ServiceAccount = { client_email: string; private_key: string };

export const isGoogleWalletConfigured = () => Boolean(process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_WALLET_SA);

const serviceAccount = (): ServiceAccount =>
  JSON.parse(Buffer.from(process.env.GOOGLE_WALLET_SA!, "base64").toString("utf8")) as ServiceAccount;

const issuer = () => process.env.GOOGLE_WALLET_ISSUER_ID!;
const compact = (uuid: string) => uuid.replace(/-/g, "");
export const googleClassId = (projectId: string) => `${issuer()}.loyalty_${compact(projectId)}`;
export const googleObjectId = (memberId: string) => `${issuer()}.member_${compact(memberId)}`;

let tokenCache: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  const sa = serviceAccount();
  const key = await importPKCS8(sa.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`Google Wallet token ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = { token: json.access_token, exp: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

const api = async (method: string, path: string, body?: unknown) =>
  fetch(`${WALLET_API}${path}`, {
    method,
    headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

/** The logo Google shows on the pass: the business logo, else a letter tile our api renders. */
const programLogoUrl = (design: LoyaltyDesign, project: LoyaltyProject) =>
  publicObjectUrl(design.logoKey ?? project.logoKey) ?? `${API_URL}/api/wallet/logo/${project.id}`;

function classBody(design: LoyaltyDesign, project: LoyaltyProject, reviewUrl: string | null) {
  const businessName = project.name?.trim() || "Loyalty card";
  return {
    id: googleClassId(project.id),
    issuerName: businessName,
    programName: design.cardName.trim() || businessName,
    programLogo: { sourceUri: { uri: programLogoUrl(design, project) }, contentDescription: { defaultValue: { language: "en-US", value: businessName } } },
    hexBackgroundColor: design.cardColor,
    reviewStatus: "UNDER_REVIEW",
    countryCode: "US",
    ...(reviewUrl
      ? { linksModuleData: { uris: [{ uri: reviewUrl, description: "Leave us a Google review", id: "review" }] } }
      : {}),
  };
}

function objectBody(member: PassMember, design: LoyaltyDesign, project: Pick<LoyaltyProject, "id" | "slug">) {
  const stamps = Math.min(member.stamps, design.stampsRequired);
  const full = member.stamps >= design.stampsRequired;
  return {
    id: googleObjectId(member.id),
    classId: googleClassId(project.id),
    state: "ACTIVE",
    accountId: member.serial,
    accountName: member.name,
    loyaltyPoints: { label: "Stamps", balance: { string: `${stamps}/${design.stampsRequired}` } },
    barcode: { type: "QR_CODE", value: member.serial, alternateText: member.serial },
    textModulesData: [
      { id: "reward", header: full ? "Reward ready" : "Reward", body: design.rewardText },
    ],
    linksModuleData: { uris: [{ uri: cardUrl(member.id, project.slug), description: "Open my card", id: "card" }] },
  };
}

/** Create or update the project's class (on publish and before every save link). */
export async function upsertGoogleClass(design: LoyaltyDesign, project: LoyaltyProject, reviewUrl: string | null) {
  if (!isGoogleWalletConfigured()) return;
  const body = classBody(design, project, reviewUrl);
  const res = await api("PUT", `/loyaltyClass/${encodeURIComponent(body.id)}`, body);
  if (res.status === 404) {
    const created = await api("POST", "/loyaltyClass", body);
    if (!created.ok) throw new Error(`Google Wallet class ${created.status}: ${await created.text()}`);
  } else if (!res.ok) {
    throw new Error(`Google Wallet class ${res.status}: ${await res.text()}`);
  }
}

/** The "Save to Google Wallet" link: a JWT carrying the member's object (created on first save). */
export async function googleSaveLink(member: PassMember, design: LoyaltyDesign, project: Pick<LoyaltyProject, "id" | "slug">, origins: string[]) {
  const sa = serviceAccount();
  const key = await importPKCS8(sa.private_key, "RS256");
  const jwt = await new SignJWT({
    typ: "savetowallet",
    origins,
    payload: { loyaltyObjects: [objectBody(member, design, project)] },
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("google")
    .setIssuedAt()
    .sign(key);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Push the member's new stamp count. A 404 = never saved to Google Wallet, nothing to do. */
export async function updateGoogleObject(member: PassMember, design: LoyaltyDesign, project: Pick<LoyaltyProject, "id" | "slug">) {
  if (!isGoogleWalletConfigured()) return;
  const body = objectBody(member, design, project);
  const res = await api("PUT", `/loyaltyObject/${encodeURIComponent(body.id)}`, body);
  if (!res.ok && res.status !== 404) console.warn(`[loyalty] Google Wallet object ${res.status}: ${await res.text()}`);
}
