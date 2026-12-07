import { describe, expect, it } from "vitest";

import { isAlwaysAllowedHost } from "./origins";

// 2026-12-07: our own domains are allowed for every project's scripts.
describe("isAlwaysAllowedHost", () => {
  it("allows alisamadii.dev, any subdomain of it, and alisamadii.com (www too)", () => {
    expect(isAlwaysAllowedHost("alisamadii.dev")).toBe(true);
    expect(isAlwaysAllowedHost("preview-123.alisamadii.dev")).toBe(true);
    expect(isAlwaysAllowedHost("a.b.alisamadii.dev")).toBe(true);
    expect(isAlwaysAllowedHost("alisamadii.com")).toBe(true);
    expect(isAlwaysAllowedHost("www.alisamadii.com")).toBe(true);
    expect(isAlwaysAllowedHost("ALISAMADII.COM")).toBe(true);
  });

  it("rejects look-alikes and other sites", () => {
    expect(isAlwaysAllowedHost("evilalisamadii.dev")).toBe(false);
    expect(isAlwaysAllowedHost("alisamadii.dev.evil.com")).toBe(false);
    expect(isAlwaysAllowedHost("blog.alisamadii.com")).toBe(false);
    expect(isAlwaysAllowedHost("example.com")).toBe(false);
    expect(isAlwaysAllowedHost(null)).toBe(false);
  });
});
