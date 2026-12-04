import "server-only";

import { TRPCError } from "@trpc/server";

import { getIntegrationAccessToken, reconnectError } from "./integrations";

// ─── Google Analytics Data API ───────────────────────────────────
// Per-client GA4 reading. Unlike @workspace/google-analytics (send-only
// Measurement Protocol), this reads a client's GA4 property via the Data API
// using the OAuth token Better Auth stored when the connecting user granted
// the analytics.readonly scope. No SDK, raw fetch.

const ADMIN_BASE = "https://analyticsadmin.googleapis.com/v1beta";
const DATA_BASE = "https://analyticsdata.googleapis.com/v1beta";

/** The connected Google token is missing/expired/unscoped — the UI must prompt a reconnect. */
export const RECONNECT = () => reconnectError("Google Analytics");

/**
 * Fetch a usable Google access token for a specific user, refreshing it via the
 * stored refresh token when needed. Throws RECONNECT when the user has no linked
 * Google account with the analytics scope or the token can't be refreshed
 * (revoked / never offline).
 */
export const getGoogleAccessToken = (userId: string) =>
  getIntegrationAccessToken(userId, "google-analytics", "Google Analytics");

export async function ga<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401 || res.status === 403) throw RECONNECT();
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: `Google Analytics API error (${res.status}): ${detail.slice(0, 300)}`,
    });
  }
  return (await res.json()) as T;
}

export type Ga4Property = {
  /** Numeric property id, e.g. "123456789". */
  propertyId: string;
  displayName: string;
  account: string;
};

/**
 * List every GA4 property the token's user can read, for the connect dropdown.
 * accountSummaries returns accounts each with their propertySummaries.
 */
export async function listGa4Properties(accessToken: string): Promise<Ga4Property[]> {
  type Resp = {
    accountSummaries?: {
      displayName?: string;
      propertySummaries?: { property?: string; displayName?: string }[];
    }[];
  };
  const data = await ga<Resp>(
    `${ADMIN_BASE}/accountSummaries?pageSize=200`,
    accessToken
  );
  const out: Ga4Property[] = [];
  for (const account of data.accountSummaries ?? []) {
    for (const prop of account.propertySummaries ?? []) {
      // `property` is "properties/123456789" — keep the bare numeric id.
      const propertyId = (prop.property ?? "").split("/").pop() ?? "";
      if (!propertyId) continue;
      out.push({
        propertyId,
        displayName: prop.displayName ?? propertyId,
        account: account.displayName ?? "",
      });
    }
  }
  return out;
}

export type Ga4Report = {
  kpis: {
    activeUsers: number;
    sessions: number;
    screenPageViews: number;
    averageSessionDuration: number;
    newUsers: number;
    /** 0..1 — UI renders as a percentage. */
    engagementRate: number;
  };
  timeseries: { date: string; activeUsers: number; sessions: number }[];
  topPages: { path: string; views: number }[];
  channels: { channel: string; sessions: number }[];
  devices: { device: string; users: number }[];
  /** "source / medium" split apart — answers "how many from Instagram / organic / …". */
  sources: { source: string; sessions: number; users: number }[];
  /** code = ISO 3166-1 alpha-2 (countryId dimension) — drives the flag emoji. */
  countries: { country: string; code: string; users: number }[];
  newVsReturning: { type: string; users: number }[];
  /** Every event GA4 recorded in the range, busiest first (page_view, session_start, custom events…). */
  events: { name: string; count: number; users: number }[];
};

export const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// "20260916" (GA4 date dimension) → "2026-09-16".
export const isoDate = (raw: string) =>
  raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw;

export type RunReportResp = {
  /** `timeZone` = the property's reporting timezone. */
  metadata?: { timeZone?: string };
  rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
};

/**
 * Run every report the dashboard needs and return a narrowed public shape.
 * batchRunReports takes up to 5 requests per call — 9 reports → 2 calls.
 */
export async function runGa4Report(
  accessToken: string,
  propertyId: string,
  range: { startDate: string; endDate: string }
): Promise<Ga4Report> {
  const url = `${DATA_BASE}/properties/${propertyId}:batchRunReports`;
  const dateRanges = [{ startDate: range.startDate, endDate: range.endDate }];

  const kpiMetrics = [
    "activeUsers",
    "sessions",
    "screenPageViews",
    "averageSessionDuration",
    "newUsers",
    "engagementRate",
  ];

  // Request order defines response order — destructured below.
  const requests = [
    { dateRanges, metrics: kpiMetrics.map((name) => ({ name })) },
    {
      dateRanges,
      dimensions: [{ name: "date" }],
      metrics: [{ name: "activeUsers" }, { name: "sessions" }],
      orderBys: [{ dimension: { dimensionName: "date" } }],
    },
    {
      dateRanges,
      dimensions: [{ name: "pagePath" }],
      metrics: [{ name: "screenPageViews" }],
      orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
      limit: 10,
    },
    {
      dateRanges,
      dimensions: [{ name: "sessionDefaultChannelGroup" }],
      metrics: [{ name: "sessions" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
      limit: 6,
    },
    {
      dateRanges,
      dimensions: [{ name: "deviceCategory" }],
      metrics: [{ name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
    },
    {
      dateRanges,
      dimensions: [{ name: "sessionSourceMedium" }],
      metrics: [{ name: "sessions" }, { name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
      limit: 12,
    },
    {
      dateRanges,
      dimensions: [{ name: "country" }, { name: "countryId" }],
      metrics: [{ name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
      limit: 8,
    },
    {
      dateRanges,
      dimensions: [{ name: "newVsReturning" }],
      metrics: [{ name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
    },
    // Whole event list, not a top-N: a site rarely has more than a few dozen names.
    {
      dateRanges,
      dimensions: [{ name: "eventName" }],
      metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
      orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
      limit: 250,
    },
  ];

  type BatchResp = { reports?: RunReportResp[] };
  const [batchA, batchB] = await Promise.all([
    ga<BatchResp>(url, accessToken, {
      method: "POST",
      body: JSON.stringify({ requests: requests.slice(0, 5) }),
    }),
    ga<BatchResp>(url, accessToken, {
      method: "POST",
      body: JSON.stringify({ requests: requests.slice(5) }),
    }),
  ]);
  const empty: RunReportResp = {};
  const [totals = empty, series = empty, pages = empty, channels = empty, devices = empty] =
    batchA.reports ?? [];
  const [sources = empty, countries = empty, newVsReturning = empty, events = empty] =
    batchB.reports ?? [];

  const totalRow = totals.rows?.[0]?.metricValues ?? [];
  return {
    kpis: {
      activeUsers: num(totalRow[0]?.value),
      sessions: num(totalRow[1]?.value),
      screenPageViews: num(totalRow[2]?.value),
      averageSessionDuration: num(totalRow[3]?.value),
      newUsers: num(totalRow[4]?.value),
      engagementRate: num(totalRow[5]?.value),
    },
    timeseries: (series.rows ?? []).map((row) => ({
      date: isoDate(row.dimensionValues?.[0]?.value ?? ""),
      activeUsers: num(row.metricValues?.[0]?.value),
      sessions: num(row.metricValues?.[1]?.value),
    })),
    topPages: (pages.rows ?? []).map((row) => ({
      path: row.dimensionValues?.[0]?.value ?? "",
      views: num(row.metricValues?.[0]?.value),
    })),
    channels: (channels.rows ?? []).map((row) => ({
      channel: row.dimensionValues?.[0]?.value ?? "",
      sessions: num(row.metricValues?.[0]?.value),
    })),
    devices: (devices.rows ?? []).map((row) => ({
      device: row.dimensionValues?.[0]?.value ?? "",
      users: num(row.metricValues?.[0]?.value),
    })),
    sources: (sources.rows ?? []).map((row) => ({
      source: row.dimensionValues?.[0]?.value ?? "",
      sessions: num(row.metricValues?.[0]?.value),
      users: num(row.metricValues?.[1]?.value),
    })),
    countries: (countries.rows ?? []).map((row) => ({
      country: row.dimensionValues?.[0]?.value ?? "",
      code: row.dimensionValues?.[1]?.value ?? "",
      users: num(row.metricValues?.[0]?.value),
    })),
    newVsReturning: (newVsReturning.rows ?? [])
      .map((row) => ({
        type: row.dimensionValues?.[0]?.value ?? "",
        users: num(row.metricValues?.[0]?.value),
      }))
      // GA emits an occasional blank/"(not set)" bucket — noise in a donut.
      .filter((row) => row.type === "new" || row.type === "returning"),
    events: (events.rows ?? []).map((row) => ({
      name: row.dimensionValues?.[0]?.value ?? "",
      count: num(row.metricValues?.[0]?.value),
      users: num(row.metricValues?.[1]?.value),
    })),
  };
}

/** One report inside a batch: the Data API's RunReportRequest minus `property`. */
export type GaRequest = Record<string, unknown>;

/**
 * Run reports in request order. batchRunReports takes five per call, so longer
 * lists go out as parallel calls and come back flattened.
 */
export async function batch(accessToken: string, propertyId: string, requests: GaRequest[]): Promise<RunReportResp[]> {
  const url = `${DATA_BASE}/properties/${propertyId}:batchRunReports`;
  const chunks: GaRequest[][] = [];
  for (let i = 0; i < requests.length; i += 5) chunks.push(requests.slice(i, i + 5));
  const responses = await Promise.all(
    chunks.map((chunk) =>
      ga<{ reports?: RunReportResp[] }>(url, accessToken, { method: "POST", body: JSON.stringify({ requests: chunk }) })
    )
  );
  return responses.flatMap((response, index) =>
    // Keep positions stable even if Google returns fewer reports than asked.
    Array.from({ length: chunks[index]!.length }, (_, i) => response.reports?.[i] ?? {})
  );
}
