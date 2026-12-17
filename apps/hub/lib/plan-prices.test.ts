import { describe, expect, it } from "vitest";

import {
  entitlementFor,
  hasUsageLimits,
  planForPrice,
  priceIdVariants,
  pricesFor,
  usageLevel,
  findTierItem,
  asPlanKey,
  planForLookupKey,
  planForStripePrice,
  planIncludesSource,
  planLabel,
  RETIRED_TIERS,
  TIER_PLANS,
  tierMonthly,
} from "@workspace/trpc/lib/payment/plans";

// The Billing plan card finds its Stripe product by the plan's price id. The
// DB mirror can hold the other Stripe mode's ids (live rows in the testing
// DB), so the lookup matches both twins.

describe("priceIdVariants", () => {
  it("returns the live and sandbox ids of the website plan", () => {
    const id = pricesFor("website:paid")!.recurring;
    // Deliberately updated (2026-10-30): the $100/mo ids were replaced by the
    // $25/mo price (live, sandbox). Updated again 2026-10-30 when the
    // sync script was removed and the ids were hardcoded.
    expect(priceIdVariants(id)).toEqual([
      "price_1UWD3rEhKQbL1BLmxW6K00PL",
      "price_1UWCvOEhKQbL1BLmIFadya35",
    ]);
  });

  it("never resolves the website plan to the agency product's price", () => {
    const website = priceIdVariants(pricesFor("website:paid")!.recurring);
    const agency = priceIdVariants(pricesFor("agency:launch")!.recurring);
    expect(website.some((id) => agency.includes(id))).toBe(false);
  });

  it("passes an unknown id through", () => {
    expect(priceIdVariants("price_unknown")).toEqual(["price_unknown"]);
  });
});

describe("planForPrice", () => {
  it("maps the $25/mo sandbox price to the website plan", () => {
    expect(planForPrice("price_1UWCvOEhKQbL1BLmIFadya35")).toBe(
      "website:paid"
    );
  });

  it("keeps the retired $100/mo prices on the website plan for old subscribers", () => {
    expect(planForPrice("price_1UMr7QEhKQbL1BLm2o3DHJ1P")).toBe("website:paid");
    expect(planForPrice("price_1UMoKjEhKQbL1BLm0xZuUQiw")).toBe("website:paid");
  });

  it("does not map an empty or unknown id", () => {
    expect(planForPrice("")).toBeNull();
    expect(planForPrice("price_unknown")).toBeNull();
  });
});

describe("usage limits in the registry", () => {
  const live = { status: "active" as const, priceId: pricesFor("website:paid")!.recurring, cancelAtPeriodEnd: false };

  it("website:paid carries chat/edit caps; free and agency tiers resolve them to null", () => {
    const paid = entitlementFor("p", live).limits;
    expect(paid.chatConversationsPerDay).toBe(100);
    expect(paid.websiteEditsPerDay).toBe(15);
    expect(paid.websiteEditsPerMonth).toBe(60);
    const free = entitlementFor("p", null).limits;
    expect([free.chatConversationsPerDay, free.websiteEditsPerDay, free.websiteEditsPerMonth]).toEqual([null, null, null]);
    const launch = entitlementFor("p", { ...live, priceId: pricesFor("agency:launch")!.recurring }).limits;
    expect(launch.chatConversationsPerDay).toBeNull();
    expect(launch.adCampaigns).toBe(1);
  });

  it("hasUsageLimits is false without caps and true when any cap is set", () => {
    expect(hasUsageLimits(entitlementFor("p", null).limits)).toBe(false);
    expect(hasUsageLimits(entitlementFor("p", live).limits)).toBe(true);
    expect(hasUsageLimits({ ...entitlementFor("p", null).limits, websiteEditsPerMonth: 10 })).toBe(true);
  });

  it("usageLevel: ok below 80%, warn from 80%, full at the cap, ok for unlimited/unknown", () => {
    expect(usageLevel(0, 100)).toBe("ok");
    expect(usageLevel(79, 100)).toBe("ok");
    expect(usageLevel(80, 100)).toBe("warn");
    expect(usageLevel(100, 100)).toBe("full");
    expect(usageLevel(150, 100)).toBe("full");
    expect(usageLevel(500, null)).toBe("ok");
    expect(usageLevel(null, 100)).toBe("ok");
  });
});

describe("usage limits on admin-built Custom plans", () => {
  it("agency:custom carries the same chat/edit caps as the $25 Website plan (Ali, 2026-12-07)", () => {
    const custom = entitlementFor("p", { status: "active", priceId: null, cancelAtPeriodEnd: false, metaPlan: "agency:custom" });
    expect(custom.plan).toBe("agency:custom");
    expect(custom.limits.chatConversationsPerDay).toBe(100);
    expect(custom.limits.websiteEditsPerDay).toBe(15);
    expect(custom.limits.websiteEditsPerMonth).toBe(60);
    expect(hasUsageLimits(custom.limits)).toBe(true);
  });
});

// DELIBERATE CHANGE (2026-12-17): Pro and Business were retired, there is no
// public tier list and no self-serve Upgrade / Downgrade. The 2026-12-07 and
// 2026-12-13 tier, switching, Plan-page and local-seo assertions were removed
// with them; what replaces them is below.
describe("website tiers after 2026-12-17: Basic + Managed only, admin-built plans", () => {
  const live = (metaPlan: string) =>
    entitlementFor("p", { status: "active", priceId: null, cancelAtPeriodEnd: false, metaPlan });

  it("TIER_PLANS is Basic $25 and Managed $297, each with its own lookup key", () => {
    expect(TIER_PLANS).toEqual(["website:paid", "website:managed"]);
    expect(TIER_PLANS.map((p) => tierMonthly(p)!.amount)).toEqual([2500, 29700]);
    expect(TIER_PLANS.map(planLabel)).toEqual(["Basic", "Managed"]);
    expect(tierMonthly("website:paid")!.lookupKey).toBe("website_basic_monthly");
    expect(tierMonthly("website:managed")!.lookupKey).toBe("website_managed_monthly");
    expect(tierMonthly("agency:custom")).toBeNull();
  });

  it("Managed caps stay 1,000 chats a day, 50 edits a day, 300 a month", () => {
    expect(live("website:managed").limits).toMatchObject({ chatConversationsPerDay: 1000, websiteEditsPerDay: 50, websiteEditsPerMonth: 300 });
  });

  it("every tier unlocks every app", () => {
    for (const plan of TIER_PLANS) {
      expect(live(plan).features).toEqual(expect.arrayContaining(["ai-chat", "leads", "analytics", "ads", "emails", "speed"]));
    }
  });

  it("Pro and Business are not in the catalog anymore", async () => {
    const { PLAN_KEYS } = await import("@workspace/trpc/lib/payment/plans");
    expect(PLAN_KEYS).not.toContain("website:pro");
    expect(PLAN_KEYS).not.toContain("website:business");
    expect(RETIRED_TIERS).toEqual({ "website:pro": "website_pro_monthly", "website:business": "website_business_monthly" });
  });

  it("a subscription still saying website:pro / website:business counts as a custom plan, never free", () => {
    expect(asPlanKey("website:pro")).toBe("agency:custom");
    expect(asPlanKey("website:business")).toBe("agency:custom");
    expect(live("website:pro").plan).toBe("agency:custom");
    expect(live("website:business").plan).toBe("agency:custom");
  });

  it("retired lookup keys no longer map to a tier", () => {
    expect(planForLookupKey("website_pro_monthly")).toBeNull();
    expect(planForLookupKey("website_business_monthly")).toBeNull();
    expect(findTierItem([{ price: { id: "price_x", lookup_key: "website_pro_monthly" } }])).toBeNull();
  });

  it("no switching helpers and no 'every plan includes' list are exported", async () => {
    const mod = (await import("@workspace/trpc/lib/payment/plans")) as Record<string, unknown>;
    for (const name of ["upgradeTarget", "isSwitchable", "SWITCHABLE_PLANS", "WEBSITE_INCLUDED"]) {
      expect(mod[name], name).toBeUndefined();
    }
  });

  it("Managed never includes the source code; every other plan does", () => {
    expect(planIncludesSource("website:managed")).toBe(false);
    for (const plan of ["website:paid", "agency:custom", "website:free"] as const) {
      expect(planIncludesSource(plan)).toBe(true);
    }
  });

  it("planForLookupKey / planForStripePrice: lookup key first, legacy ids still match, unknown is null", () => {
    expect(planForLookupKey("website_managed_monthly")).toBe("website:managed");
    expect(planForLookupKey("nope")).toBeNull();
    expect(planForLookupKey(null)).toBeNull();
    expect(planForStripePrice({ id: "price_new", lookup_key: "website_basic_monthly" })).toBe("website:paid");
    expect(planForStripePrice({ id: pricesFor("website:paid")!.recurring, lookup_key: null })).toBe("website:paid");
    expect(planForStripePrice({ id: "price_unknown", lookup_key: null })).toBeNull();
  });

  it("findTierItem picks the tier out of a custom checkout's items (extras first)", () => {
    const items = [
      { id: "si_extra", price: { id: "price_hosting", lookup_key: null } },
      { id: "si_tier", price: { id: "price_x", lookup_key: "website_managed_monthly" } },
    ];
    expect(findTierItem(items)).toEqual({ item: items[1], plan: "website:managed" });
    expect(findTierItem([items[0]!])).toBeNull();
    // The old $25 Website Management price (no lookup key yet) counts as Basic.
    expect(findTierItem([{ price: { id: pricesFor("website:paid")!.recurring } }])?.plan).toBe("website:paid");
    // The agency Launch price is not a monthly website tier.
    expect(findTierItem([{ price: { id: pricesFor("agency:launch")!.recurring } }])).toBeNull();
  });

  it("the local-seo feature is gone from every plan (Local Rank + Ranking removed)", async () => {
    const { FEATURES, PLANS } = await import("@workspace/trpc/lib/payment/plans");
    expect(Object.keys(FEATURES)).not.toContain("local-seo");
    for (const product of Object.values(PLANS)) {
      for (const tier of Object.values(product.tiers)) {
        expect((tier.features as readonly string[]).includes("local-seo"), tier.label).toBe(false);
      }
    }
  });
});
