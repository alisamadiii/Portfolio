import { describe, expect, it } from "vitest";

import { matchedBy, normalizeEmail, phoneDigits } from "./contacts";

describe("phoneDigits", () => {
  it("keeps the last 10 digits whatever the formatting", () => {
    expect(phoneDigits("(904) 555-0182")).toBe("9045550182");
    expect(phoneDigits("+1 904-555-0182")).toBe("9045550182");
    expect(phoneDigits("9045550182")).toBe("9045550182");
    expect(phoneDigits("904.555.0182 ext 3")).toBe("9045550182");
    expect(phoneDigits("904-555-0182 x12")).toBe("9045550182");
  });
  it("rejects short junk", () => {
    expect(phoneDigits("123")).toBeNull();
    expect(phoneDigits("")).toBeNull();
    expect(phoneDigits(null)).toBeNull();
  });
});

describe("normalizeEmail", () => {
  it("lower-cases and trims, rejects non-emails", () => {
    expect(normalizeEmail("  Maria@Example.COM ")).toBe("maria@example.com");
    expect(normalizeEmail("not an email")).toBeNull();
    expect(normalizeEmail(undefined)).toBeNull();
  });
});

describe("matchedBy", () => {
  it("says phone when the digits match, else email", () => {
    expect(matchedBy({ phone: "(904) 555-0182", email: "a@b.co" }, { phone: "+19045550182" })).toBe("phone");
    expect(matchedBy({ phone: "(904) 555-0182", email: "a@b.co" }, { phone: "9045550000", email: "A@B.co" })).toBe("email");
  });
});
