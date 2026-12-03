import "server-only";

import { TRPCError } from "@trpc/server";

import { getIntegrationAccessToken, reconnectError } from "./integrations";
import type { GbpReview } from "./reviews-ai-shared";

// ─── Google Business Profile API ─────────────────────────────────
// Raw fetch wrappers for Reviews AI. Tokens are the connecting user's Google
// account (business.manage scope, linked with linkSocial like GA4). Reviews +
// replies are still on the v4 API; accounts and locations moved to the v1
// Account Management / Business Information APIs. All three must be enabled in
// the Google Cloud project AND the project must be approved for GBP API access
// (quota 0 until then: every call 429s / 403s).

const ACCOUNTS_BASE = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";
const V4_BASE = "https://mybusiness.googleapis.com/v4";

const NAME = "Google Business Profile";

// Local testing before Google approves API access: GBP_MOCK=1 (never in
// production) fakes one location, two fresh reviews (5★ + 2★) and logs replies.
const MOCK = process.env.NODE_ENV !== "production" && process.env.GBP_MOCK === "1";

export const gbpToken = (userId: string) =>
  MOCK ? Promise.resolve("mock") : getIntegrationAccessToken(userId, "google-business", NAME);

async function gbp<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 401) throw reconnectError(NAME);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // Our Cloud project isn't approved for GBP API access yet (quota 0 → 429)
    // or an API isn't enabled (403 SERVICE_DISABLED). Agency setup, not the client's fault.
    if (res.status === 429 || /SERVICE_DISABLED|has not been used in project/.test(detail)) {
      console.error(`[gbp] ${res.status} ${url}: ${detail.slice(0, 300)}`);
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Google Business Profile replies aren't switched on for Client Hub yet. Contact support.",
      });
    }
    throw new TRPCError({
      code: res.status === 403 ? "FORBIDDEN" : res.status === 429 ? "TOO_MANY_REQUESTS" : "BAD_GATEWAY",
      message: `Google Business Profile API error (${res.status}): ${detail.slice(0, 300)}`,
    });
  }
  return (await res.json()) as T;
}

export type GbpLocation = {
  /** "accounts/123" */
  account: string;
  /** "locations/456" */
  location: string;
  title: string;
  accountName: string;
};

/** Every location the token's user manages, across all their GBP accounts. */
export async function listGbpLocations(token: string): Promise<GbpLocation[]> {
  if (MOCK) return [{ account: "accounts/1", location: "locations/1", title: "Mock Bakery", accountName: "Mock" }];
  type Accounts = { accounts?: { name: string; accountName?: string }[]; nextPageToken?: string };
  type Locations = { locations?: { name: string; title?: string }[]; nextPageToken?: string };

  const accounts: { name: string; accountName?: string }[] = [];
  let pageToken = "";
  do {
    const data = await gbp<Accounts>(
      `${ACCOUNTS_BASE}/accounts?pageSize=20${pageToken ? `&pageToken=${pageToken}` : ""}`,
      token
    );
    accounts.push(...(data.accounts ?? []));
    pageToken = data.nextPageToken ?? "";
  } while (pageToken && accounts.length < 100);

  const out: GbpLocation[] = [];
  for (const account of accounts) {
    let next = "";
    do {
      const data = await gbp<Locations>(
        `${INFO_BASE}/${account.name}/locations?readMask=name,title&pageSize=100${next ? `&pageToken=${next}` : ""}`,
        token
      );
      for (const loc of data.locations ?? []) {
        out.push({
          account: account.name,
          location: loc.name,
          title: loc.title ?? loc.name,
          accountName: account.accountName ?? "",
        });
      }
      next = data.nextPageToken ?? "";
    } while (next && out.length < 500);
  }
  return out;
}

/** The newest reviews of a location (one page, most recently updated first). */
export async function listGbpReviews(
  token: string,
  account: string,
  location: string
): Promise<{ reviews: GbpReview[]; averageRating: number | null; totalReviewCount: number | null }> {
  if (MOCK) return mockReviews(account, location);
  type Resp = { reviews?: GbpReview[]; averageRating?: number; totalReviewCount?: number };
  const data = await gbp<Resp>(
    `${V4_BASE}/${account}/${location}/reviews?pageSize=50&orderBy=${encodeURIComponent("updateTime desc")}`,
    token
  );
  return {
    reviews: data.reviews ?? [],
    averageRating: data.averageRating ?? null,
    totalReviewCount: data.totalReviewCount ?? null,
  };
}

/** Post (or replace) the owner's public reply. reviewName = accounts/…/locations/…/reviews/…. */
export async function putGbpReply(token: string, reviewName: string, comment: string) {
  if (MOCK) {
    console.log(`[gbp mock] reply to ${reviewName}:\n${comment}`);
    return;
  }
  await gbp<unknown>(`${V4_BASE}/${reviewName}/reply`, token, {
    method: "PUT",
    body: JSON.stringify({ comment }),
  });
}

function mockReviews(account: string, location: string) {
  const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
  const lastYear = new Date(Date.now() - 365 * 24 * 60 * 60_000).toISOString();
  const name = (id: string) => `${account}/${location}/reviews/${id}`;
  return {
    reviews: [
      { name: name("mock-5"), reviewer: { displayName: "Maria Lopez" }, starRating: "FIVE", comment: "Best croissants in town and the staff remembered my order!", createTime: hourAgo },
      { name: name("mock-2"), reviewer: { displayName: "Tom Reed" }, starRating: "TWO", comment: "Waited 25 minutes for a coffee on Saturday morning.", createTime: hourAgo },
      {
        name: name("mock-old"),
        reviewer: { displayName: "Jen K" },
        starRating: "FIVE",
        comment: "Lovely little spot.",
        createTime: lastYear,
        reviewReply: { comment: "Thanks so much Jen! See you next weekend. - Sam" },
      },
    ] satisfies GbpReview[],
    averageRating: 4,
    totalReviewCount: 3,
  };
}
