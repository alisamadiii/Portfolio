import "server-only";

import type { ChatProductOptions } from "@workspace/drizzle/schema";

import { sanitizeText } from "../shared";
import { toCentsLoose } from "./lines";
import type { ProductInput, } from "./types";

// Wix Headless with only the OAuth app's PUBLIC client id (what Bunny's Donut
// Shop and demo/wix use): anonymous visitor tokens, Wix Stores products or
// Wix Restaurants menu items, and a hosted-checkout URL from the eCom cart.

const API = "https://www.wixapis.com";
export const STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";
export const RESTAURANTS_APP_ID = "9a5d83fd-8570-482e-81ab-cfa88942ee60";

export class WixError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type Grant = { at: string; rt: string; exp: number };

async function grant(clientId: string, body: Record<string, string>): Promise<Grant> {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new WixError(res.status === 400 || res.status === 401 ? "Wix rejected the client id." : `Wix token: ${res.status}`, res.status);
  const d = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return { at: d.access_token, rt: d.refresh_token, exp: Date.now() + (d.expires_in - 120) * 1000 };
}

const readTokens = new Map<string, Grant>();
/** Shared anonymous token for public reads (menus, products), per client id. */
export async function anonymousToken(clientId: string): Promise<string> {
  const c = readTokens.get(clientId);
  if (c && c.exp > Date.now()) return c.at;
  const g = await grant(clientId, { grantType: "anonymous" });
  readTokens.set(clientId, g);
  return g.at;
}
/** A fresh visitor identity (its own empty cart), used once per checkout. */
export const visitorGrant = (clientId: string) => grant(clientId, { grantType: "anonymous" });
export const visitorToken = (clientId: string) => visitorGrant(clientId).then((g) => g.at);
/** The same visitor again, from the refresh token saved with a checkout link. */
export const visitorRefresh = (clientId: string, refreshToken: string) => grant(clientId, { grantType: "refresh_token", refreshToken }).then((g) => g.at);

export async function wixFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: token, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new WixError(`${path}: ${res.status} ${(await res.text()).slice(0, 300)}`, res.status);
  return (await res.json()) as T;
}

/** Resized wixstatic image (600px fill), like demo/wix's wixImage: full-size originals are slow in a carousel. */
export const wixImage = (url: string | null | undefined, size = 600): string | null => {
  if (!url) return null;
  const m = url.match(/^https:\/\/static\.wixstatic\.com\/media\/([^/?#]+)$/);
  return m ? `https://static.wixstatic.com/media/${m[1]}/v1/fill/w_${size},h_${size},al_c,q_85/${m[1]}` : url;
};

// ─── Wix Stores ─────────────────────────────────────────────────

export type RawStoresProduct = {
  id: string;
  name: string;
  slug: string;
  currency?: string;
  visible?: boolean;
  actualPriceRange?: { minValue?: { amount?: string } };
  media?: { main?: { image?: { url?: string } } };
  plainDescription?: string;
  productType?: string;
  inventory?: { availabilityStatus?: string };
  options?: { name: string; choicesSettings?: { choices?: { name: string; visible?: boolean }[] } }[];
  variantsInfo?: { variants?: { id: string; visible?: boolean; choices?: { optionChoiceNames?: { optionName?: string; choiceName?: string } }[]; price?: { actualPrice?: { amount?: string } }; inventoryStatus?: { inStock?: boolean } }[] };
};

/** Pure: Wix Stores product → ours. Product page = <site>/product-page/<slug> when the site URL is known. */
export const mapWixStoresProduct = (p: RawStoresProduct, siteUrl: string | null): ProductInput => {
  const variants = (p.variantsInfo?.variants ?? [])
    .filter((v) => v.visible !== false)
    .map((v) => {
      const sel = Object.fromEntries((v.choices ?? []).map((c) => [c.optionChoiceNames?.optionName ?? "", c.optionChoiceNames?.choiceName ?? ""]));
      return { id: v.id, title: Object.values(sel).filter(Boolean).join(" / ") || p.name, priceCents: toCentsLoose(v.price?.actualPrice?.amount), available: v.inventoryStatus?.inStock ?? true, selectedOptions: sel };
    });
  const options: ChatProductOptions = {
    variants,
    options: (p.options ?? []).map((o) => ({ name: o.name, values: (o.choicesSettings?.choices ?? []).filter((c) => c.visible !== false).map((c) => c.name) })),
  };
  const img = p.media?.main?.image?.url;
  return {
    externalId: p.id,
    name: sanitizeText(p.name, 120),
    priceCents: toCentsLoose(p.actualPriceRange?.minValue?.amount),
    currency: p.currency ?? "USD",
    imageUrl: wixImage(img),
    url: siteUrl ? `${siteUrl.replace(/\/$/, "")}/product-page/${p.slug}` : null,
    details: sanitizeText(p.plainDescription ?? "", 160),
    attrs: { ...(p.productType ? { type: p.productType } : {}) },
    available: p.inventory?.availabilityStatus !== "OUT_OF_STOCK",
    options,
  };
};

export async function fetchWixStores(clientId: string, siteUrl: string | null): Promise<ProductInput[]> {
  const token = await anonymousToken(clientId);
  const out: ProductInput[] = [];
  let cursor: string | undefined;
  do {
    const d = await wixFetch<{ products: RawStoresProduct[]; pagingMetadata?: { cursors?: { next?: string } } }>("/stores/v3/products/query", token, {
      method: "POST",
      body: JSON.stringify({ query: { filter: { visible: true }, cursorPaging: { limit: 100, ...(cursor ? { cursor } : {}) } }, fields: ["CURRENCY", "VARIANT_OPTION_CHOICE_NAMES", "PLAIN_DESCRIPTION"] }),
    });
    for (const p of d.products) out.push(mapWixStoresProduct(p, siteUrl));
    cursor = d.pagingMetadata?.cursors?.next || undefined;
  } while (cursor && out.length < 2000);
  return out;
}

// ─── Wix Restaurants ────────────────────────────────────────────

export type RawMenu = { id: string; name: string; description?: string; visible?: boolean; sectionIds?: string[] };
export type RawSection = { id: string; name: string; description?: string; visible?: boolean; itemIds?: string[] };
export type RawItem = {
  id: string;
  name: string;
  description?: string;
  visible?: boolean;
  image?: { url?: string };
  priceInfo?: { price?: string };
  priceVariants?: { variants?: { variantId: string; priceInfo?: { price?: string } }[] };
  orderSettings?: { inStock?: boolean };
  modifierGroups?: { id: string }[];
};
export type RawGroup = { id: string; name?: string; rule?: { required?: boolean; minSelections?: number; maxSelections?: number }; modifiers?: { id: string; additionalCharge?: string }[] };
export type RawModifier = { id: string; name: string; inStock?: boolean };
export type RawOperation = { id: string; name?: string; default?: boolean; onlineOrderingStatus?: string; scheduling?: { type?: string } };

export type RestaurantsData = {
  menus: RawMenu[];
  sections: RawSection[];
  items: RawItem[];
  variants: { id: string; name: string }[];
  operations: RawOperation[];
  modifierGroups: RawGroup[];
  modifiers: RawModifier[];
};

export async function fetchRestaurantsData(clientId: string): Promise<RestaurantsData> {
  const token = await anonymousToken(clientId);
  const get = <T,>(path: string) => wixFetch<T>(path, token);
  const [m, s, i, v, o, g, d] = await Promise.all([
    get<{ menus: RawMenu[] }>("/restaurants/menus-menu/v1/menus"),
    get<{ sections: RawSection[] }>("/restaurants/menus-section/v1/sections"),
    get<{ items: RawItem[] }>("/restaurants/menus-item/v1/items"),
    get<{ variants: { id: string; name: string }[] }>("/restaurants/item-variants/v1/variants"),
    get<{ operations: RawOperation[] }>("/restaurants-operations/v1/operations"),
    get<{ modifierGroups: RawGroup[] }>("/restaurants/item-modifier-group/v1/modifier-groups"),
    get<{ modifiers: RawModifier[] }>("/restaurants/item-modifiers/v1/modifiers"),
  ]);
  return { menus: m.menus ?? [], sections: s.sections ?? [], items: i.items ?? [], variants: v.variants ?? [], operations: o.operations ?? [], modifierGroups: g.modifierGroups ?? [], modifiers: d.modifiers ?? [] };
}

/** Pure: menus → one product per visible dish, with the ids a cart line needs (operation, menu, section) and its modifier groups. */
export function mapWixRestaurants(data: RestaurantsData, listingUrl: string | null): ProductInput[] {
  const groupById = new Map(data.modifierGroups.map((g) => [g.id, g]));
  const modById = new Map(data.modifiers.map((m) => [m.id, m]));
  const sectionById = new Map(data.sections.map((s) => [s.id, s]));
  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const variantName = new Map(data.variants.map((v) => [v.id, v.name]));
  const enabled = data.operations.filter((o) => o.onlineOrderingStatus === "ENABLED");
  // Wix doesn't link menus to operations; match by name ("Catering Menu" ↔ "Catering"), else the default ASAP one.
  const opFor = (menuName: string) => {
    const word = (s?: string) => s?.toLowerCase().split(/\s+/)[0];
    return (
      enabled.find((o) => o.name && menuName.toLowerCase().includes(word(o.name) ?? "") && word(o.name) !== "regular") ??
      enabled.find((o) => o.scheduling?.type === "ASAP" && o.default) ??
      enabled.find((o) => o.scheduling?.type === "ASAP") ??
      enabled[0]
    );
  };
  const out: ProductInput[] = [];
  const seen = new Set<string>();
  for (const menu of data.menus.filter((m) => m.visible !== false)) {
    const op = opFor(menu.name);
    for (const section of (menu.sectionIds ?? []).map((id) => sectionById.get(id)).filter((s): s is RawSection => !!s && s.visible !== false)) {
      for (const item of (section.itemIds ?? []).map((id) => itemById.get(id)).filter((i): i is RawItem => !!i && i.visible !== false)) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const priceVariants = (item.priceVariants?.variants ?? []).map((v) => ({ id: v.variantId, name: variantName.get(v.variantId) ?? "Option", priceCents: toCentsLoose(v.priceInfo?.price) }));
        const modifierGroups = (item.modifierGroups ?? [])
          .map((g) => groupById.get(g.id))
          .filter((g): g is RawGroup => !!g)
          .map((g) => ({
            id: g.id,
            name: g.name ?? "Choice",
            min: g.rule?.minSelections ?? (g.rule?.required ? 1 : 0),
            max: g.rule?.maxSelections ?? 1,
            modifiers: (g.modifiers ?? []).flatMap((m) => {
              const mod = modById.get(m.id);
              return mod && mod.inStock !== false ? [{ id: m.id, name: mod.name, surchargeCents: toCentsLoose(m.additionalCharge) ?? 0 }] : [];
            }),
          }));
        const price = toCentsLoose(item.priceInfo?.price) ?? (priceVariants.length ? Math.min(...priceVariants.map((v) => v.priceCents ?? Infinity)) : null);
        out.push({
          externalId: item.id,
          name: sanitizeText(item.name, 120),
          priceCents: price == null || !Number.isFinite(price) ? null : price,
          currency: "USD",
          imageUrl: wixImage(item.image?.url),
          url: listingUrl,
          details: sanitizeText(item.description ?? "", 160),
          attrs: { menu: menu.name, section: section.name },
          available: item.orderSettings?.inStock !== false && !!op,
          options: { operationId: op?.id, menuId: menu.id, sectionId: section.id, ...(priceVariants.length ? { priceVariants } : {}), ...(modifierGroups.length ? { modifierGroups } : {}) },
        });
      }
    }
  }
  return out;
}

/** Which Wix app the client id serves: Stores first, then Restaurants. */
export async function detectWixKind(clientId: string, siteUrl: string | null): Promise<{ kind: "stores" | "restaurants"; products: ProductInput[] }> {
  let storesError: unknown;
  try {
    const products = await fetchWixStores(clientId, siteUrl);
    if (products.length) return { kind: "stores", products };
  } catch (e) {
    storesError = e;
    if (e instanceof WixError && (e.status === 400 || e.status === 401)) throw e;
  }
  const products = mapWixRestaurants(await fetchRestaurantsData(clientId), siteUrl);
  if (products.length) return { kind: "restaurants", products };
  throw new Error(storesError instanceof Error ? `No products or menu items found (${storesError.message}).` : "No products or menu items found for this client id.");
}

// ─── Checkout ───────────────────────────────────────────────────

export type WixLine = { catalogItemId: string; quantity: number; variantId?: string; priceVariantId?: string; operationId?: string; menuId?: string; sectionId?: string; modifierGroups?: { id: string; modifiers: { id: string }[] }[] };

/** Pure: the catalogReference Wix's own widgets send (Stores: variant; Restaurants: operation/menu/section + modifiers). */
export const wixCatalogLine = (kind: "stores" | "restaurants", l: WixLine) =>
  kind === "stores"
    ? { quantity: l.quantity, catalogReference: { appId: STORES_APP_ID, catalogItemId: l.catalogItemId, options: l.variantId ? { variantId: l.variantId } : {} } }
    : {
        quantity: l.quantity,
        catalogReference: {
          appId: RESTAURANTS_APP_ID,
          catalogItemId: l.catalogItemId,
          options: {
            operationId: l.operationId,
            menuId: l.menuId,
            menuSectionId: l.sectionId,
            sectionId: l.sectionId,
            ...(l.priceVariantId ? { priceVariant: { id: l.priceVariantId } } : {}),
            ...(l.modifierGroups?.length ? { modifierGroups: l.modifierGroups } : {}),
          },
        },
      };

type WixSlot = { fulfilmentType?: string; timeSlotStatus?: string; timeSlot?: { startTime?: string; endTime?: string; orderSchedulingType?: string } };

/**
 * Pure: the set-delivery-method code for the shop's next pickup slot. "PICKUP|ASAP" while
 * the shop is open; "PICKUP|<startMs>|<endMs>" for the next opening (Wix refuses ASAP when
 * closed, and the hosted checkout has no time picker). Null when pickup isn't offered.
 */
export const pickupCodeFor = (slots: WixSlot[]): string | null => {
  const slot = slots.find((x) => x.fulfilmentType === "PICKUP" && x.timeSlotStatus !== "UNAVAILABLE")?.timeSlot;
  if (!slot) return null;
  if (slot.orderSchedulingType === "ASAP") return "PICKUP|ASAP";
  const start = Date.parse(slot.startTime ?? ""), end = Date.parse(slot.endTime ?? "");
  return Number.isNaN(start) || Number.isNaN(end) ? null : `PICKUP|${start}|${end}`;
};

/** Puts the visitor's restaurant cart on the next pickup slot (the shop confirms the exact time). */
export async function setPickup(token: string, operationId: string) {
  const { timeslotsPerFulfillmentType = [] } = await wixFetch<{ timeslotsPerFulfillmentType?: WixSlot[] }>(`/restaurants-operations/v1/operations/${operationId}/first-available-time-slot-per-fulfillment-type`, token);
  const code = pickupCodeFor(timeslotsPerFulfillmentType);
  if (!code) throw new WixError("The shop isn't taking pickup orders right now.", 409);
  await wixFetch("/ecom/v2/carts/current/set-delivery-method", token, { method: "POST", body: JSON.stringify({ deliveryMethod: { code } }) });
}

export type WixCheckoutUrls = { siteUrl: string | null; listingUrl: string | null };

/** Wix's hosted checkout for a cart/checkout id. The URL carries a 5-minute session token, so build it right before the redirect. */
export async function wixRedirectUrl(token: string, checkoutId: string, urls: WixCheckoutUrls) {
  const origin = urls.siteUrl?.replace(/\/$/, "") ?? "https://www.wix.com";
  const back = urls.listingUrl ?? origin;
  const rs = await wixFetch<{ redirectSession: { fullUrl: string } }>("/headless/v1/redirect-session", token, {
    method: "POST",
    body: JSON.stringify({ ecomCheckout: { checkoutId }, callbacks: { postFlowUrl: back, thankYouPageUrl: origin, cartPageUrl: back } }),
  });
  return rs.redirectSession.fullUrl;
}

/**
 * Fresh visitor → cart with the lines → (Stores) checkout. Returns the ids the
 * checkout link needs to open Wix's hosted checkout later (see checkout-link.ts):
 * the hosted URL itself expires in minutes, so it is built on click, not here.
 */
export async function wixCheckout(clientId: string, kind: "stores" | "restaurants", lines: WixLine[]) {
  const visitor = await visitorGrant(clientId);
  const token = visitor.at;
  let checkoutId: string;
  const operationId = lines.find((l) => l.operationId)?.operationId ?? null;
  if (kind === "stores") {
    await wixFetch<{ cart: { id: string } }>("/ecom/v1/carts/current/add-to-cart", token, { method: "POST", body: JSON.stringify({ lineItems: lines.map((l) => wixCatalogLine("stores", l)) }) });
    const co = await wixFetch<{ checkoutId: string }>("/ecom/v1/carts/current/create-checkout", token, { method: "POST", body: JSON.stringify({ channelType: "WEB" }) });
    checkoutId = co.checkoutId;
  } else {
    const d = await wixFetch<{ cart: { id: string } }>("/ecom/v2/carts/current/add-line-items", token, { method: "POST", body: JSON.stringify({ catalogItems: lines.map((l) => wixCatalogLine("restaurants", l)) }) });
    checkoutId = d.cart.id;
    // Restaurant orders need a fulfilment choice before the hosted checkout works.
    if (operationId) await setPickup(token, operationId);
  }
  let totalCents: number | null = null;
  try {
    const { checkout } = await wixFetch<{ checkout?: { priceSummary?: { total?: { amount?: string } } } }>(`/ecom/v1/checkouts/${checkoutId}`, token);
    totalCents = toCentsLoose(checkout?.priceSummary?.total?.amount);
  } catch {
    /* total is a nicety */
  }
  return { checkoutId, operationId, refreshToken: visitor.rt, totalCents, currency: "USD", warning: null as string | null };
}

/** On click: the same visitor again, the pickup slot refreshed (a link may be opened the next day), then a fresh hosted URL. */
export async function wixResumeCheckout(clientId: string, refreshToken: string, checkoutId: string, operationId: string | null, urls: WixCheckoutUrls) {
  const token = await visitorRefresh(clientId, refreshToken);
  if (operationId) await setPickup(token, operationId).catch(() => undefined);
  return wixRedirectUrl(token, checkoutId, urls);
}

/** The raw escape hatch the store skill may teach: any wixapis.com path with a visitor token. */
export const wixApiUrl = (path: string): string | null => {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("..")) return null;
  return `${API}${path}`;
};
