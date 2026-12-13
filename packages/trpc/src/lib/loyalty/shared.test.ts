import { describe, expect, it } from "vitest";

import { DEFAULT_LOYALTY_DESIGN, LOYALTY_DESIGN_KEYS, PHOTO_PASS_COLOR, boldTint, passColors, stampsLeftText } from "./shared";

describe("passColors", () => {
  it("clean and bold use the card color with ink or white text", () => {
    expect(passColors({ cardStyle: "clean", cardColor: "#FFFFFF" })).toEqual({ bg: "#FFFFFF", fg: "#221F1C" });
    expect(passColors({ cardStyle: "bold", cardColor: "#1F4D3A" })).toEqual({ bg: "#1F4D3A", fg: "#FFFFFF" });
  });

  it("photo and poster are always dark with white text, whatever the card color", () => {
    expect(passColors({ cardStyle: "photo", cardColor: "#FFFFFF" })).toEqual({ bg: PHOTO_PASS_COLOR, fg: "#FFFFFF" });
    expect(passColors({ cardStyle: "poster", cardColor: "#FFFFFF" })).toEqual({ bg: PHOTO_PASS_COLOR, fg: "#FFFFFF" });
  });
});

describe("boldTint", () => {
  it("mixes the color 25% toward white", () => {
    expect(boldTint("#000000")).toBe("#404040");
    expect(boldTint("#FFFFFF")).toBe("#FFFFFF");
    expect(boldTint("#1F4D3A")).toBe("#577A6B");
  });

  it("reads a 3-digit hex", () => {
    expect(boldTint("#000")).toBe("#404040");
  });
});

describe("stampsLeftText", () => {
  it("says how many are left, with the reward mid-sentence", () => {
    expect(stampsLeftText(5, 8, "A free oil change")).toBe("3 more for a free oil change");
    expect(stampsLeftText(7, 8, "A free oil change")).toBe("1 more for a free oil change");
  });

  it("a full card says the reward is ready", () => {
    expect(stampsLeftText(8, 8, "A free coffee")).toBe("Reward ready: a free coffee");
    expect(stampsLeftText(9, 8, "A free coffee")).toBe("Reward ready: a free coffee");
  });
});

describe("design keys", () => {
  it("card style, cover and poster are part of the draft and the change counter", () => {
    expect(LOYALTY_DESIGN_KEYS).toEqual(expect.arrayContaining(["cardStyle", "coverKey", "posterKey"]));
    expect(DEFAULT_LOYALTY_DESIGN).toMatchObject({ cardStyle: "clean", coverKey: null, posterKey: null });
  });
});
