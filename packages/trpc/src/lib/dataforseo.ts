// DataForSEO Google Maps SERP (live, advanced): one Google Maps search from
// one coordinate, results in Google's order. Used by the Local Rank app for
// every grid point. Basic auth with the dashboard's API login + password;
// each call is billed per page of up to 100 results.

import { ZOOM_MAX, ZOOM_MIN } from "./local-rank-shared";

const BASE = "https://api.dataforseo.com/v3";
const DEPTH = 100;

export const isDataForSeoConfigured = () =>
  Boolean(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD);

export type MapsItem = {
  type: string;
  rank_group: number;
  rank_absolute: number;
  title: string;
  place_id: string | null;
  cid: string | null;
  rating: { value: number | null; votes_count: number | null } | null;
  category: string | null;
  domain: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type MapsSearch = { items: MapsItem[]; cost: number };

/** A DataForSEO failure with its status code, so it can be explained in plain words. */
export class DataForSeoError extends Error {
  constructor(
    public readonly code: number | null,
    message: string
  ) {
    super(message);
    this.name = "DataForSeoError";
  }
}

/**
 * What to tell the person looking at a failed scan. DataForSEO is our vendor,
 * so account problems are phrased for the admin without exposing the raw body.
 */
export function describeDataForSeoError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = error instanceof DataForSeoError ? error.code : null;
  if (code === 40104 || /verify your account/i.test(message)) {
    return "The ranking data account isn't verified yet. Contact support.";
  }
  if (code === 40101 || code === 401 || /invalid login|unauthorized/i.test(message)) {
    return "The ranking data login was rejected. Contact support.";
  }
  if (code === 40200 || code === 402 || /balance|money/i.test(message)) {
    return "The ranking data account is out of balance. Contact support.";
  }
  if (code === 40202 || code === 429 || /too many requests/i.test(message)) {
    return "Too many requests to the ranking service. Try again in a few minutes.";
  }
  if (/timeout|timed out|abort/i.test(message)) {
    return "The ranking service took too long to answer. Try again.";
  }
  return "The ranking service returned an error. Try again later.";
}

/** Items of a live response, or an Error naming the failing status. */
export function parseMapsResponse(json: unknown): MapsSearch {
  const root = json as { status_code?: number; status_message?: string; tasks?: unknown[] } | null;
  const task = root?.tasks?.[0] as
    | { status_code?: number; status_message?: string; cost?: number; result?: { items?: MapsItem[] }[] | null }
    | undefined;
  if (!task) {
    throw new DataForSeoError(
      root?.status_code ?? null,
      `DataForSEO ${root?.status_code ?? "?"}: ${root?.status_message ?? "no task in response"}`
    );
  }
  if (task.status_code !== 20000) {
    throw new DataForSeoError(
      task.status_code ?? null,
      `DataForSEO task ${task.status_code ?? "?"}: ${task.status_message ?? "failed"}`
    );
  }
  const items = (task.result?.[0]?.items ?? []).filter((i) => i && i.type === "maps_search");
  return { items, cost: Number(task.cost ?? 0) };
}

/** Google Maps results for `keyword` as seen from (lat, lng). Throws on failure. */
export async function searchGoogleMaps(input: {
  keyword: string;
  lat: number;
  lng: number;
  /** Google Maps zoom for the viewport at this point (see zoomForRadius). */
  zoom: number;
}): Promise<MapsSearch> {
  const login = process.env.DATAFORSEO_LOGIN;
  const password = process.env.DATAFORSEO_PASSWORD;
  if (!login || !password) throw new Error("DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD are not set");
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(input.zoom)));
  const res = await fetch(`${BASE}/serp/google/maps/live/advanced`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`,
    },
    body: JSON.stringify([
      {
        keyword: input.keyword,
        location_coordinate: `${input.lat},${input.lng},${zoom}z`,
        language_code: "en",
        depth: DEPTH,
      },
    ]),
    signal: AbortSignal.timeout(45_000),
  });
  // Account problems (unverified, no balance, bad login) come back as an
  // HTTP error whose body is the same envelope as a success.
  const text = await res.text().catch(() => "");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok) {
    const body = json as { status_code?: number; status_message?: string } | null;
    throw new DataForSeoError(
      body?.status_code ?? res.status,
      `DataForSEO ${body?.status_code ?? res.status}: ${body?.status_message ?? text.slice(0, 200)}`
    );
  }
  return parseMapsResponse(json);
}
