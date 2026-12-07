import "server-only";

import { TRPCError } from "@trpc/server";

import { agencyGaEmail } from "./google-agency";

// ─── Google Analytics Data + Admin API ───────────────────────────
// Per-client GA4 on the agency's own Google account. Unlike
// @workspace/google-analytics (send-only Measurement Protocol), this creates
// client properties via the Admin API and reads them via the Data API with
// the agency refresh token (lib/google-agency). No SDK, raw fetch.

const ADMIN_BASE = "https://analyticsadmin.googleapis.com/v1beta";
const DATA_BASE = "https://analyticsdata.googleapis.com/v1beta";

/** The agency refresh token stopped working: an env fix, not a user action. */
export const RECONNECT = () =>
  new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "The agency Google sign-in expired. Re-mint GOOGLE_ANALYTICS_REFRESH_TOKEN on the server.",
  });

/** Google let us in but not to this property: it belongs to someone who hasn't shared it. */
export const NO_ACCESS = () => {
  const email = agencyGaEmail();
  return new TRPCError({
    code: "FORBIDDEN",
    message: email
      ? `The agency Google account can't read this property. In Google Analytics add ${email} as Viewer, or link another property.`
      : "The agency Google account can't read this property. Share it with the agency, or link another property.",
  });
};

export async function ga<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) throw RECONNECT();
  if (res.status === 403) throw NO_ACCESS();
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
 * List every GA4 property the agency account can read (its own + ones clients shared), for the admin picker.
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

/** "https://www.acme.com/about" → "acme.com" (what a web stream is called). */
const siteHost = (websiteUrl: string) => {
  try {
    return new URL(websiteUrl).hostname.replace(/^www\./, "");
  } catch {
    return websiteUrl;
  }
};

/**
 * Create an empty GA4 property under the agency account. Data retention is
 * raised to 14 months when Google lets us (best effort).
 */
export async function createGa4Property(
  accessToken: string,
  input: { accountId: string; displayName: string; timeZone: string }
): Promise<string> {
  const property = await ga<{ name?: string }>(`${ADMIN_BASE}/properties`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      parent: `accounts/${input.accountId}`,
      displayName: input.displayName,
      timeZone: input.timeZone,
      currencyCode: "USD",
    }),
  });
  const propertyId = (property.name ?? "").split("/").pop() ?? "";
  if (!propertyId) {
    throw new TRPCError({ code: "BAD_GATEWAY", message: "Google Analytics created no property." });
  }
  await ga(
    `${ADMIN_BASE}/properties/${propertyId}/dataRetentionSettings?updateMask=eventDataRetention`,
    accessToken,
    { method: "PATCH", body: JSON.stringify({ eventDataRetention: "FOURTEEN_MONTHS" }) }
  ).catch(() => undefined);
  return propertyId;
}

/** The account a property lives in ("accounts/123" -> "123"), null when it can't be read. */
export const ga4PropertyAccount = (accessToken: string, propertyId: string) =>
  ga<{ parent?: string }>(`${ADMIN_BASE}/properties/${propertyId}`, accessToken).then(
    (p) => p.parent?.replace(/^accounts\//, "") ?? null
  );

/** Trash a property (Google keeps it 35 days, restorable from the GA Trash Can). */
export const deleteGa4Property = (accessToken: string, propertyId: string) =>
  ga(`${ADMIN_BASE}/properties/${propertyId}`, accessToken, { method: "DELETE" }).then(() => undefined);

/**
 * Add the site's web data stream to a property and return its "G-…" tag.
 * Enhanced measurement is on by default for new web streams.
 */
export async function createWebStream(accessToken: string, propertyId: string, websiteUrl: string): Promise<string> {
  const stream = await ga<{ webStreamData?: { measurementId?: string } }>(
    `${ADMIN_BASE}/properties/${propertyId}/dataStreams`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        type: "WEB_DATA_STREAM",
        displayName: siteHost(websiteUrl),
        webStreamData: { defaultUri: new URL(websiteUrl).origin },
      }),
    }
  );
  const measurementId = stream.webStreamData?.measurementId ?? "";
  if (!measurementId) {
    throw new TRPCError({ code: "BAD_GATEWAY", message: "Google Analytics created no web stream." });
  }
  return measurementId;
}

type DataStream = { name?: string; type?: string; webStreamData?: { measurementId?: string } };

const listWebStreams = async (accessToken: string, propertyId: string) => {
  const data = await ga<{ dataStreams?: DataStream[] }>(
    `${ADMIN_BASE}/properties/${propertyId}/dataStreams?pageSize=50`,
    accessToken
  );
  return (data.dataStreams ?? []).filter((stream) => stream.type === "WEB_DATA_STREAM");
};

/** Point the property's first web stream at the project's current website. */
export async function updateWebStream(accessToken: string, propertyId: string, websiteUrl: string): Promise<void> {
  const [stream] = await listWebStreams(accessToken, propertyId);
  if (!stream?.name) return;
  await ga(`${ADMIN_BASE}/${stream.name}?updateMask=displayName,webStreamData.defaultUri`, accessToken, {
    method: "PATCH",
    body: JSON.stringify({
      displayName: siteHost(websiteUrl),
      webStreamData: { defaultUri: new URL(websiteUrl).origin },
    }),
  });
}

/** The "G-…" tags of a property's web streams, first = the main one. */
export async function listWebMeasurementIds(accessToken: string, propertyId: string): Promise<string[]> {
  const streams = await listWebStreams(accessToken, propertyId);
  return streams.map((stream) => stream.webStreamData?.measurementId ?? "").filter(Boolean);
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
