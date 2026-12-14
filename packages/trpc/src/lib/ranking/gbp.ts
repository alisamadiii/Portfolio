import "server-only";

import { TRPCError } from "@trpc/server";

import type { GbpSnapshot } from "@workspace/drizzle/schema";

import { getIntegrationAccessToken, reconnectError } from "../integrations";
import { emptyGbpSnapshot } from "./rules";

// ─── Google Business Profile API (Ranking, 2026-12-13) ──────────
// Raw fetch wrappers for Ranking's Google steps. Tokens are the connecting
// user's Google account (business.manage, linked with linkSocial). Accounts
// and location details are on the v1 Account Management / Business
// Information / Verifications APIs, media + posts + reviews still on v4,
// performance on the Business Profile Performance API. Every API must be
// enabled in the Google Cloud project, which must be approved for GBP access.

const ACCOUNTS_BASE = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";
const VERIFY_BASE = "https://mybusinessverifications.googleapis.com/v1";
const PERF_BASE = "https://businessprofileperformance.googleapis.com/v1";
const V4_BASE = "https://mybusiness.googleapis.com/v4";

const NAME = "Google Business Profile";

export const gbpToken = (userId: string, accountId?: string) =>
  getIntegrationAccessToken(userId, "google-business", NAME, accountId);

async function gbp<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw reconnectError(NAME);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[gbp] ${res.status} ${url.split("?")[0]}: ${detail.slice(0, 300)}`);
    // Our Cloud project isn't approved (quota 0 → 429) or an API isn't enabled.
    if (res.status === 429 || /SERVICE_DISABLED|has not been used in project/.test(detail)) {
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Google Business Profile isn't switched on for Client Hub yet. Contact support.",
      });
    }
    throw new TRPCError({
      code: res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "NOT_FOUND" : "BAD_GATEWAY",
      message: `Google Business Profile API error (${res.status}).`,
    });
  }
  return (await res.json()) as T;
}

type PostalAddress = { addressLines?: string[]; locality?: string; administrativeArea?: string };
type LocationRaw = {
  name: string;
  title?: string;
  phoneNumbers?: { primaryPhone?: string };
  categories?: { primaryCategory?: { displayName?: string } };
  storefrontAddress?: PostalAddress;
  serviceArea?: { businessType?: string; places?: { placeInfos?: { placeName?: string }[] } };
  websiteUri?: string;
  regularHours?: { periods?: { openDay?: string; openTime?: Time; closeDay?: string; closeTime?: Time }[] };
  serviceItems?: {
    structuredServiceItem?: { description?: string };
    freeFormServiceItem?: { label?: { displayName?: string; description?: string } };
  }[];
  profile?: { description?: string };
  metadata?: { placeId?: string; mapsUri?: string; hasVoiceOfMerchant?: boolean };
};
type Time = { hours?: number; minutes?: number };

const formatAddress = (loc: Pick<LocationRaw, "storefrontAddress" | "serviceArea">) => {
  const a = loc.storefrontAddress;
  if (a?.addressLines?.length) return [a.addressLines.join(", "), a.locality, a.administrativeArea].filter(Boolean).join(", ");
  const areas = loc.serviceArea?.places?.placeInfos?.map((p) => p.placeName).filter(Boolean) ?? [];
  return areas.length ? `Service area · ${areas.slice(0, 3).join(", ")}` : null;
};

export type GbpLocation = {
  /** "accounts/123" */
  account: string;
  /** "locations/456" */
  location: string;
  title: string;
  accountName: string;
  address: string | null;
  websiteUri: string | null;
  placeId: string | null;
};

/** Every location the token's user manages, across all their GBP accounts. */
export async function listGbpLocations(token: string): Promise<GbpLocation[]> {
  type Accounts = { accounts?: { name: string; accountName?: string }[]; nextPageToken?: string };
  type Locations = { locations?: LocationRaw[]; nextPageToken?: string };

  const accounts: { name: string; accountName?: string }[] = [];
  let pageToken = "";
  do {
    const data = await gbp<Accounts>(`${ACCOUNTS_BASE}/accounts?pageSize=20${pageToken ? `&pageToken=${pageToken}` : ""}`, token);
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
          address: formatAddress(loc),
          websiteUri: loc.websiteUri ?? null,
          placeId: loc.metadata?.placeId ?? null,
        });
      }
      next = data.nextPageToken ?? "";
    } while (next && out.length < 500);
  }
  return out;
}

// ─── Snapshot ───────────────────────────────────────────────────

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const DAY_SHORT: Record<string, string> = {
  MONDAY: "Mon",
  TUESDAY: "Tue",
  WEDNESDAY: "Wed",
  THURSDAY: "Thu",
  FRIDAY: "Fri",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};
const clock = (t?: Time) => {
  const h = t?.hours ?? 0;
  const m = t?.minutes ?? 0;
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${suffix}`;
};

/** "Mon–Fri, 9 AM–6 PM; Sat, 10 AM–2 PM": consecutive days with the same hours merge. */
export function formatGbpHours(periods: NonNullable<LocationRaw["regularHours"]>["periods"]): string | null {
  if (!periods?.length) return null;
  const byDay = new Map<string, string>();
  for (const p of periods) {
    if (!p.openDay) continue;
    const span = `${clock(p.openTime)}–${clock(p.closeTime)}`;
    byDay.set(p.openDay, byDay.has(p.openDay) ? `${byDay.get(p.openDay)}, ${span}` : span);
  }
  const groups: { from: string; to: string; hours: string }[] = [];
  for (const day of DAYS) {
    const hours = byDay.get(day);
    if (!hours) continue;
    const last = groups[groups.length - 1];
    if (last && last.hours === hours && DAYS.indexOf(last.to) === DAYS.indexOf(day) - 1) last.to = day;
    else groups.push({ from: day, to: day, hours });
  }
  return groups
    .map((g) => `${DAY_SHORT[g.from]}${g.to !== g.from ? `–${DAY_SHORT[g.to]}` : ""}, ${g.hours}`)
    .join("; ");
}

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

/** Runs one part of the sync; a failing call is logged in errors and leaves its fields null. */
async function part<T>(name: string, errors: string[], fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof TRPCError && err.code === "PRECONDITION_FAILED") throw err;
    errors.push(name);
    return null;
  }
}

/**
 * Everything Ranking's Google steps need about one location. Each API call is
 * isolated: one failing (or not enabled) leaves its fields null so only its
 * steps show unknown. A revoked token throws the reconnect error.
 */
export async function readGbpSnapshot(token: string, gbpAccount: string, location: string, now = new Date()): Promise<GbpSnapshot> {
  const snap = emptyGbpSnapshot(now.toISOString().slice(0, 7));
  const errors = snap.errors;
  const start = monthStart(now);
  const v4 = `${V4_BASE}/${gbpAccount}/${location}`;

  const [info, voice, media, posts, reviews, perf] = await Promise.all([
    part("info", errors, () =>
      gbp<LocationRaw>(
        `${INFO_BASE}/${location}?readMask=name,title,phoneNumbers,categories,storefrontAddress,serviceArea,websiteUri,regularHours,serviceItems,profile,metadata`,
        token
      )
    ),
    part("verification", errors, () =>
      gbp<{ hasVoiceOfMerchant?: boolean }>(`${VERIFY_BASE}/${location}/VoiceOfMerchantState`, token)
    ),
    part("media", errors, () => pageAll<{ createTime?: string; mediaFormat?: string }>(token, `${v4}/media?pageSize=100`, "mediaItems", 5)),
    part("posts", errors, () => pageAll<{ createTime?: string; state?: string }>(token, `${v4}/localPosts?pageSize=100`, "localPosts", 3)),
    part("reviews", errors, () => readReviews(token, v4)),
    part("performance", errors, () => readPerformance(token, location, now)),
  ]);

  if (info) {
    snap.title = info.title ?? null;
    snap.phone = info.phoneNumbers?.primaryPhone ?? null;
    snap.websiteUri = info.websiteUri ?? null;
    snap.description = info.profile?.description ?? null;
    snap.primaryCategory = info.categories?.primaryCategory?.displayName ?? null;
    snap.hasStorefront = !!info.storefrontAddress?.addressLines?.length;
    snap.serviceArea = (info.serviceArea?.places?.placeInfos ?? []).map((p) => p.placeName ?? "").filter(Boolean);
    const services = info.serviceItems ?? [];
    snap.servicesTotal = services.length;
    snap.servicesWithDescription = services.filter(
      (s) => !!(s.structuredServiceItem?.description || s.freeFormServiceItem?.label?.description)
    ).length;
    snap.hasRegularHours = !!info.regularHours?.periods?.length;
    snap.hoursText = formatGbpHours(info.regularHours?.periods);
  }
  // Verifications API first; Business Information's metadata as the fallback.
  snap.verified = voice?.hasVoiceOfMerchant ?? info?.metadata?.hasVoiceOfMerchant ?? null;
  if (media) {
    const photos = media.items.filter((m) => !m.mediaFormat || m.mediaFormat === "PHOTO");
    snap.mediaTotal = media.total ?? photos.length;
    snap.mediaThisMonth = photos.filter((m) => m.createTime && new Date(m.createTime) >= start).length;
  }
  if (posts) {
    snap.postsThisMonth = posts.items.filter((p) => p.createTime && new Date(p.createTime) >= start && p.state !== "REJECTED").length;
  }
  if (reviews) {
    const waiting = reviews.items.filter((r) => !r.reviewReply);
    snap.reviews = {
      total: reviews.total ?? reviews.items.length,
      rating: reviews.rating,
      waiting: waiting.length,
      waitingOver2Days: waiting.filter((r) => r.createTime && now.getTime() - new Date(r.createTime).getTime() > TWO_DAYS).length,
      waitingThisMonth: waiting.filter((r) => r.createTime && new Date(r.createTime) >= start).length,
    };
  }
  snap.performance = perf;
  return snap;
}

/** Pages a v4 list; total = the API's total count when it sends one. */
async function pageAll<T>(token: string, url: string, key: string, maxPages: number): Promise<{ items: T[]; total: number | null }> {
  const items: T[] = [];
  let total: number | null = null;
  let next = "";
  for (let i = 0; i < maxPages; i++) {
    const data = await gbp<Record<string, unknown>>(`${url}${next ? `&pageToken=${next}` : ""}`, token);
    items.push(...((data[key] as T[] | undefined) ?? []));
    if (typeof data.totalMediaItemCount === "number") total = data.totalMediaItemCount;
    next = (data.nextPageToken as string | undefined) ?? "";
    if (!next) break;
  }
  return { items, total };
}

type ReviewRaw = { createTime?: string; reviewReply?: { comment?: string } };

/** Newest reviews first, up to 500 (enough to find the ones waiting for a reply). */
async function readReviews(token: string, v4: string) {
  const items: ReviewRaw[] = [];
  let total: number | null = null;
  let rating: number | null = null;
  let next = "";
  for (let i = 0; i < 10; i++) {
    const data = await gbp<{ reviews?: ReviewRaw[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(
      `${v4}/reviews?pageSize=50&orderBy=updateTime%20desc${next ? `&pageToken=${next}` : ""}`,
      token
    );
    items.push(...(data.reviews ?? []));
    total = data.totalReviewCount ?? total;
    rating = data.averageRating ?? rating;
    next = data.nextPageToken ?? "";
    if (!next) break;
  }
  return { items, total, rating };
}

const VIEW_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
];

/** Views, calls and website clicks: this month so far vs the same days last month. */
async function readPerformance(token: string, location: string, now: Date) {
  const day = now.getUTCDate();
  const prevStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const params = new URLSearchParams();
  for (const m of [...VIEW_METRICS, "CALL_CLICKS", "WEBSITE_CLICKS"]) params.append("dailyMetrics", m);
  params.set("dailyRange.start_date.year", String(prevStart.getUTCFullYear()));
  params.set("dailyRange.start_date.month", String(prevStart.getUTCMonth() + 1));
  params.set("dailyRange.start_date.day", "1");
  params.set("dailyRange.end_date.year", String(now.getUTCFullYear()));
  params.set("dailyRange.end_date.month", String(now.getUTCMonth() + 1));
  params.set("dailyRange.end_date.day", String(day));

  type Series = { dailyMetric?: string; timeSeries?: { datedValues?: { date?: { year: number; month: number; day: number }; value?: string }[] } };
  const data = await gbp<{ multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: Series[] }[] }>(
    `${PERF_BASE}/${location}:fetchMultiDailyMetricsTimeSeries?${params}`,
    token
  );
  const out = { views: 0, calls: 0, clicks: 0, prevViews: 0, prevCalls: 0, prevClicks: 0 };
  const thisMonth = now.getUTCMonth() + 1;
  for (const group of data.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      const metric = series.dailyMetric ?? "";
      for (const v of series.timeSeries?.datedValues ?? []) {
        if (!v.date || v.date.day > day) continue;
        const n = Number(v.value ?? 0) || 0;
        const current = v.date.month === thisMonth;
        if (VIEW_METRICS.includes(metric)) current ? (out.views += n) : (out.prevViews += n);
        else if (metric === "CALL_CLICKS") current ? (out.calls += n) : (out.prevCalls += n);
        else if (metric === "WEBSITE_CLICKS") current ? (out.clicks += n) : (out.prevClicks += n);
      }
    }
  }
  return out;
}
