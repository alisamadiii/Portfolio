import { describe, expect, it } from "vitest";

import { FREE_LOYALTY_LIMITS } from "../loyalty/plans";
import { FEATURES, FREE_PLAN, FULL_ACCESS_PLAN, canUse, entitlementFor, fullAccessActive, type Feature } from "./plans";

describe("no admin bypass on plans (2026-12-13)", () => {
  // Admins see a project exactly as its owner does: the plan decides, for everyone.
  it("canUse takes no admin option: a free project unlocks no paid feature", () => {
    const free = entitlementFor("p1", null);
    expect(free.plan).toBe(FREE_PLAN);
    for (const feature of Object.keys(FEATURES) as Feature[]) {
      expect(canUse(free, feature)).toBe(free.features.includes(feature));
    }
    expect(canUse.length).toBe(2);
  });

  it("a project without a Loyalty plan gets the free Loyalty limits (no messages, 5 members)", () => {
    expect(FREE_LOYALTY_LIMITS).toMatchObject({ members: 5, messages: false, geo: false });
  });
});

describe("admin full-access grant", () => {
  const paid = { status: "active" as const, priceId: null, cancelAtPeriodEnd: false, metaPlan: "website:paid" };
  const inAnHour = new Date(Date.now() + 3_600_000);

  it("unlocks every website feature while it runs, keeping the real Stripe state", () => {
    const e = entitlementFor("p1", null, inAnHour);
    expect(e.plan).toBe(FULL_ACCESS_PLAN);
    expect(e.label).toBe("Full access");
    expect(e.status).toBeNull();
    expect(e.fullAccessUntil).toBe(inAnHour.toISOString());
    for (const feature of Object.keys(FEATURES) as Feature[]) expect(canUse(e, feature)).toBe(true);
  });

  it("ends on its own: an expired grant falls back to the real plan", () => {
    const e = entitlementFor("p1", paid, new Date(Date.now() - 1000));
    expect(e.plan).toBe("website:paid");
    expect(e.fullAccessUntil).toBeNull();
    expect(entitlementFor("p1", null, new Date(Date.now() - 1000)).plan).toBe(FREE_PLAN);
  });

  it("no grant = the real plan", () => {
    expect(entitlementFor("p1", paid, null).plan).toBe("website:paid");
    expect(fullAccessActive(null)).toBe(false);
  });
});
