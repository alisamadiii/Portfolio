import { describe, expect, it } from "vitest";

import { STAMP_COOLDOWN_MS, UNDO_UI_MS, UNDO_WINDOW_MS, addStamp, canUndo, capStamps, isCloseToReward, redeem, undo } from "./stamps";
import { signLoyaltyToken, verifyLoyaltyToken } from "./token-shared";

const empty = { stamps: 0, rewardsEarned: 0, rewardsRedeemed: 0 };
const now = new Date("2026-12-08T12:00:00Z");

describe("addStamp", () => {
  it("adds one stamp to an empty card", () => {
    const r = addStamp(empty, 10, null, now);
    expect(r).toEqual({ ok: true, next: { stamps: 1, rewardsEarned: 0, rewardsRedeemed: 0 }, rewardReady: false });
  });

  it("the stamp that fills the card earns the reward", () => {
    const r = addStamp({ ...empty, stamps: 9 }, 10, null, now);
    expect(r.ok && r.rewardReady).toBe(true);
    expect(r.ok && r.next).toEqual({ stamps: 10, rewardsEarned: 1, rewardsRedeemed: 0 });
  });

  it("refuses a stamp on a full card", () => {
    expect(addStamp({ ...empty, stamps: 10 }, 10, null, now)).toEqual({ ok: false, reason: "full" });
  });

  it("refuses a second stamp inside the cooldown", () => {
    const last = new Date(now.getTime() - STAMP_COOLDOWN_MS + 1000);
    expect(addStamp(empty, 10, last, now)).toEqual({ ok: false, reason: "cooldown" });
  });

  it("allows a stamp right after the cooldown", () => {
    const last = new Date(now.getTime() - STAMP_COOLDOWN_MS);
    expect(addStamp(empty, 10, last, now).ok).toBe(true);
  });
});

describe("redeem", () => {
  it("empties a full card and counts the redemption", () => {
    expect(redeem({ stamps: 10, rewardsEarned: 1, rewardsRedeemed: 0 }, 10)).toEqual({
      ok: true,
      next: { stamps: 0, rewardsEarned: 1, rewardsRedeemed: 1 },
    });
  });

  it("refuses a card that isn't full", () => {
    expect(redeem({ ...empty, stamps: 9 }, 10)).toEqual({ ok: false });
  });

  it("keeps stamps above the requirement when stamps were lowered later", () => {
    expect(redeem({ stamps: 12, rewardsEarned: 1, rewardsRedeemed: 0 }, 10)).toEqual({
      ok: true,
      next: { stamps: 2, rewardsEarned: 1, rewardsRedeemed: 1 },
    });
  });
});

describe("undo", () => {
  it("takes back a stamp", () => {
    expect(undo({ ...empty, stamps: 3 }, "stamp", 10)).toEqual({ ...empty, stamps: 2 });
  });

  it("undoing the stamp that filled the card takes back the reward", () => {
    expect(undo({ stamps: 10, rewardsEarned: 1, rewardsRedeemed: 0 }, "stamp", 10)).toEqual({ ...empty, stamps: 9 });
  });

  it("undoing a redemption refills the card", () => {
    expect(undo({ stamps: 0, rewardsEarned: 1, rewardsRedeemed: 1 }, "redeem", 10)).toEqual({ stamps: 10, rewardsEarned: 1, rewardsRedeemed: 0 });
  });

  it("never goes below zero", () => {
    expect(undo(empty, "stamp", 10)).toEqual(empty);
  });

  it("only inside the undo window", () => {
    expect(canUndo(new Date(now.getTime() - 10_000), now)).toBe(true);
    expect(canUndo(new Date(now.getTime() - 60_000), now)).toBe(false);
  });
});

describe("loyalty tokens", () => {
  const secret = "test-secret";

  it("round-trips a staff token", () => {
    const t = signLoyaltyToken("staff", { projectId: "p1", v: 2 }, secret);
    expect(verifyLoyaltyToken("staff", t, secret)).toEqual({ projectId: "p1", v: 2 });
  });

  it("a member token never verifies as a staff token", () => {
    const t = signLoyaltyToken("member", { memberId: "m1" }, secret);
    expect(verifyLoyaltyToken("staff", t, secret)).toBeNull();
    expect(verifyLoyaltyToken("member", t, secret)).toEqual({ memberId: "m1" });
  });

  it("rejects a tampered payload", () => {
    const t = signLoyaltyToken("member", { memberId: "m1" }, secret);
    const [, sig] = t.split(".");
    const forged = `${Buffer.from(JSON.stringify({ memberId: "m2" })).toString("base64url")}.${sig}`;
    expect(verifyLoyaltyToken("member", forged, secret)).toBeNull();
  });

  it("rejects a token signed with another secret", () => {
    const t = signLoyaltyToken("member", { memberId: "m1" }, "other");
    expect(verifyLoyaltyToken("member", t, secret)).toBeNull();
  });

  it("rejects garbage", () => {
    expect(verifyLoyaltyToken("member", "nope", secret)).toBeNull();
    expect(verifyLoyaltyToken("member", "", secret)).toBeNull();
  });
});

describe("loyalty v2 rules", () => {
  const empty = { stamps: 0, rewardsEarned: 0, rewardsRedeemed: 0 };
  const now = new Date("2026-12-08T12:00:00Z");

  it("the cooldown is 60 seconds (spec)", () => {
    expect(STAMP_COOLDOWN_MS).toBe(60_000);
  });

  it("refuses a stamp 59 seconds after the last one", () => {
    expect(addStamp(empty, 8, new Date(now.getTime() - 59_000), now)).toEqual({ ok: false, reason: "cooldown" });
  });

  it("allows a stamp 61 seconds after the last one", () => {
    expect(addStamp(empty, 8, new Date(now.getTime() - 61_000), now).ok).toBe(true);
  });

  it("the server undo window outlasts the 5 second Undo in the UI", () => {
    expect(UNDO_UI_MS).toBe(5_000);
    expect(UNDO_WINDOW_MS).toBeGreaterThan(UNDO_UI_MS);
    expect(canUndo(new Date(now.getTime() - 6_000), now)).toBe(true);
  });

  it("a smaller card caps the stamps to the new size", () => {
    expect(capStamps(9, 8)).toBe(8);
    expect(capStamps(3, 8)).toBe(3);
  });

  it("close to reward = one or two stamps away, never a full card", () => {
    expect(isCloseToReward(6, 8)).toBe(true);
    expect(isCloseToReward(7, 8)).toBe(true);
    expect(isCloseToReward(8, 8)).toBe(false);
    expect(isCloseToReward(5, 8)).toBe(false);
  });
});
