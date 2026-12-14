import { describe, expect, it } from "vitest";

import {
  entitlementFor,
  hasUsageLimits,
  planForPrice,
  priceIdVariants,
  pricesFor,
  upgradeTarget,
  usageLevel,
  findTierItem,
  isSwitchable,
  planForLookupKey,
  planForStripePrice,
  planIncludesSource,
  planLabel,
  SWITCHABLE_PLANS,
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

  it("upgradeTarget(website:paid) is null while only one paid website tier is sold", () => {
    // Deliberately updated (2026-12-07): Pro and Business tiers now exist, so
    // Basic (website:paid) upgrades to Pro. Agency plans still have none.
    expect(upgradeTarget("website:paid")).toBe("website:pro");
    expect(upgradeTarget("agency:launch")).toBeNull();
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

describe("website tiers: Basic / Pro / Business / Managed (Ali, 2026-12-07)", () => {
  const live = (metaPlan: string) =>
    entitlementFor("p", { status: "active", priceId: null, cancelAtPeriodEnd: false, metaPlan });

  it("prices: Basic $25, Pro $59, Business $99, Managed $297, each with its own lookup key", () => {
    expect(TIER_PLANS.map((p) => tierMonthly(p)!.amount)).toEqual([2500, 5900, 9900, 29700]);
    const keys = TIER_PLANS.map((p) => tierMonthly(p)!.lookupKey);
    expect(new Set(keys).size).toBe(4);
    expect(tierMonthly("website:paid")!.lookupKey).toBe("website_basic_monthly");
    expect(tierMonthly("agency:custom")).toBeNull();
  });

  it("labels: website:paid keeps its key but reads Basic", () => {
    expect(TIER_PLANS.map(planLabel)).toEqual(["Basic", "Pro", "Business", "Managed"]);
  });

  it("caps per tier", () => {
    expect(live("website:pro").limits).toMatchObject({ chatConversationsPerDay: 300, websiteEditsPerDay: 30, websiteEditsPerMonth: 150 });
    expect(live("website:business").limits).toMatchObject({ chatConversationsPerDay: 1000, websiteEditsPerDay: 50, websiteEditsPerMonth: 300 });
    expect(live("website:managed").limits).toMatchObject({ chatConversationsPerDay: 1000, websiteEditsPerDay: 50, websiteEditsPerMonth: 300 });
  });

  it("every tier unlocks every app, Managed included", () => {
    for (const plan of TIER_PLANS) {
      expect(live(plan).features).toEqual(expect.arrayContaining(["ai-chat", "leads", "analytics", "ads", "emails", "speed"]));
    }
  });

  it("switching: Basic, Pro, Business switch; Managed and Custom never do", () => {
    expect(SWITCHABLE_PLANS).toEqual(["website:paid", "website:pro", "website:business"]);
    expect(isSwitchable("website:managed")).toBe(false);
    expect(isSwitchable("agency:custom")).toBe(false);
  });

  it("upgradeTarget walks Basic -> Pro -> Business -> none; Managed/Custom fall back to a request", () => {
    expect(upgradeTarget("website:pro")).toBe("website:business");
    expect(upgradeTarget("website:business")).toBeNull();
    expect(upgradeTarget("website:managed")).toBeNull();
    expect(upgradeTarget("agency:custom")).toBeNull();
    expect(upgradeTarget("website:free")).toBeNull();
  });

  it("Managed never includes the source code; every other plan does", () => {
    expect(planIncludesSource("website:managed")).toBe(false);
    for (const plan of ["website:paid", "website:pro", "website:business", "agency:custom", "website:free"] as const) {
      expect(planIncludesSource(plan)).toBe(true);
    }
  });

  it("planForLookupKey / planForStripePrice: lookup key first, legacy ids still match, unknown is null", () => {
    expect(planForLookupKey("website_pro_monthly")).toBe("website:pro");
    expect(planForLookupKey("nope")).toBeNull();
    expect(planForLookupKey(null)).toBeNull();
    expect(planForStripePrice({ id: "price_new", lookup_key: "website_business_monthly" })).toBe("website:business");
    expect(planForStripePrice({ id: pricesFor("website:paid")!.recurring, lookup_key: null })).toBe("website:paid");
    expect(planForStripePrice({ id: "price_unknown", lookup_key: null })).toBeNull();
  });

  it("findTierItem picks the tier out of a custom checkout's items (extras first)", () => {
    const items = [
      { id: "si_extra", price: { id: "price_hosting", lookup_key: null } },
      { id: "si_tier", price: { id: "price_x", lookup_key: "website_pro_monthly" } },
    ];
    expect(findTierItem(items)).toEqual({ item: items[1], plan: "website:pro" });
    expect(findTierItem([items[0]!])).toBeNull();
    // The old $25 Website Management price (no lookup key yet) counts as Basic.
    expect(findTierItem([{ price: { id: pricesFor("website:paid")!.recurring } }])?.plan).toBe("website:paid");
    // The agency Launch price is not a monthly website tier.
    expect(findTierItem([{ price: { id: pricesFor("agency:launch")!.recurring } }])).toBeNull();
  });
});

describe("Plan page tier cards (2026-12-13)", () => {
  it("lists Basic, Pro, Business, Managed in that order, each with a monthly price", async () => {
    const { PLANS, TIER_PLANS, tierMonthly } = await import("@workspace/trpc/lib/payment/plans");
    expect(TIER_PLANS.map((p) => PLANS.website.tiers[p.split(":")[1] as keyof typeof PLANS.website.tiers].label)).toEqual([
      "Basic",
      "Pro",
      "Business",
      "Managed",
    ]);
    for (const plan of TIER_PLANS) expect(tierMonthly(plan)?.amount, plan).toBeGreaterThan(0);
  });
  it("only Managed has no source code download", async () => {
    const { TIER_PLANS, planIncludesSource } = await import("@workspace/trpc/lib/payment/plans");
    expect(TIER_PLANS.filter((p) => !planIncludesSource(p))).toEqual(["website:managed"]);
  });
  it("has a shared 'every plan includes' list", async () => {
    const { WEBSITE_INCLUDED } = await import("@workspace/trpc/lib/payment/plans");
    expect(WEBSITE_INCLUDED.length).toBeGreaterThan(0);
  });
});

describe("local-seo feature (2026-12-13)", () => {
  // DELIBERATE CHANGE (2026-12-13, Ranking): Business includes local-seo too.
  it("only Business and Managed include Local Rank + Ranking", async () => {
    const { canUse, entitlementFor, TIER_PLANS } = await import("@workspace/trpc/lib/payment/plans");
    const { PLANS } = await import("@workspace/trpc/lib/payment/plans");
    for (const plan of TIER_PLANS) {
      const tier = PLANS.website.tiers[plan.split(":")[1] as keyof typeof PLANS.website.tiers];
      expect((tier.features as readonly string[]).includes("local-seo"), plan).toBe(plan === "website:managed" || plan === "website:business");
    }
    for (const tier of Object.values(PLANS.agency.tiers)) {
      expect((tier.features as readonly string[]).includes("local-seo"), tier.label).toBe(false);
    }
    expect(canUse(entitlementFor("p1", null), "local-seo")).toBe(false);
  });
});
