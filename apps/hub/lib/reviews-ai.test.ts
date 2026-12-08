import { describe, expect, it } from "vitest";

import {
  MAX_GENERATIONS,
  MAX_TONE_EXAMPLES,
  buildReplyPrompt,
  canRegenerate,
  cleanComment,
  decideAction,
  dueAt,
  formatGbpAddress,
  gbpReviewId,
  needsFullSync,
  parseGbpNotification,
  pickLocation,
  replyVia,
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
  // DELIBERATE CHANGE (2026-12-08): Review replies merged into the Google page
  // (app id google-reviews, path /google); /reviews-ai redirects there.
  it("is part of the paid Google page at /google", () => {
    expect(APP_IDS).not.toContain("reviews-ai");
    const app = appById("google-reviews")!;
    expect(app.path).toBe("google");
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
  // 2026-12-08: a 5★ "web developer" review got "If you meant to leave this review for a different business".
  it("never lets the reply question whether the review belongs to the business", () => {
    expect(prompt.system).toContain("Never suggest the reviewer meant a different business");
  });
});

// 2026-12-08 Google page: Connect step 2 pre-selects the listing for this website.
describe("pickLocation", () => {
  const loc = (location: string, title: string, websiteUri: string | null) => ({ location, title, websiteUri });
  const list = [
    loc("locations/1", "Ali Samadi Agency", "https://alisamadii.com"),
    loc("locations/2", "Jax Auto Lab & Repair Shop", "https://www.jaxautorepairlab.com/"),
  ];
  it("matches the listing's website to the project's domain (www-insensitive)", () => {
    expect(pickLocation(list, { domain: "jaxautorepairlab.com", name: null })?.location).toBe("locations/2");
  });
  it("falls back to the closest name, then the first listing", () => {
    expect(pickLocation(list, { domain: null, name: "Jax Auto Lab & Repair" })?.location).toBe("locations/2");
    expect(pickLocation(list, { domain: null, name: "Something else" })?.location).toBe("locations/1");
  });
  it("is null with no listings", () => {
    expect(pickLocation([], { domain: "x.com", name: "X" })).toBeNull();
  });
});

describe("formatGbpAddress", () => {
  it("joins the street and city", () => {
    expect(
      formatGbpAddress({ storefrontAddress: { addressLines: ["8802 Corporate Square Ct #205"], locality: "Jacksonville", administrativeArea: "FL" } })
    ).toBe("8802 Corporate Square Ct #205, Jacksonville, FL");
  });
  it("shows Service area for businesses without a storefront", () => {
    expect(formatGbpAddress({ serviceArea: { places: { placeInfos: [{ placeName: "Jacksonville, FL" }] } } })).toBe(
      "Service area · Jacksonville, FL"
    );
  });
});

describe("gbpReviewId", () => {
  it("is the last segment of the GBP review name", () => {
    expect(gbpReviewId("accounts/1/locations/2/reviews/AbC")).toBe("AbC");
  });
});

// 2026-12-08: 1 to 3 star reviews never auto-post, whatever the setting.
describe("decideAction never auto-posts low ratings", () => {
  it("waits for the owner on 1 to 3 stars in Auto", () => {
    for (const rating of [1, 2, 3]) expect(decideAction("auto", 4, rating)).toBe("approve");
  });
});

// 2026-12-08: a review deleted on Google stayed on the page and the website
// (incremental syncs never saw it). Google's total below what we saved = read everything.
describe("needsFullSync", () => {
  it("reads every page when Google counts fewer reviews than we saved", () => {
    expect(needsFullSync(4, 5)).toBe(true);
  });
  it("stays incremental when the counts match or Google has more", () => {
    expect(needsFullSync(5, 5)).toBe(false);
    expect(needsFullSync(6, 5)).toBe(false);
  });
  it("stays incremental when Google gives no total", () => {
    expect(needsFullSync(null, 5)).toBe(false);
  });
});

// 2026-12-08: Google Business Profile notifications through Pub/Sub (/api/webhook/gbp).
describe("parseGbpNotification", () => {
  const push = (data: unknown) => ({ message: { data: btoa(JSON.stringify(data)), messageId: "1" } });
  it("reads a new review's listing as locations/<id>", () => {
    expect(
      parseGbpNotification(
        push({ type: "NEW_REVIEW", location: "accounts/1/locations/2043", review: "accounts/1/locations/2043/reviews/abc" }),
        atob
      )
    ).toEqual({ type: "NEW_REVIEW", location: "locations/2043", review: "accounts/1/locations/2043/reviews/abc" });
  });
  it("takes the listing from the review name when location is missing", () => {
    expect(parseGbpNotification(push({ type: "UPDATED_REVIEW", review: "accounts/1/locations/9/reviews/x" }), atob)?.location).toBe(
      "locations/9"
    );
  });
  it("ignores other notification types and junk", () => {
    expect(parseGbpNotification(push({ type: "NEW_QUESTION", location: "accounts/1/locations/2" }), atob)).toBeNull();
    expect(parseGbpNotification({ message: { data: "not base64 json" } }, atob)).toBeNull();
    expect(parseGbpNotification(null, atob)).toBeNull();
  });
});

// 2026-12-08: PostHog review_reply_posted.via comes from hub_review_ai_reply.posted_by.
describe("replyVia", () => {
  it("maps who posted to how the reply went out", () => {
    expect(replyVia("email")).toBe("email");
    expect(replyVia("ai")).toBe("auto");
    expect(replyVia("OQCJYQzyfrPhtywRQUJ5MfkVmOwPPZl0")).toBe("hub");
  });
});

// 2026-12-08: only the newest 100 reviews are saved, so a deletion is spotted by
// Google's total going DOWN since the last sync (deliberate change: the needsFullSync
// cases above now read "Google's previous total" for the second number).
describe("needsFullSync against Google's previous total", () => {
  it("doesn't full-read on the first sync (no previous total)", () => {
    expect(needsFullSync(1000, null)).toBe(false);
  });
  it("doesn't full-read when Google lists a new review it hasn't counted yet", () => {
    expect(needsFullSync(5, 5)).toBe(false);
  });
  it("doesn't full-read because we save fewer reviews than Google has", () => {
    expect(needsFullSync(1000, 1000)).toBe(false);
  });
  it("full-reads when Google's total dropped", () => {
    expect(needsFullSync(999, 1000)).toBe(true);
  });
});
