import "server-only";

import { TRPCError } from "@trpc/server";

import type { GscSite } from "./analytics-shared";
import { getIntegrationAccessToken, reconnectError } from "./integrations";

// ─── Google Search Console API ───────────────────────────────────
// Search performance + sitemaps for a client's verified property, read with
// the OAuth token Better Auth stored when the connecting user granted the
// webmasters scope. No SDK, raw fetch.

const BASE = "https://www.googleapis.com/webmasters/v3";

export const GSC_RECONNECT = () => reconnectError("Search Console");

export const getSearchConsoleToken = (userId: string) =>
  getIntegrationAccessToken(userId, "google-search-console", "Search Console");

const sitePath = (siteUrl: string) => `${BASE}/sites/${encodeURIComponent(siteUrl)}`;

/**
 * 401 = the token is gone (reconnect). 403 is NOT a reconnect here: it means
 * this Google account can't use that property, or the API is switched off.
 * A sitemap submit answers with an empty body, hence the text() read.
 */
async function gsc<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) throw GSC_RECONNECT();
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      detail = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? detail;
    } catch {
      // Not JSON: keep the raw text.
    }
    throw new TRPCError({
      code: res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "NOT_FOUND" : "BAD_GATEWAY",
      message: res.status === 403 ? `Search Console refused the request: ${detail}` : `Search Console error (${res.status}): ${detail}`,
    });
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** Every property the token's user has in Search Console. */
export async function listSites(accessToken: string): Promise<GscSite[]> {
  const data = await gsc<{ siteEntry?: { siteUrl?: string; permissionLevel?: string }[] }>(`${BASE}/sites`, accessToken);
  return (data.siteEntry ?? [])
    .filter((site) => site.siteUrl)
    .map((site) => ({ siteUrl: site.siteUrl!, permissionLevel: site.permissionLevel ?? "" }));
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** searchAnalytics.query for one window, busiest (by clicks) first. */
export async function query(
  accessToken: string,
  siteUrl: string,
  body: { startDate: string; endDate: string; dimensions: ("date" | "query" | "page")[]; rowLimit: number }
): Promise<GscRow[]> {
  const data = await gsc<{ rows?: Partial<GscRow>[] }>(`${sitePath(siteUrl)}/searchAnalytics/query`, accessToken, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return (data.rows ?? []).map((row) => ({
    keys: row.keys ?? [],
    clicks: row.clicks ?? 0,
    impressions: row.impressions ?? 0,
    ctr: row.ctr ?? 0,
    position: row.position ?? 0,
  }));
}

export type GscSitemap = {
  path: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  errors: number;
  warnings: number;
};

export async function listSitemaps(accessToken: string, siteUrl: string): Promise<GscSitemap[]> {
  type Raw = {
    path?: string;
    lastSubmitted?: string;
    lastDownloaded?: string;
    isPending?: boolean;
    errors?: string | number;
    warnings?: string | number;
  };
  const data = await gsc<{ sitemap?: Raw[] }>(`${sitePath(siteUrl)}/sitemaps`, accessToken);
  return (data.sitemap ?? [])
    .filter((s) => s.path)
    .map((s) => ({
      path: s.path!,
      lastSubmitted: s.lastSubmitted ?? null,
      lastDownloaded: s.lastDownloaded ?? null,
      isPending: s.isPending === true,
      errors: Number(s.errors) || 0,
      warnings: Number(s.warnings) || 0,
    }));
}

/** Submit (or resubmit) a sitemap: Google fetches it again soon after. */
export async function submitSitemap(accessToken: string, siteUrl: string, feedUrl: string): Promise<void> {
  await gsc(`${sitePath(siteUrl)}/sitemaps/${encodeURIComponent(feedUrl)}`, accessToken, { method: "PUT" });
}

/** True when the URL answers 200 with something that is actually a sitemap. */
export async function isSitemap(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/xml, text/xml" },
    });
    if (!res.ok) return false;
    return /<(sitemapindex|urlset)[\s>]/i.test((await res.text()).slice(0, 4000));
  } catch {
    return false;
  }
}

/**
 * The site's live sitemap URL, or null. Same order as cms.pages.sitemap:
 * @astrojs/sitemap's /sitemap-index.xml first, then plain /sitemap.xml.
 */
export async function findSitemapUrl(origin: string): Promise<string | null> {
  for (const candidate of [`${origin}/sitemap-index.xml`, `${origin}/sitemap.xml`]) {
    if (await isSitemap(candidate)) return candidate;
  }
  return null;
}
