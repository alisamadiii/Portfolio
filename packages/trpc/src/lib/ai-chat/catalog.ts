import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubChatCatalog,
  hubChatProduct,
  type ChatCatalogProvider,
  type ChatFieldMap,
} from "@workspace/drizzle/schema";

import { shopifyGql, shopifyStoreFor } from "../shopify";
import { parseCsv } from "./files";
import { formatPrice, sanitizeText } from "./shared";
import { fetchShopifyProducts } from "./stores/shopify-storefront";
import type { ProductInput } from "./stores/types";
import { detectWixKind, fetchRestaurantsData, fetchWixStores, mapWixRestaurants } from "./stores/wix";
import type { ProductCard } from "./types";

export type { ProductInput } from "./stores/types";

// Product catalogs the assistant can show: Shopify (synced through the
// connected store), a custom feed (JSON array or CSV on the client's site)
// and a manual list. Search is Postgres full text over name + details + attrs.

export type CatalogRow = typeof hubChatCatalog.$inferSelect;
export type ProductRow = typeof hubChatProduct.$inferSelect;

export const catalogsFor = (projectId: string) =>
  db.query.hubChatCatalog.findMany({ where: eq(hubChatCatalog.projectId, projectId), orderBy: [asc(hubChatCatalog.createdAt)] });

export async function ensureCatalog(projectId: string, provider: ChatCatalogProvider): Promise<CatalogRow> {
  const existing = await db.query.hubChatCatalog.findFirst({
    where: and(eq(hubChatCatalog.projectId, projectId), eq(hubChatCatalog.provider, provider)),
  });
  if (existing) return existing;
  const [row] = await db.insert(hubChatCatalog).values({ projectId, provider }).onConflictDoNothing().returning();
  return (
    row ??
    (await db.query.hubChatCatalog.findFirst({
      where: and(eq(hubChatCatalog.projectId, projectId), eq(hubChatCatalog.provider, provider)),
    }))!
  );
}

const searchText = (p: Pick<ProductInput, "name" | "details" | "attrs">) =>
  [p.name, p.details, ...Object.entries(p.attrs).map(([k, v]) => `${k} ${v}`)].join(" ").toLowerCase();

/** Replace a catalog's products with `items` (upsert + delete the rest). */
export async function replaceProducts(catalog: CatalogRow, items: ProductInput[]) {
  const now = new Date();
  await db.transaction(async (tx) => {
    const keep = new Set(items.map((i) => i.externalId));
    const existing = await tx
      .select({ id: hubChatProduct.id, externalId: hubChatProduct.externalId })
      .from(hubChatProduct)
      .where(eq(hubChatProduct.catalogId, catalog.id));
    const stale = existing.filter((e) => !keep.has(e.externalId)).map((e) => e.id);
    if (stale.length) await tx.delete(hubChatProduct).where(sql`${hubChatProduct.id} in ${stale}`);
    for (const batch of chunk(items, 100)) {
      await tx
        .insert(hubChatProduct)
        .values(
          batch.map((p) => ({
            catalogId: catalog.id,
            projectId: catalog.projectId,
            ...p,
            options: p.options ?? {},
            search: searchText(p),
            updatedAt: now,
          }))
        )
        .onConflictDoUpdate({
          target: [hubChatProduct.catalogId, hubChatProduct.externalId],
          set: {
            name: sql`excluded.name`,
            priceCents: sql`excluded.price_cents`,
            currency: sql`excluded.currency`,
            imageUrl: sql`excluded.image_url`,
            url: sql`excluded.url`,
            details: sql`excluded.details`,
            attrs: sql`excluded.attrs`,
            available: sql`excluded.available`,
            options: sql`excluded.options`,
            search: sql`excluded.search`,
            updatedAt: now,
          },
        });
    }
    await tx
      .update(hubChatCatalog)
      .set({ status: items.length ? "ready" : "empty", productCount: items.length, lastSyncedAt: now, error: null, updatedAt: now })
      .where(eq(hubChatCatalog.id, catalog.id));
  });
}

const chunk = <T>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// ─── Field mapping (feed) ───────────────────────────────────────

/** `a.b[0].c` style lookups on a feed row. */
export const pick = (row: unknown, path: string | undefined): unknown => {
  if (!path) return undefined;
  let cur: unknown = row;
  for (const seg of path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean)) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
};

const DEFAULT_MAP: Required<Omit<ChatFieldMap, "filters">> = {
  id: "id",
  name: "name",
  price: "price",
  currency: "currency",
  image: "image",
  url: "url",
  details: "details",
  available: "available",
};

export const toCents = (value: unknown): number | null => {
  if (value == null || value === "") return null;
  const digits = typeof value === "number" ? value : String(value).replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
};

const httpUrl = (value: unknown, base?: string | null): string | null => {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const u = base ? new URL(value, base) : new URL(value);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
};

/** One feed row → a product, with problems named. */
export const mapFeedRow = (
  row: unknown,
  map: ChatFieldMap,
  index: number,
  base?: string | null
): { product: ProductInput | null; problems: string[] } => {
  const m = { ...DEFAULT_MAP, ...stripEmpty(map) };
  const problems: string[] = [];
  const name = sanitizeText(pick(row, m.name), 120);
  if (!name) problems.push(`Row ${index + 1}: no name (field "${m.name}")`);
  const idRaw = pick(row, m.id);
  const externalId = sanitizeText(idRaw ?? name, 120) || `row-${index + 1}`;
  const url = httpUrl(pick(row, m.url), base);
  if (!url) problems.push(`Row ${index + 1}: no link (field "${m.url}")`);
  const image = httpUrl(pick(row, m.image), base);
  const priceCents = toCents(pick(row, m.price));
  const currency = sanitizeText(pick(row, m.currency), 3).toUpperCase() || "USD";
  const availableRaw = pick(row, m.available);
  const available = availableRaw == null ? true : !(availableRaw === false || /^(false|0|no|sold)$/i.test(String(availableRaw)));
  const attrsSource = (row && typeof row === "object" && "attrs" in (row as object) ? (row as { attrs: unknown }).attrs : row) as unknown;
  const attrs: Record<string, string | number | boolean> = {};
  if (attrsSource && typeof attrsSource === "object") {
    for (const [k, v] of Object.entries(attrsSource as Record<string, unknown>)) {
      if (["id", "name", "price", "currency", "image", "url", "details", "available", "attrs"].includes(k)) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") attrs[k] = typeof v === "string" ? sanitizeText(v, 80) : v;
    }
  }
  if (map.filters?.length) {
    for (const k of Object.keys(attrs)) if (!map.filters.includes(k)) delete attrs[k];
  }
  if (!name) return { product: null, problems };
  return {
    product: {
      externalId,
      name,
      priceCents,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD",
      imageUrl: image,
      url,
      details: sanitizeText(pick(row, m.details), 160),
      attrs,
      available,
    },
    problems,
  };
};

const stripEmpty = (map: ChatFieldMap) =>
  Object.fromEntries(Object.entries(map).filter(([, v]) => (Array.isArray(v) ? true : typeof v === "string" && v.trim()))) as ChatFieldMap;

/** Parse a feed body (JSON array, `{products:[…]}`, `{items:[…]}` or CSV). */
export const parseFeed = (body: string, contentType: string): { rows: unknown[]; format: "json" | "csv" } => {
  const trimmed = body.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{") || /json/i.test(contentType)) {
    const data = JSON.parse(trimmed) as unknown;
    const rows = Array.isArray(data)
      ? data
      : data && typeof data === "object"
        ? ((data as Record<string, unknown>).products ?? (data as Record<string, unknown>).items ?? (data as Record<string, unknown>).data)
        : null;
    if (!Array.isArray(rows)) throw new Error("The feed must be a JSON array of products (or { products: [...] }).");
    return { rows, format: "json" };
  }
  const table = parseCsv(trimmed);
  if (table.length < 2) throw new Error("The CSV needs a header row and at least one product.");
  const [header, ...body2] = table;
  const rows = body2
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => Object.fromEntries(header!.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
  return { rows, format: "csv" };
};

export const FEED_MAX_BYTES = 5_000_000;
export const FEED_MAX_PRODUCTS = 2000;

export async function fetchFeed(url: string): Promise<{ rows: unknown[]; format: "json" | "csv"; fields: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Enter a full URL, like https://yoursite.com/products.json");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("The feed URL must start with https://");
  const res = await fetch(parsed, {
    headers: { accept: "application/json,text/csv,text/plain;q=0.9", "user-agent": "AliSamadiChat/1.0" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`The feed answered ${res.status}.`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > FEED_MAX_BYTES) throw new Error("The feed is larger than 5 MB.");
  const { rows, format } = parseFeed(new TextDecoder().decode(buf), res.headers.get("content-type") ?? "");
  const fields = new Set<string>();
  for (const r of rows.slice(0, 20)) {
    if (r && typeof r === "object") {
      for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
        fields.add(k);
        if (v && typeof v === "object" && !Array.isArray(v)) for (const kk of Object.keys(v as object)) fields.add(`${k}.${kk}`);
        if (Array.isArray(v) && v.length) fields.add(`${k}[0]`);
      }
    }
  }
  return { rows: rows.slice(0, FEED_MAX_PRODUCTS), format, fields: [...fields] };
}

export async function syncFeedCatalog(catalog: CatalogRow) {
  if (!catalog.feedUrl) throw new Error("No feed URL.");
  try {
    const { rows } = await fetchFeed(catalog.feedUrl);
    const products: ProductInput[] = [];
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const { product } = mapFeedRow(r, catalog.fieldMap, i, catalog.feedUrl);
      if (product && !seen.has(product.externalId)) {
        seen.add(product.externalId);
        products.push(product);
      }
    });
    await replaceProducts(catalog, products);
    return { count: products.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await db.update(hubChatCatalog).set({ status: "error", error: message, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
    throw error;
  }
}

// ─── Shopify ────────────────────────────────────────────────────

const SHOPIFY_PRODUCTS = /* GraphQL */ `
  query ChatProducts($first: Int!, $after: String) {
    products(first: $first, after: $after, query: "status:active", sortKey: UPDATED_AT, reverse: true) {
      nodes {
        id
        title
        handle
        productType
        vendor
        tags
        onlineStoreUrl
        totalInventory
        tracksInventory
        description(truncateAt: 160)
        featuredMedia { preview { image { url(transform: { maxWidth: 600, maxHeight: 600 }) } } }
        priceRangeV2 { minVariantPrice { amount currencyCode } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;
type ShopifyNode = {
  id: string;
  title: string;
  handle: string;
  productType: string | null;
  vendor: string | null;
  tags: string[];
  onlineStoreUrl: string | null;
  totalInventory: number | null;
  tracksInventory: boolean;
  description: string | null;
  featuredMedia: { preview: { image: { url: string } | null } | null } | null;
  priceRangeV2: { minVariantPrice: { amount: string; currencyCode: string } };
};

export async function syncShopifyCatalog(catalog: CatalogRow) {
  const store = await shopifyStoreFor(catalog.projectId);
  if (!store) throw new Error("Connect Shopify in the Shopify app first.");
  try {
    const products: ProductInput[] = [];
    let after: string | null = null;
    do {
      const data: { products: { nodes: ShopifyNode[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await shopifyGql(
        store,
        SHOPIFY_PRODUCTS,
        { first: 100, after }
      );
      for (const n of data.products.nodes) {
        const url = n.onlineStoreUrl ?? `https://${store.shopDomain}/products/${n.handle}`;
        products.push({
          externalId: n.id,
          name: sanitizeText(n.title, 120),
          priceCents: toCents(n.priceRangeV2.minVariantPrice.amount),
          currency: n.priceRangeV2.minVariantPrice.currencyCode,
          imageUrl: n.featuredMedia?.preview?.image?.url ?? null,
          url,
          details: sanitizeText(n.description ?? n.productType ?? "", 160),
          attrs: {
            ...(n.productType ? { type: n.productType } : {}),
            ...(n.vendor ? { brand: n.vendor } : {}),
            ...(n.tags.length ? { tags: n.tags.slice(0, 10).join(", ") } : {}),
          },
          available: !n.tracksInventory || (n.totalInventory ?? 0) > 0,
        });
      }
      after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    } while (after && products.length < FEED_MAX_PRODUCTS);
    await replaceProducts(catalog, products);
    return { count: products.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await db.update(hubChatCatalog).set({ status: "error", error: message, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
    throw error;
  }
}

// ─── Stores with a public value (Storefront token / Wix client id) ──

const hostOfUrl = (u: string | null | undefined) => {
  try {
    return u ? new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

/** The project's catalog that can take orders (has a public store config), if any. */
export const storeCatalogFor = async (projectId: string) =>
  (await catalogsFor(projectId)).find((c) => c.config && c.productCount > 0 && c.status === "ready") ?? null;

/** Re-sync a shopify / wix catalog from its public config (Shopify without a token falls back to the connected Admin app). */
export async function syncStoreCatalog(catalog: CatalogRow, siteUrl: string | null = null) {
  const cfg = catalog.config;
  if (catalog.provider === "shopify" && !cfg) return syncShopifyCatalog(catalog);
  if (!cfg) throw new Error("This store has no access set up. Open Connect and add it.");
  try {
    let products: ProductInput[];
    let patch: Partial<CatalogRow> = {};
    if (cfg.kind === "shopify_storefront") {
      products = await fetchShopifyProducts(cfg);
      patch = { storeHost: hostOfUrl(cfg.domain) };
    } else if (cfg.wixKind === "stores") {
      products = await fetchWixStores(cfg.clientId, siteUrl);
    } else if (cfg.wixKind === "restaurants") {
      products = mapWixRestaurants(await fetchRestaurantsData(cfg.clientId), catalog.listingUrl ?? siteUrl);
    } else {
      const found = await detectWixKind(cfg.clientId, siteUrl);
      products = found.kind === "restaurants" ? mapWixRestaurants(await fetchRestaurantsData(cfg.clientId), catalog.listingUrl ?? siteUrl) : found.products;
      patch = { config: { ...cfg, wixKind: found.kind } };
    }
    if (cfg.kind === "wix") patch.storeHost = hostOfUrl(siteUrl) ?? "wix.com";
    if (Object.keys(patch).length) await db.update(hubChatCatalog).set({ ...patch, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
    await replaceProducts(catalog, products);
    return { count: products.length, kind: cfg.kind === "wix" ? (patch.config as CatalogRow["config"] & { kind: "wix" })?.wixKind ?? cfg.wixKind ?? null : "shopify_storefront" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await db.update(hubChatCatalog).set({ status: "error", error: message, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
    throw error;
  }
}

// ─── Search ─────────────────────────────────────────────────────

export type ProductSearch = {
  query?: string;
  filters?: Record<string, string | number | boolean>;
  minPriceCents?: number | null;
  maxPriceCents?: number | null;
  limit?: number;
};

/** tsquery from free text: every word a prefix match, OR'd so partial matches still rank. */
export const toTsQuery = (query: string): string | null => {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .slice(0, 8);
  if (!words.length) return null;
  return words.map((w) => `${w.replace(/-/g, "")}:*`).join(" | ");
};

/** Pure filter used by the DB-free tests and as a second pass on attrs. */
export const matchesFilters = (attrs: Record<string, unknown>, filters: Record<string, string | number | boolean> | undefined) => {
  if (!filters) return true;
  return Object.entries(filters).every(([k, v]) => {
    const a = attrs[k];
    if (a == null) return false;
    if (typeof v === "number") return Number(a) === v;
    if (typeof v === "boolean") return Boolean(a) === v;
    return String(a).toLowerCase().includes(String(v).toLowerCase());
  });
};

export async function searchProducts(projectId: string, search: ProductSearch) {
  const limit = Math.min(Math.max(search.limit ?? 10, 1), 10);
  const ts = search.query ? toTsQuery(search.query) : null;
  const fetchRows = (ts: string | null) => {
    const conditions = [eq(hubChatProduct.projectId, projectId), eq(hubChatProduct.available, true)];
    if (ts) conditions.push(sql`to_tsvector('simple', ${hubChatProduct.search}) @@ to_tsquery('simple', ${ts})`);
    if (search.minPriceCents != null) conditions.push(sql`${hubChatProduct.priceCents} >= ${search.minPriceCents}`);
    if (search.maxPriceCents != null) conditions.push(sql`${hubChatProduct.priceCents} <= ${search.maxPriceCents}`);
    // No text query: order by recency only. A literal `0` rank would render as
    // "ORDER BY 0", which Postgres reads as a column position and rejects.
    // Products of a connected store (checkout-able, with photos) outrank a manual list or feed that repeats them.
    const fromStore = sql`exists (select 1 from hub_chat_catalog c where c.id = ${hubChatProduct.catalogId} and c.config is not null)`;
    const order = ts
      ? [desc(fromStore), desc(sql`ts_rank(to_tsvector('simple', ${hubChatProduct.search}), to_tsquery('simple', ${ts}))`), desc(hubChatProduct.updatedAt)]
      : [desc(fromStore), desc(hubChatProduct.updatedAt)];
    return db
      .select()
      .from(hubChatProduct)
      .where(and(...conditions))
      .orderBy(...order)
      .limit(60);
  };
  const rows = await fetchRows(ts);
  const filtered = rows.filter((r) => matchesFilters(r.attrs, search.filters));
  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hubChatProduct)
    .where(and(eq(hubChatProduct.projectId, projectId), eq(hubChatProduct.available, true)));
  // A text query that matches nothing ("products", "motorcycles") still tells
  // the assistant what the catalog holds, as names only: no cards, so "do you
  // sell X" gets an honest no while "what do you sell" can be answered.
  const catalog = ts && !rows.length && n ? (await fetchRows(null)).map((r) => r.name).slice(0, 20) : undefined;
  return { items: filtered.slice(0, limit), total: ts || search.filters ? filtered.length : n, catalogTotal: n, catalog };
}

export const productById = (projectId: string, id: string) =>
  db.query.hubChatProduct.findFirst({ where: and(eq(hubChatProduct.projectId, projectId), eq(hubChatProduct.id, id)) });

export const toCard = (p: ProductRow, fallbackUrl: string | null): ProductCard => ({
  id: p.id,
  name: p.name,
  price: formatPrice(p.priceCents, p.currency),
  details: p.details,
  image: p.imageUrl ?? "",
  url: p.url ?? fallbackUrl ?? "",
});

export const productSpecs = (p: ProductRow) =>
  Object.entries(p.attrs)
    .filter(([k]) => k !== "tags")
    .slice(0, 3)
    .map(([k, v]) => ({ label: k.charAt(0).toUpperCase() + k.slice(1), value: String(v) }));
