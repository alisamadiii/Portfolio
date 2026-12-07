import { describe, expect, it } from "vitest";

import { allowedLogoUrl, averageColor, rgbToHex } from "./color";

describe("accent picker color helpers", () => {
  it("rgbToHex pads, clamps and upper-cases", () => {
    expect(rgbToHex(37, 99, 235)).toBe("#2563EB");
    expect(rgbToHex(0, 0, 0)).toBe("#000000");
    expect(rgbToHex(300, -5, 255.4)).toBe("#FF00FF");
  });
  it("averageColor ignores transparent pixels and averages the rest", () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0]);
    expect(averageColor(px)).toBe("#800080");
    expect(averageColor(new Uint8ClampedArray([1, 2, 3, 0]))).toBeNull();
  });
  it("the logo proxy only fetches from our CDN / R2 hosts over https", () => {
    expect(allowedLogoUrl("https://cdn.alisamadii.com/logos/x.webp")?.hostname).toBe("cdn.alisamadii.com");
    expect(allowedLogoUrl("https://pub-123.r2.dev/logos/x.png")).not.toBeNull();
    expect(allowedLogoUrl("http://cdn.alisamadii.com/logos/x.webp")).toBeNull();
    expect(allowedLogoUrl("https://evil.com/x.png")).toBeNull();
    expect(allowedLogoUrl("../x")).toBeNull();
  });
});
