import { describe, expect, it } from "vitest";

import {
  applyStatusRules,
  haversineMiles,
  leadPatchSchema,
  looksLikePlaceId,
  patchAssignments,
  reviewLinkFor,
} from "./shared";

describe("applyStatusRules", () => {
  it("ticks design ready when the status moves there", () => {
    expect(applyStatusRules({ status: "design_ready" })).toEqual({
      status: "design_ready",
      designReady: true,
    });
  });

  it("moves to design ready when only the flag is ticked", () => {
    expect(applyStatusRules({ designReady: true })).toEqual({
      designReady: true,
      status: "design_ready",
    });
  });

  it("leaves other changes alone", () => {
    expect(applyStatusRules({ status: "won" })).toEqual({ status: "won" });
    expect(applyStatusRules({ designReady: false })).toEqual({
      designReady: false,
    });
    expect(
      applyStatusRules({ designReady: true, status: "contacted" })
    ).toEqual({
      designReady: true,
      status: "contacted",
    });
  });
});

describe("leadPatchSchema", () => {
  it("drops unknown columns", () => {
    const parsed = leadPatchSchema.parse({
      notes: "hi",
      lat: 1,
      place_id: "x",
    });
    expect(parsed).toEqual({ notes: "hi" });
  });

  it("turns empty text into null", () => {
    expect(leadPatchSchema.parse({ notes: "  ", phone: "" })).toEqual({
      notes: null,
      phone: null,
    });
  });

  it("refuses an unknown status, an empty name and a non-http review link", () => {
    expect(leadPatchSchema.safeParse({ status: "archived" }).success).toBe(
      false
    );
    expect(leadPatchSchema.safeParse({ name: " " }).success).toBe(false);
    expect(
      leadPatchSchema.safeParse({ reviewLink: "javascript:alert(1)" }).success
    ).toBe(false);
  });
});

describe("patchAssignments", () => {
  it("maps keys to columns with numbered params", () => {
    expect(
      patchAssignments({ status: "won", designReady: true, notes: null }, 2)
    ).toEqual({
      sets: ["status = $2", "design_ready = $3", "notes = $4"],
      params: ["won", true, null],
    });
  });

  it("is empty for an empty patch", () => {
    expect(patchAssignments({})).toEqual({ sets: [], params: [] });
  });
});

describe("helpers", () => {
  it("measures miles between two points", () => {
    // Jacksonville → Orlando, about 127 miles in a straight line.
    const miles = haversineMiles(30.3322, -81.6557, 28.5384, -81.3789);
    expect(miles).toBeGreaterThan(120);
    expect(miles).toBeLessThan(130);
    expect(haversineMiles(30, -81, 30, -81)).toBe(0);
  });

  it("builds the review link", () => {
    expect(reviewLinkFor("ChIJabc")).toBe(
      "https://search.google.com/local/writereview?placeid=ChIJabc"
    );
  });

  it("tells a place id from a name", () => {
    expect(looksLikePlaceId("ChIJN1t_tDeuEmsRUsoyG83frY4")).toBe(true);
    expect(looksLikePlaceId("Bunny's Donuts")).toBe(false);
    expect(looksLikePlaceId("donuts")).toBe(false);
  });
});
