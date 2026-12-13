import { describe, expect, it } from "vitest";

import { FREE_LOYALTY_LIMITS } from "../loyalty/plans";
import { FEATURES, FREE_PLAN, canUse, entitlementFor, type Feature } from "./plans";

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
