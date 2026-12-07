import "server-only";

import type { ChatProductOptions } from "@workspace/drizzle/schema";

import { sanitizeText } from "../shared";
import { toCentsLoose } from "./lines";
import type { ProductInput } from "./types";

// Shopify with the PUBLIC Storefront token (what Jax Auto Lab ships to the
// browser): products with variants, and a checkout URL from cartCreate.
// No app install, no Admin API.

export type ShopifyStorefrontConfig = { domain: string; storefrontToken: string };

const API_VERSION = "2026-10";
const MAX_PRODUCTS = 2000;

export const normalizeShopDomain = (s: string) =>
  s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export async function storefrontGql<T>(cfg: ShopifyStorefrontConfig, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${normalizeShopDomain(cfg.domain)}/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Storefront-Access-Token": cfg.storefrontToken },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("Shopify rejected the Storefront token.");
  if (!res.ok) throw new Error(`Shopify answered ${res.status}.`);
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
  if (!json.data) throw new Error("Shopify returned no data.");
  return json.data;
}

export type StorefrontProduct = {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  productType: string | null;
  vendor: string | null;
  tags: string[];
  onlineStoreUrl: string | null;
  availableForSale: boolean;
  featuredImage: { url: string } | null;
  priceRange: { minVariantPrice: { amount: string; currencyCode: string } };
  options: { name: string; optionValues: { name: string }[] }[];
  variants: { nodes: { id: string; title: string; availableForSale: boolean; price: { amount: string; currencyCode: string }; selectedOptions: { name: string; value: string }[] }[] };
};

const PRODUCTS = /* GraphQL */ `
  query ChatProducts($first: Int!, $after: String) {
    products(first: $first, after: $after, sortKey: UPDATED_AT, reverse: true) {
      nodes {
        id handle title description productType vendor tags onlineStoreUrl availableForSale
        featuredImage { url(transform: { maxWidth: 600, maxHeight: 600 }) }
        priceRange { minVariantPrice { amount currencyCode } }
        options { name optionValues { name } }
        variants(first: 50) { nodes { id title availableForSale price { amount currencyCode } selectedOptions { name value } } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

/** Pure: one Storefront product → our product (variants kept in options). */
export const mapShopifyProduct = (n: StorefrontProduct, domain: string): ProductInput => {
  const variants = n.variants.nodes.map((v) => ({
    id: v.id,
    title: v.title === "Default Title" ? n.title : v.title,
    priceCents: toCentsLoose(v.price.amount),
    available: v.availableForSale,
    selectedOptions: Object.fromEntries(v.selectedOptions.map((o) => [o.name, o.value])),
  }));
  const options: ChatProductOptions = {
    variants,
    options: n.options.filter((o) => !(o.name === "Title" && o.optionValues.length === 1)).map((o) => ({ name: o.name, values: o.optionValues.map((v) => v.name) })),
  };
  return {
    externalId: n.id,
    name: sanitizeText(n.title, 120),
    priceCents: toCentsLoose(n.priceRange.minVariantPrice.amount),
    currency: n.priceRange.minVariantPrice.currencyCode,
    imageUrl: n.featuredImage?.url ?? null,
    url: n.onlineStoreUrl ?? `https://${normalizeShopDomain(domain)}/products/${n.handle}`,
    details: sanitizeText(n.description ?? n.productType ?? "", 160),
    attrs: {
      ...(n.productType ? { type: n.productType } : {}),
      ...(n.vendor ? { brand: n.vendor } : {}),
      ...(n.tags.length ? { tags: n.tags.slice(0, 10).join(", ") } : {}),
    },
    available: n.availableForSale,
    options,
  };
};

export async function fetchShopifyProducts(cfg: ShopifyStorefrontConfig): Promise<ProductInput[]> {
  const out: ProductInput[] = [];
  let after: string | null = null;
  do {
    const data: { products: { nodes: StorefrontProduct[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await storefrontGql(cfg, PRODUCTS, { first: 100, after });
    for (const n of data.products.nodes) out.push(mapShopifyProduct(n, cfg.domain));
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (after && out.length < MAX_PRODUCTS);
  return out;
}

/** The dialog's "Check": store name + primary host, proves the token works. */
export async function verifyShopify(cfg: ShopifyStorefrontConfig) {
  const data = await storefrontGql<{ shop: { name: string; primaryDomain: { host: string } }; products: { nodes: { id: string }[] } }>(
    cfg,
    `query { shop { name primaryDomain { host } } products(first: 1) { nodes { id } } }`
  );
  return { name: data.shop.name, host: data.shop.primaryDomain.host, hasProducts: data.products.nodes.length > 0 };
}

/** cartCreate with the chosen variants → Shopify's hosted checkout URL. */
export async function shopifyCheckout(cfg: ShopifyStorefrontConfig, lines: { merchandiseId: string; quantity: number }[]) {
  const data = await storefrontGql<{ cartCreate: { cart: { checkoutUrl: string; cost: { totalAmount: { amount: string; currencyCode: string } } } | null; userErrors: { message: string }[] } }>(
    cfg,
    `mutation Create($lines: [CartLineInput!]) { cartCreate(input: { lines: $lines }) { cart { checkoutUrl cost { totalAmount { amount currencyCode } } } userErrors { message } } }`,
    { lines }
  );
  const errors = data.cartCreate.userErrors.map((e) => e.message).join("; ");
  if (!data.cartCreate.cart) throw new Error(errors || "Shopify couldn't create the cart.");
  return { url: data.cartCreate.cart.checkoutUrl, totalCents: toCentsLoose(data.cartCreate.cart.cost.totalAmount.amount), currency: data.cartCreate.cart.cost.totalAmount.currencyCode, warning: errors || null };
}
