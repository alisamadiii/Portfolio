import { describe, expect, it } from "vitest";

import {
  MAX_GENERATIONS,
  MAX_TONE_EXAMPLES,
  buildReplyPrompt,
  canRegenerate,
  cleanComment,
  decideAction,
  dueAt,
  isAnswerable,
  reviewerName,
  starRating,
  toneExamplesFrom,
  withFooter,
  type GbpReview,
} from "@workspace/trpc/lib/reviews-ai-shared";

import { APP_IDS } from "@workspace/trpc/lib/apps";

import { appById } from "./apps";

const review = (over: Partial<GbpReview> = {}): GbpReview => ({
  name: "accounts/1/locations/2/reviews/r1",
  reviewer: { displayName: "Maria Lopez" },
  starRating: "FIVE",
  comment: "Great service",
  createTime: "2026-12-02T10:00:00Z",
  ...over,
});

describe("reviews-ai app registry", () => {
  it("is a paid-plan app at /reviews-ai", () => {
    expect(APP_IDS).toContain("reviews-ai");
    const app = appById("reviews-ai")!;
    expect(app.path).toBe("reviews-ai");
    expect(app.feature).toBeUndefined();
  });
});

describe("starRating", () => {
  it("maps the GBP enum to 1..5", () => {
    expect(["ONE", "TWO", "THREE", "FOUR", "FIVE"].map(starRating)).toEqual([1, 2, 3, 4, 5]);
  });
  it("is null for unspecified or missing ratings", () => {
    expect(starRating("STAR_RATING_UNSPECIFIED")).toBeNull();
    expect(starRating(undefined)).toBeNull();
    expect(starRating(null)).toBeNull();
  });
});

describe("decideAction", () => {
  it("posts 4 and 5 stars in auto mode with threshold 4, asks for 1 to 3", () => {
    expect([1, 2, 3, 4, 5].map((r) => decideAction("auto", 4, r))).toEqual([
      "approve",
      "approve",
      "approve",
      "post",
      "post",
    ]);
  });
  it("only posts 5 stars with threshold 5", () => {
    expect(decideAction("auto", 5, 4)).toBe("approve");
    expect(decideAction("auto", 5, 5)).toBe("post");
  });
  it("never posts in suggest mode", () => {
    expect([1, 2, 3, 4, 5].every((r) => decideAction("suggest", 4, r) === "approve")).toBe(true);
  });
  it("does nothing when off", () => {
    expect([1, 5].every((r) => decideAction("off", 4, r) === "none")).toBe(true);
  });
});

describe("dueAt", () => {
  it("adds the wait to the review time", () => {
    expect(dueAt(new Date("2026-12-02T10:00:00Z"), 30).toISOString()).toBe("2026-12-02T10:30:00.000Z");
  });
  it("treats a negative wait as zero", () => {
    expect(dueAt(new Date("2026-12-02T10:00:00Z"), -5).toISOString()).toBe("2026-12-02T10:00:00.000Z");
  });
});

describe("isAnswerable", () => {
  const enabledAt = new Date("2026-12-02T09:00:00Z");
  it("answers reviews written after the app was switched on", () => {
    expect(isAnswerable(review(), enabledAt)).toBe(true);
  });
  it("leaves older reviews alone (no mass replies on connect)", () => {
    expect(isAnswerable(review({ createTime: "2026-12-01T10:00:00Z" }), enabledAt)).toBe(false);
  });
  it("skips reviews that already have a reply", () => {
    expect(isAnswerable(review({ reviewReply: { comment: "Thanks!" } }), enabledAt)).toBe(false);
  });
  it("answers nothing when never enabled", () => {
    expect(isAnswerable(review(), null)).toBe(false);
  });
});

describe("canRegenerate", () => {
  it("allows up to the cap and rejects the next one", () => {
    expect(MAX_GENERATIONS).toBe(4);
    expect(canRegenerate(3)).toBe(true);
    expect(canRegenerate(4)).toBe(false);
  });
});

describe("withFooter", () => {
  it("adds the sign-off on its own paragraph", () => {
    expect(withFooter("Thanks Maria!", "Sam and the team")).toBe("Thanks Maria!\n\nSam and the team");
  });
  it("doesn't add it twice or when empty", () => {
    expect(withFooter("Thanks!\n\nSam", "Sam")).toBe("Thanks!\n\nSam");
    expect(withFooter(" Thanks! ", "  ")).toBe("Thanks!");
    expect(withFooter("Thanks!", null)).toBe("Thanks!");
  });
});

describe("cleanComment + reviewerName", () => {
  it("keeps the reviewer's original words from a Google translation", () => {
    expect(cleanComment("(Translated by Google) Very good\n\n(Original)\nMuy bueno")).toBe("Muy bueno");
    expect(cleanComment("(Translated by Google) Very good")).toBe("Very good");
  });
  it("is null for rating-only reviews", () => {
    expect(cleanComment("  ")).toBeNull();
    expect(cleanComment(undefined)).toBeNull();
  });
  it("hides anonymous reviewers", () => {
    expect(reviewerName(review({ reviewer: { isAnonymous: true, displayName: "x" } }))).toBe("A Google user");
    expect(reviewerName(review({ reviewer: undefined }))).toBe("A Google user");
    expect(reviewerName(review())).toBe("Maria Lopez");
  });
});

describe("toneExamplesFrom", () => {
  it("uses only reviews the owner replied to, capped", () => {
    const reviews = Array.from({ length: 20 }, (_, i) =>
      review({ name: `r${i}`, reviewReply: { comment: `Thanks ${i}` } })
    );
    reviews.push(review({ name: "no-reply" }));
    const examples = toneExamplesFrom(reviews);
    expect(examples).toHaveLength(MAX_TONE_EXAMPLES);
    expect(examples[0]).toEqual({ rating: 5, review: "Great service", reply: "Thanks 0" });
  });
});

describe("buildReplyPrompt", () => {
  const prompt = buildReplyPrompt({
    businessName: "Jax Auto Lab",
    businessPhone: "(904) 555-0100",
    rating: 2,
    reviewer: "Tom Reed",
    comment: "Long wait",
    toneExamples: [{ rating: 5, review: "Great", reply: "Thanks a ton!" }],
    styleNote: "Casual, first names.",
  });
  it("includes the business, voice note and past replies", () => {
    expect(prompt.system).toContain("Jax Auto Lab");
    expect(prompt.system).toContain("(904) 555-0100");
    expect(prompt.system).toContain("Casual, first names.");
    expect(prompt.system).toContain("Thanks a ton!");
    expect(prompt.user).toContain("New 2★ review from Tom Reed");
  });
  it("has no em dash in its own text", () => {
    expect(prompt.system.includes("—")).toBe(false);
    expect(prompt.user.includes("—")).toBe(false);
  });
  it("says so when there is no written review", () => {
    expect(buildReplyPrompt({ businessName: "X", rating: 5, reviewer: "A", comment: null, toneExamples: [] }).user).toContain(
      "rating only"
    );
  });
});
