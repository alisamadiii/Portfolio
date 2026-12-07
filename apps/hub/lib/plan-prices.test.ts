import { describe, expect, it } from "vitest";

import {
  entitlementFor,
  hasUsageLimits,
  planForPrice,
  priceIdVariants,
  pricesFor,
  upgradeTarget,
  usageLevel,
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
    expect(upgradeTarget("website:paid")).toBeNull();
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
