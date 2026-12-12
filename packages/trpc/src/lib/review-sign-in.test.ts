import { describe, expect, it } from "vitest";
import { reviewCodeFor, reviewSignIn } from "@workspace/auth/review-sign-in";

describe("owner app review sign-in", () => {
  const env = { OWNER_APP_REVIEW_EMAIL: "Review@Example.com ", OWNER_APP_REVIEW_CODE: "123456" };

  it("is off unless both envs are set with a 6-digit code", () => {
    expect(reviewSignIn({})).toBeNull();
    expect(reviewSignIn({ OWNER_APP_REVIEW_EMAIL: "a@b.co" })).toBeNull();
    expect(reviewSignIn({ OWNER_APP_REVIEW_EMAIL: "a@b.co", OWNER_APP_REVIEW_CODE: "12345" })).toBeNull();
    expect(reviewSignIn({ OWNER_APP_REVIEW_EMAIL: "a@b.co", OWNER_APP_REVIEW_CODE: "abcdef" })).toBeNull();
    expect(reviewSignIn(env)).toEqual({ email: "review@example.com", code: "123456" });
  });

  it("returns the fixed code only for that email and only for sign-in", () => {
    expect(reviewCodeFor("review@example.com", "sign-in", env)).toBe("123456");
    expect(reviewCodeFor("  REVIEW@example.com", "sign-in", env)).toBe("123456");
    expect(reviewCodeFor("other@example.com", "sign-in", env)).toBeNull();
    expect(reviewCodeFor("review@example.com", "email-verification", env)).toBeNull();
    expect(reviewCodeFor("review@example.com", "sign-in", {})).toBeNull();
  });
});
