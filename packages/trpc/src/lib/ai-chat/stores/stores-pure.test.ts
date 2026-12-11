import { describe, expect, it } from "vitest";

import { toolNote } from "../engine";
import { buildSystemBlocks, rulesBlock } from "../prompt";
import { describeOptions, resolveLine, toCentsLoose } from "./lines";
import { mapShopifyProduct, normalizeShopDomain, type StorefrontProduct } from "./shopify-storefront";
import { storeSkillTemplate } from "./templates";
import { mapWixRestaurants, mapWixStoresProduct, pickupCodeFor, wixApiUrl, wixCatalogLine, wixImage, type RestaurantsData } from "./wix";

// Stores reached with a public value (Storefront token / Wix client id), 2026-12-06.

const shopifyNode: StorefrontProduct = {
  id: "gid://shopify/Product/1",
  handle: "brake-pads",
  title: "Brake Pads",
  description: "Ceramic pads for most sedans.",
  productType: "Brakes",
  vendor: "Akebono",
  tags: ["brakes", "ceramic"],
  onlineStoreUrl: null,
  availableForSale: true,
  featuredImage: { url: "https://cdn.shopify.com/x.jpg" },
  priceRange: { minVariantPrice: { amount: "49.99", currencyCode: "USD" } },
  options: [{ name: "Position", optionValues: [{ name: "Front" }, { name: "Rear" }] }],
  variants: {
    nodes: [
      { id: "gid://shopify/ProductVariant/11", title: "Front", availableForSale: true, price: { amount: "49.99", currencyCode: "USD" }, selectedOptions: [{ name: "Position", value: "Front" }] },
      { id: "gid://shopify/ProductVariant/12", title: "Rear", availableForSale: false, price: { amount: "44.99", currencyCode: "USD" }, selectedOptions: [{ name: "Position", value: "Rear" }] },
    ],
  },
};

describe("Shopify Storefront mapping", () => {
  it("keeps variants with ids and prices, builds the product URL from the handle", () => {
    const p = mapShopifyProduct(shopifyNode, "https://Da1j.myshopify.com/");
    expect(p.url).toBe("https://da1j.myshopify.com/products/brake-pads");
    expect(p.priceCents).toBe(4999);
    expect(p.options?.variants?.map((v) => [v.id, v.title, v.priceCents, v.available])).toEqual([
      ["gid://shopify/ProductVariant/11", "Front", 4999, true],
      ["gid://shopify/ProductVariant/12", "Rear", 4499, false],
    ]);
    expect(p.options?.options).toEqual([{ name: "Position", values: ["Front", "Rear"] }]);
    expect(p.attrs).toEqual({ type: "Brakes", brand: "Akebono", tags: "brakes, ceramic" });
  });
  it("a single 'Default Title' variant takes the product name and the Title option is dropped", () => {
    const one = { ...shopifyNode, options: [{ name: "Title", optionValues: [{ name: "Default Title" }] }], variants: { nodes: [{ ...shopifyNode.variants.nodes[0]!, title: "Default Title" }] } };
    const p = mapShopifyProduct(one, "da1j.myshopify.com");
    expect(p.options?.variants?.[0]?.title).toBe("Brake Pads");
    expect(p.options?.options).toEqual([]);
  });
  it("normalizeShopDomain strips scheme and path", () => {
    expect(normalizeShopDomain("https://My-Shop.myshopify.com/admin")).toBe("my-shop.myshopify.com");
  });
});

describe("resolveLine (what the visitor still has to choose)", () => {
  const product = { id: "p1", name: "Brake Pads", priceCents: 4999, options: mapShopifyProduct(shopifyNode, "x.myshopify.com").options! };
  it("needs a variant when more than one is available, accepts the id or the title", () => {
    const both = { ...product, options: { ...product.options, variants: product.options.variants!.map((v) => ({ ...v, available: true })) } };
    const miss = resolveLine(both, { quantity: 1 });
    expect(miss.ok).toBe(false);
    if (!miss.ok) expect(miss.error).toMatch(/needs a variant.*Front.*variantId gid/);
    const byTitle = resolveLine(product, { quantity: 2, variantId: "front" });
    expect(byTitle.ok && byTitle.line.variantId).toBe("gid://shopify/ProductVariant/11");
    expect(byTitle.ok && byTitle.line.unitCents).toBe(4999);
  });
  it("picks the only available variant on its own (sold-out ones don't count)", () => {
    const r = resolveLine(product, { quantity: 1 });
    expect(r.ok && r.line.variantId).toBe("gid://shopify/ProductVariant/11");
  });
  const dozen = {
    id: "d1",
    name: "Dozen Donuts",
    priceCents: 1499,
    options: { operationId: "op", menuId: "m", sectionId: "s", modifierGroups: [{ id: "g1", name: "Flavors", min: 12, max: 12, modifiers: [{ id: "f-glazed", name: "Glazed", surchargeCents: 0 }, { id: "f-maple", name: "Maple", surchargeCents: 50 }] }] },
  };
  it("a dozen needs exactly 12 picks and says how many are there so far", () => {
    const ten = resolveLine(dozen, { quantity: 1, modifiers: [{ groupId: "g1", modifierIds: [...Array(6).fill("f-glazed"), ...Array(4).fill("Maple")] }] });
    expect(ten.ok).toBe(false);
    if (!ten.ok) expect(ten.error).toMatch(/pick exactly 12 for Flavors\. So far 10: 6 Glazed, 4 Maple/);
    const twelve = resolveLine(dozen, { quantity: 1, modifiers: [{ groupId: "Flavors", modifierIds: [...Array(6).fill("f-glazed"), ...Array(6).fill("f-maple")] }] });
    expect(twelve.ok).toBe(true);
    if (twelve.ok) {
      expect(twelve.line.modifierGroups?.[0]?.modifiers).toHaveLength(12);
      expect(twelve.line.unitCents).toBe(1499 + 6 * 50);
    }
  });
  it("rejects an unknown flavor by name", () => {
    const r = resolveLine(dozen, { quantity: 1, modifiers: [{ groupId: "g1", modifierIds: [...Array(11).fill("f-glazed"), "Pistachio"] }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/"Pistachio" isn't an option/);
  });
  it("sizes (price variants) must be chosen when there are several", () => {
    const sized = { id: "c1", name: "Cold Brew", priceCents: 425, options: { priceVariants: [{ id: "v16", name: "16 oz", priceCents: 425 }, { id: "v24", name: "24 oz", priceCents: 525 }] } };
    const miss = resolveLine(sized, { quantity: 1 });
    expect(!miss.ok && miss.error).toMatch(/comes in sizes.*24 oz \$5\.25/);
    const ok = resolveLine(sized, { quantity: 1, priceVariantId: "24 oz" });
    expect(ok.ok && ok.line.priceVariantId).toBe("v24");
  });
  it("describeOptions is one compact line with ids the model can pass back", () => {
    const text = describeOptions(dozen.options);
    expect(text).toContain("Flavors (pick exactly 12, groupId g1)");
    expect(text).toContain("Maple +$0.50 [f-maple]");
    expect(describeOptions(product.options)).toMatch(/variants: Front \$49\.99 \[variantId gid/);
    expect(describeOptions({})).toBe("");
  });
  it("toCentsLoose reads strings and numbers", () => {
    expect(toCentsLoose("14.99")).toBe(1499);
    expect(toCentsLoose(3)).toBe(300);
    expect(toCentsLoose("")).toBeNull();
  });
});

describe("Wix mapping and cart lines", () => {
  it("Wix Stores product → variants + product page URL", () => {
    const p = mapWixStoresProduct(
      { id: "w1", name: "Tee", slug: "tee", currency: "USD", actualPriceRange: { minValue: { amount: "20" } }, inventory: { availabilityStatus: "IN_STOCK" }, options: [{ name: "Size", choicesSettings: { choices: [{ name: "S" }, { name: "M" }] } }], variantsInfo: { variants: [{ id: "v-s", choices: [{ optionChoiceNames: { optionName: "Size", choiceName: "S" } }], price: { actualPrice: { amount: "20" } }, inventoryStatus: { inStock: true } }] } },
      "https://www.example.com/"
    );
    expect(p.url).toBe("https://www.example.com/product-page/tee");
    expect(p.options?.variants).toEqual([{ id: "v-s", title: "S", priceCents: 2000, available: true, selectedOptions: { Size: "S" } }]);
  });
  const data: RestaurantsData = {
    menus: [{ id: "m1", name: "Main Menu", sectionIds: ["s1"] }],
    sections: [{ id: "s1", name: "Donuts", itemIds: ["i1", "i2"] }],
    items: [
      { id: "i1", name: "Dozen", priceInfo: { price: "14.99" }, modifierGroups: [{ id: "g1" }] },
      { id: "i2", name: "Cold Brew", priceVariants: { variants: [{ variantId: "v16", priceInfo: { price: "4.25" } }] } },
    ],
    variants: [{ id: "v16", name: "16 oz" }],
    operations: [{ id: "op1", name: "Regular", default: true, onlineOrderingStatus: "ENABLED", scheduling: { type: "ASAP" } }],
    modifierGroups: [{ id: "g1", name: "Flavors", rule: { minSelections: 12, maxSelections: 12 }, modifiers: [{ id: "f1" }, { id: "f2", additionalCharge: "0.5" }] }],
    modifiers: [{ id: "f1", name: "Glazed" }, { id: "f2", name: "Maple" }, { id: "f3", name: "Gone", inStock: false }],
  };
  it("Wix Restaurants menu → items with operation/menu/section ids and modifier groups", () => {
    const [dozen, brew] = mapWixRestaurants(data, "https://bunnys.com/menu");
    expect(dozen?.options).toMatchObject({ operationId: "op1", menuId: "m1", sectionId: "s1" });
    expect(dozen?.options?.modifierGroups?.[0]).toEqual({ id: "g1", name: "Flavors", min: 12, max: 12, modifiers: [{ id: "f1", name: "Glazed", surchargeCents: 0 }, { id: "f2", name: "Maple", surchargeCents: 50 }] });
    expect(dozen?.priceCents).toBe(1499);
    expect(dozen?.url).toBe("https://bunnys.com/menu");
    expect(brew?.options?.priceVariants).toEqual([{ id: "v16", name: "16 oz", priceCents: 425 }]);
    expect(brew?.priceCents).toBe(425);
  });
  it("cart lines match what Wix's own widgets send", () => {
    expect(wixCatalogLine("stores", { catalogItemId: "w1", quantity: 2, variantId: "v-s" })).toEqual({ quantity: 2, catalogReference: { appId: "215238eb-22a5-4c36-9e7b-e7c08025e04e", catalogItemId: "w1", options: { variantId: "v-s" } } });
    expect(wixCatalogLine("restaurants", { catalogItemId: "i1", quantity: 1, operationId: "op1", menuId: "m1", sectionId: "s1", modifierGroups: [{ id: "g1", modifiers: [{ id: "f1" }] }] })).toEqual({
      quantity: 1,
      catalogReference: { appId: "9a5d83fd-8570-482e-81ab-cfa88942ee60", catalogItemId: "i1", options: { operationId: "op1", menuId: "m1", menuSectionId: "s1", sectionId: "s1", modifierGroups: [{ id: "g1", modifiers: [{ id: "f1" }] }] } },
    });
  });
  it("store_api for Wix only reaches wixapis.com paths", () => {
    expect(wixApiUrl("/ecom/v1/carts/current")).toBe("https://www.wixapis.com/ecom/v1/carts/current");
    expect(wixApiUrl("ecom/v1/carts")).toBeNull();
    expect(wixApiUrl("//evil.com/x")).toBeNull();
    expect(wixApiUrl("/a/../b")).toBeNull();
  });
});

describe("history and prompt around the store", () => {
  it("product tool notes keep ids, prices and choices; other tools stay short", () => {
    const note = toolNote("search_products", { matches: 1, products: [{ id: "p1", name: "Dozen", price: "$14.99", choices: "Flavors (pick exactly 12, groupId g1): Glazed [f1]" }] });
    expect(note).toContain("Dozen (id p1, $14.99; Flavors (pick exactly 12, groupId g1): Glazed [f1])");
    expect(toolNote("create_checkout", { checkoutUrl: "https://x", totalCents: 1499, items: [{ name: "Dozen", quantity: 1 }] })).toBe("[used create_checkout → checkout link sent for 1× Dozen, total $14.99]");
    expect(toolNote("show_links", { shown: "x".repeat(500) }).length).toBeLessThan(340);
  });
  const base = { businessName: "B", assistantName: "B", tone: "friendly" as const, languages: "auto" as const, instructions: "", knowledge: "", playbooks: "", hasCatalog: true, bookingUrl: null, websiteHost: "b.com", now: "now" };
  it("the store skill is its own cached block and the rules point at it only when a store exists", () => {
    const withStore = buildSystemBlocks({ ...base, store: { platform: "Wix Restaurants", host: "bunnys.com", instructions: "# Dozen\nAsk flavors." } });
    const block = withStore.find((b) => b.text.startsWith("<store_skill>"));
    expect(block?.cache).toBe(true);
    expect(block?.text).toContain("Store: Wix Restaurants, checkout links open on bunnys.com.");
    expect(block?.text).toContain("Ask flavors.");
    expect(rulesBlock({ ...base, store: { platform: "Shopify", host: null, instructions: "" } })).toContain("follow <store_skill>");
    expect(rulesBlock({ ...base, store: null })).not.toContain("store_skill");
    expect(buildSystemBlocks({ ...base, store: null }).some((b) => b.text.includes("<store_skill>"))).toBe(false);
  });
  it("templates exist for the three store kinds and mention create_checkout", () => {
    for (const k of ["shopify_storefront", "wix_stores", "wix_restaurants"] as const) expect(storeSkillTemplate(k)).toContain("create_checkout");
    expect(storeSkillTemplate("wix_restaurants")).toMatch(/exactly that many picks/);
  });
});

describe("wixImage", () => {
  it("turns a raw wixstatic media URL into a 600px fill and leaves other URLs alone", () => {
    expect(wixImage("https://static.wixstatic.com/media/abc~mv2.jpg")).toBe("https://static.wixstatic.com/media/abc~mv2.jpg/v1/fill/w_600,h_600,al_c,q_85/abc~mv2.jpg");
    expect(wixImage("https://cdn.shopify.com/x.jpg")).toBe("https://cdn.shopify.com/x.jpg");
    expect(wixImage(null)).toBeNull();
  });
});

describe("wix restaurants pickup slot", () => {
  it("ASAP while the shop is open", () => {
    expect(pickupCodeFor([{ fulfilmentType: "PICKUP", timeSlotStatus: "AVAILABLE", timeSlot: { startTime: "2026-12-11T10:00:00Z", endTime: "2026-12-11T10:10:00Z", orderSchedulingType: "ASAP" } }])).toBe("PICKUP|ASAP");
  });
  it("the next opening as a start|end slot when closed (Wix refuses PICKUP|ASAP then)", () => {
    const slots = [
      { fulfilmentType: "DELIVERY", timeSlotStatus: "AVAILABLE", timeSlot: { startTime: "2026-12-11T10:00:00Z", endTime: "2026-12-11T10:00:00Z", orderSchedulingType: "PREORDER" } },
      { fulfilmentType: "PICKUP", timeSlotStatus: "AVAILABLE", timeSlot: { startTime: "2026-12-11T10:00:00Z", endTime: "2026-12-11T10:00:00Z", orderSchedulingType: "PREORDER" } },
    ];
    expect(pickupCodeFor(slots)).toBe(`PICKUP|${Date.parse("2026-12-11T10:00:00Z")}|${Date.parse("2026-12-11T10:00:00Z")}`);
  });
  it("null when pickup is not offered or the slot is unavailable or malformed", () => {
    expect(pickupCodeFor([])).toBeNull();
    expect(pickupCodeFor([{ fulfilmentType: "DELIVERY", timeSlot: { orderSchedulingType: "ASAP" } }])).toBeNull();
    expect(pickupCodeFor([{ fulfilmentType: "PICKUP", timeSlotStatus: "UNAVAILABLE", timeSlot: { orderSchedulingType: "ASAP" } }])).toBeNull();
    expect(pickupCodeFor([{ fulfilmentType: "PICKUP", timeSlot: { startTime: "nope", orderSchedulingType: "PREORDER" } }])).toBeNull();
  });
});

describe("store skill: checkout button", () => {
  it("tells the assistant the button is re-tappable and how pickup time is chosen", () => {
    for (const k of ["shopify_storefront", "wix_stores", "wix_restaurants"] as const) expect(storeSkillTemplate(k)).toContain("The Checkout button keeps working");
    expect(storeSkillTemplate("wix_restaurants")).toContain("next pickup slot");
  });
});
