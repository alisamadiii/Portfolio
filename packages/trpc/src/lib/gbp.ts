import "server-only";

import { TRPCError } from "@trpc/server";

import { getIntegrationAccessToken, reconnectError } from "./integrations";
import { formatGbpAddress, type GbpLocationRaw, type GbpReview } from "./reviews-ai-shared";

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
  // DELETE answers with an empty body.
  const body = await res.text();
  return (body ? JSON.parse(body) : {}) as T;
}

export type GbpLocation = {
  /** "accounts/123" */
  account: string;
  /** "locations/456" */
  location: string;
  title: string;
  accountName: string;
  /** "8802 Corporate Square Ct, Jacksonville, FL" or "Service area · Jacksonville, FL". */
  address: string | null;
  websiteUri: string | null;
  mapsUri: string | null;
  newReviewUri: string | null;
};

/** Every location the token's user manages, across all their GBP accounts. */
export async function listGbpLocations(token: string): Promise<GbpLocation[]> {
  if (MOCK) {
    return [
      {
        account: "accounts/1",
        location: "locations/1",
        title: "Mock Bakery",
        accountName: "Mock",
        address: "12 Main St, Jacksonville, FL",
        websiteUri: "https://mockbakery.com",
        mapsUri: "https://maps.google.com/?cid=1",
        newReviewUri: "https://search.google.com/local/writereview?placeid=mock",
      },
    ];
  }
  type Accounts = { accounts?: { name: string; accountName?: string }[]; nextPageToken?: string };
  type Locations = { locations?: GbpLocationRaw[]; nextPageToken?: string };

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
        `${INFO_BASE}/${account.name}/locations?readMask=name,title,storefrontAddress,serviceArea,websiteUri,metadata&pageSize=100${next ? `&pageToken=${next}` : ""}`,
        token
      );
      for (const loc of data.locations ?? []) {
        out.push({
          account: account.name,
          location: loc.name,
          title: loc.title ?? loc.name,
          accountName: account.accountName ?? "",
          address: formatGbpAddress(loc),
          websiteUri: loc.websiteUri ?? null,
          mapsUri: loc.metadata?.mapsUri ?? null,
          newReviewUri: loc.metadata?.newReviewUri ?? null,
        });
      }
      next = data.nextPageToken ?? "";
    } while (next && out.length < 500);
  }
  return out;
}

export type GbpReviewPage = {
  reviews: GbpReview[];
  averageRating: number | null;
  totalReviewCount: number | null;
  nextPageToken: string | null;
};

/** One page of a location's reviews, most recently updated first (50 max per page). */
export async function listGbpReviews(
  token: string,
  account: string,
  location: string,
  { pageToken, pageSize = 50 }: { pageToken?: string | null; pageSize?: number } = {}
): Promise<GbpReviewPage> {
  if (MOCK) return { ...mockReviews(account, location), nextPageToken: null };
  type Resp = { reviews?: GbpReview[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string };
  const data = await gbp<Resp>(
    `${V4_BASE}/${account}/${location}/reviews?pageSize=${pageSize}&orderBy=${encodeURIComponent("updateTime desc")}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
    token
  );
  return {
    reviews: data.reviews ?? [],
    averageRating: data.averageRating ?? null,
    totalReviewCount: data.totalReviewCount ?? null,
    nextPageToken: data.nextPageToken ?? null,
  };
}

/** Remove the owner's public reply. */
export async function deleteGbpReply(token: string, reviewName: string) {
  if (MOCK) {
    console.log(`[gbp mock] delete reply on ${reviewName}`);
    return;
  }
  await gbp<unknown>(`${V4_BASE}/${reviewName}/reply`, token, { method: "DELETE" });
}

const NOTIFICATIONS_BASE = "https://mybusinessnotifications.googleapis.com/v1";

/**
 * Ask Google to publish NEW_REVIEW / UPDATED_REVIEW for this account's
 * listings to our Pub/Sub topic (GBP_PUBSUB_TOPIC, "projects/<id>/topics/<name>").
 * The push subscription delivers them to apps/api /api/webhook/gbp. One setting
 * per Google account (not per listing). No topic configured = nothing to do;
 * the cron keeps polling either way. Deletions never come this way: the sync
 * finds those (needsFullSync).
 */
export async function setGbpNotifications(token: string, account: string) {
  const topic = process.env.GBP_PUBSUB_TOPIC;
  if (MOCK || !topic) return false;
  await gbp<unknown>(
    `${NOTIFICATIONS_BASE}/${account}/notificationSetting?updateMask=pubsubTopic,notificationTypes`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify({
        name: `${account}/notificationSetting`,
        pubsubTopic: topic,
        notificationTypes: ["NEW_REVIEW", "UPDATED_REVIEW"],
      }),
    }
  );
  return true;
}

/** The Google account's email ("Signed in as …"), null when Google won't say. */
export async function gbpEmail(token: string): Promise<string | null> {
  if (MOCK) return "owner@mockbakery.com";
  const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { email?: string };
  return data.email ?? null;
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
