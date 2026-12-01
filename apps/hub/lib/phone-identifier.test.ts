import { describe, expect, it } from "vitest";

import {
  formatPhone,
  isPhonePlaceholderEmail,
  parseIdentifier,
  phonePlaceholderEmail,
  toE164,
} from "@workspace/auth/phone";

describe("parseIdentifier", () => {
  it("accepts an email", () => {
    expect(parseIdentifier(" a@alisamadii.com ")).toEqual({
      kind: "email",
      value: "a@alisamadii.com",
    });
  });

  it("rejects a half-typed email", () => {
    expect(parseIdentifier("a@")).toBeNull();
    expect(parseIdentifier("alisamadii.com")).toBeNull();
  });

  it("accepts US numbers with or without the country code", () => {
    for (const raw of [
      "9042742126",
      "(904) 274-2126",
      "904.274.2126",
      "1 904 274 2126",
      "+1 904 274 2126",
    ]) {
      expect(parseIdentifier(raw)).toEqual({
        kind: "phone",
        e164: "+19042742126",
      });
    }
  });

  it("keeps international numbers that start with +", () => {
    expect(parseIdentifier("+44 7700 900123")).toEqual({
      kind: "phone",
      e164: "+447700900123",
    });
  });

  it("rejects junk", () => {
    for (const raw of [
      "",
      "   ",
      "12345",
      "hello",
      "+1",
      "123456789012345678",
    ]) {
      expect(parseIdentifier(raw)).toBeNull();
    }
  });
});

describe("toE164", () => {
  it("needs 10 digits, or 11 starting with 1, without a plus", () => {
    expect(toE164("19042742126")).toBe("+19042742126");
    expect(toE164("29042742126")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("formats US numbers and leaves others alone", () => {
    expect(formatPhone("+19042742126")).toBe("(904) 274-2126");
    expect(formatPhone("+447700900123")).toBe("+447700900123");
  });
});

describe("phonePlaceholderEmail", () => {
  it("is digits only on the phone-only domain", () => {
    expect(phonePlaceholderEmail("+19042742126")).toBe(
      "19042742126@phone.alisamadii.com"
    );
  });
});

describe("isPhonePlaceholderEmail", () => {
  it("only matches the phone-only domain", () => {
    expect(isPhonePlaceholderEmail("19042742126@phone.alisamadii.com")).toBe(true);
    expect(isPhonePlaceholderEmail("a@alisamadii.com")).toBe(false);
    expect(isPhonePlaceholderEmail(null)).toBe(false);
  });
});
