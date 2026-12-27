import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { seo, site } from "../data/site";

// /showcase data: pre-built client sites in the private client-websites R2 bucket (contract in
// context/client-websites.md), read on the server only. Ported from apps/agency/src/lib/showcase.ts.
// Trial: the site's own files are served too (getSiteFile), so the detail page can show the live
// index.html in its laptop and phone frames. Agency-only files (_meta.json, presentation.html) never are.

// folders are "<name>--<Google Place ID>": mixed case and underscores
export const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
export const MEDIA_FILES = {
  "preview.mp4": "video/mp4",
  "preview.jpg": "image/jpeg",
} as const;
export type MediaFile = keyof typeof MEDIA_FILES;

export type ShowcaseProject = {
  /** R2 folder, "<name>--<Google Place ID>": server side only */
  slug: string;
  /** public URL name, the folder without the Place ID: /showcase/<path> */
  path: string;
  name: string;
  category: string | null;
  /** the /showcase filter tab, grouped from the category */
  industry: Industry;
  address: string | null;
  /** Google Maps link for the business (the stored mapsUrl, else a search) */
  mapsUrl: string | null;
  city: string | null;
  rating: number | null;
  reviewCount: number | null;
  /** Google's lines, e.g. "Monday: 8:00 AM - 6:00 PM" */
  hours: string[];
  title: string | null;
  summary: string | null;
  hasVideo: boolean;
  hasPoster: boolean;
  hasSite: boolean;
  /** earliest LastModified of the folder's objects in R2 */
  createdAt: string | null;
};

// Filter tabs, in display order. Kept in step with INDUSTRIES in apps/agency/src/lib/showcase.ts and
// packages/trpc/src/lib/client-websites-shared.ts. A project's industry is showcase.industry in
// _meta.json when set to one of these ids, else the first pattern matching business.category.
export const INDUSTRIES = [
  { id: "restaurants", label: "Restaurants", match: /restaurant|cafe|coffee|bakery|grill|pizza|bar\b|diner|food|catering/i },
  { id: "automotive", label: "Automotive", match: /auto|car\b|car |dealer|tire|mechanic|body shop|towing|detailing/i },
  { id: "beauty", label: "Beauty & barber", match: /barber|salon|beauty|nail|spa\b|lash|brow|tattoo/i },
  { id: "home-services", label: "Home services", match: /plumb|hvac|roof|electric|handyman|landscap|lawn|pest|clean|paint|contractor|pool|remodel/i },
  { id: "health", label: "Health", match: /dent|clinic|doctor|chiropract|therap|medical|pharmacy|fitness|gym|yoga/i },
  { id: "other", label: "Other", match: null },
] as const;
export type Industry = (typeof INDUSTRIES)[number]["id"];

const industryOf = (override: string | null, category: string | null): Industry =>
  INDUSTRIES.find((i) => i.id === override)?.id ??
  INDUSTRIES.find((i) => i.match && category && i.match.test(category))?.id ??
  "other";

const env = (name: string): string | undefined => process.env[name] ?? import.meta.env[name];

let conn: { client: AwsClient; base: string } | null | undefined;
const r2 = () => {
  if (conn === undefined) {
    const endpoint = env("SHOWCASE_R2_ENDPOINT");
    const accessKeyId = env("SHOWCASE_R2_ACCESS_KEY_ID");
    const secretAccessKey = env("SHOWCASE_R2_SECRET_ACCESS_KEY");
    const bucket = env("SHOWCASE_R2_BUCKET");
    conn =
      endpoint && accessKeyId && secretAccessKey && bucket
        ? { client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" }), base: `${endpoint.replace(/\/+$/, "")}/${bucket}` }
        : null;
  }
  return conn;
};

const unescapeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

// Stale-while-revalidate: after TTL the old value is still returned at once and a refresh runs in the
// background, so no visitor waits on R2 once the function is warm. A failed load is not kept.
const TTL = 5 * 60 * 1000;
const cached = <T>(loader: () => Promise<T>) => {
  let value: { at: number; data: T } | null = null;
  let pending: Promise<T> | null = null;
  const refresh = () =>
    (pending ??= loader()
      .then((data) => ((value = { at: Date.now(), data }), data))
      .finally(() => (pending = null)));
  return () => {
    if (!value) return refresh();
    if (Date.now() - value.at > TTL) refresh().catch(() => {});
    return Promise.resolve(value.data);
  };
};

// Every top-level folder with its creation time (earliest LastModified) and which showcase files it
// has, from one paginated listing of the whole bucket.
const listBucket = async () => {
  const c = r2();
  const slugs = new Map<string, string>();
  const keys = new Set<string>();
  if (!c) return { slugs, keys };
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ "list-type": "2" });
    if (cursor) query.set("continuation-token", cursor);
    const res = await c.client.fetch(`${c.base}?${query}`);
    if (!res.ok) throw new Error(`Showcase list failed (${res.status})`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = unescapeXml(m[1]!.match(/<Key>(.*?)<\/Key>/)?.[1] ?? "");
      const slug = key.slice(0, key.indexOf("/"));
      if (!SLUG.test(slug)) continue;
      const modified = m[1]!.match(/<LastModified>(.*?)<\/LastModified>/)?.[1] ?? "";
      const seen = slugs.get(slug);
      if (seen === undefined || (modified && (!seen || modified < seen))) slugs.set(slug, modified);
      if (/^[^/]+\/(_meta\.json|preview\.mp4|preview\.jpg|index\.html)$/.test(key)) keys.add(key);
    }
    cursor = /<IsTruncated>true<\/IsTruncated>/.test(xml)
      ? unescapeXml(xml.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/)?.[1] ?? "") || null
      : null;
  } while (cursor);
  return { slugs, keys };
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.map(str).filter((s): s is string => s !== null) : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

// Opens the business itself on Google Maps: a Place ID search lands on its profile. A stored mapsUrl is
// used only without a Place ID, and never when it is a directions link.
const mapsUrlOf = (business: Record<string, unknown>, slug: string) => {
  const placeId = str(business.placeId);
  const address = str(business.address);
  const search = (params: Record<string, string>) =>
    `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", ...params })}`;
  const query = [str(business.name) ?? slug.split("--")[0]!.replace(/-/g, " "), address].filter(Boolean).join(", ");
  if (placeId) return search({ query, query_place_id: placeId });
  const stored = str(business.mapsUrl);
  if (stored && !/\/maps\/dir\//i.test(stored) && /^https:\/\/(www\.)?(google\.[a-z.]+|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl)\//i.test(stored)) return stored;
  return address ? search({ query }) : null;
};

// "123 Main St, Orlando, FL 32801, USA" -> "Orlando, FL"
const cityOf = (address: string | null) => {
  const parts = address?.split(",").map((p) => p.trim()).filter((p) => p !== "USA") ?? [];
  if (parts.length < 3) return null;
  const state = parts[parts.length - 1]!.replace(/\s*\d{5}(-\d{4})?$/, "");
  return `${parts[parts.length - 2]}, ${state}`;
};

const readMeta = async (slug: string) => {
  const c = r2();
  if (!c) return null;
  const res = await c.client.fetch(`${c.base}/${slug}/_meta.json`);
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  try {
    return obj(await res.json());
  } catch {
    return null;
  }
};

const words = (slug: string) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
// some folders only carry the folder name as their name ("chowder-teds--ChIJ…"): drop the Place ID, show it as words
const displayName = (name: string) => {
  const base = name.split("--")[0]!;
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(base) ? words(base) : name;
};

const toProject = (slug: string, meta: Record<string, unknown>, keys: Set<string>, createdAt: string | null): ShowcaseProject | null => {
  const business = obj(meta.business);
  const showcase = obj(meta.showcase);
  if (showcase.hidden === true) return null;
  const address = str(business.address);
  const category = str(business.category);
  return {
    slug,
    path: slug,
    // last resort: the folder's name part, "jose-artigas-handyman" -> "Jose Artigas Handyman" (never the Place ID)
    name: displayName(str(business.name) ?? str(meta.name) ?? words(slug.split("--")[0]!)),
    category,
    industry: industryOf(str(showcase.industry), category),
    address,
    mapsUrl: mapsUrlOf(business, slug),
    city: cityOf(address),
    rating: num(business.rating),
    reviewCount: num(business.reviewCount),
    hours: strings(business.hours),
    title: str(showcase.title),
    summary: str(showcase.summary) ?? str(showcase.description) ?? str(meta.description),
    hasVideo: keys.has(`${slug}/preview.mp4`),
    hasPoster: keys.has(`${slug}/preview.jpg`),
    hasSite: keys.has(`${slug}/index.html`),
    createdAt,
  };
};

const projects = cached(async () => {
  const { slugs, keys } = await listBucket();
  const list = await Promise.all(
    [...slugs].map(async ([slug, createdAt]) =>
      toProject(slug, keys.has(`${slug}/_meta.json`) ? ((await readMeta(slug)) ?? {}) : {}, keys, createdAt || null),
    ),
  );
  // newest first by R2 creation time; ISO strings compare as dates
  const sorted = list.filter((p): p is ShowcaseProject => p !== null).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  // Public URL = the name part of the folder. When two businesses share a name, the oldest keeps the short
  // URL and the others keep their full folder name, so a URL never changes once it's out there.
  const taken = new Set<string>();
  for (const p of [...sorted].reverse()) {
    const short = p.slug.split("--")[0]!.toLowerCase();
    p.path = short && !taken.has(short) ? short : p.slug;
    taken.add(p.path);
  }
  return sorted;
});

export const listShowcase = async (): Promise<ShowcaseProject[]> => {
  if (!r2()) return [];
  try {
    return await projects();
  } catch (err) {
    console.error("showcase:", err);
    return [];
  }
};

/** A project by its public path, or by its full folder name (old links; the page 301s those to the path). */
export const getShowcase = async (path: string) => {
  const list = await listShowcase();
  return list.find((p) => p.path === path) ?? list.find((p) => p.slug === path) ?? null;
};

export const mediaUrl = (p: ShowcaseProject, file: MediaFile) => `/showcase/media/${p.path}/${file}`;
export const siteUrl = (p: ShowcaseProject) => `/showcase/site/${p.path}/index.html`;

/** Streams one whitelisted media file. Range and conditional headers are forwarded so Safari can seek. */
export const getMedia = (slug: string, file: MediaFile, headers: Record<string, string>) => {
  const c = r2();
  if (!c || !SLUG.test(slug)) return null;
  return c.client.fetch(`${c.base}/${encodeURIComponent(slug)}/${file}`, { headers });
};

// Agency-only files at the folder root: never part of the website, never served.
const NON_SITE_FILES = new Set(["_meta.json", "presentation.html", "preview.mp4", "preview.jpg"]);

// "." and ".." segments would be resolved by the URL parser and escape the folder (or the bucket).
const isSafePath = (path: string) =>
  path.split("/").every((seg) => seg !== "" && seg !== "." && seg !== ".." && !seg.startsWith(".") && !seg.includes("\\"));

/**
 * One file of a site, resolved the way a static host does: "" -> index.html, "about/" ->
 * about/index.html, "about" -> about, then about.html, then about/index.html. Returns the R2
 * response and the key it came from, or null for anything unsafe, agency-only or missing.
 */
export const getSiteFile = async (slug: string, rest: string, headers: Record<string, string>) => {
  const c = r2();
  if (!c || !SLUG.test(slug)) return null;
  const path = rest === "" || rest.endsWith("/") ? `${rest}index.html` : rest;
  if (!isSafePath(path) || NON_SITE_FILES.has(path)) return null;
  const tries = /\.[a-z0-9]+$/i.test(path) ? [path] : [path, `${path}.html`, `${path}/index.html`];
  for (const key of tries) {
    const res = await c.client.fetch(`${c.base}/${encodeURIComponent(slug)}/${key.split("/").map(encodeURIComponent).join("/")}`, { headers });
    if (res.ok || res.status === 304) return { res, key };
    await res.body?.cancel();
  }
  return null;
};

/**
 * Fingerprint stamped into every showcase file we serve (see the site route): a code that is the same for
 * one design every time, so a web search for it finds copies and ties them back to this preview.
 */
export const fingerprint = (slug: string) => `ASA-${createHash("sha256").update(`showcase:${slug}`).digest("hex").slice(0, 10).toUpperCase()}`;

export const copyrightNotice = (p: ShowcaseProject) =>
  `© ${new Date().getFullYear()} ${site.company}. All rights reserved. Sample design for ${p.name}, shown for preview only and not licensed for use. Copying, reuse or redistribution of this design, code or text without written permission is prohibited. ${new URL(`/showcase/${p.path}`, seo.site.url).href} · ${fingerprint(p.slug)}`;
