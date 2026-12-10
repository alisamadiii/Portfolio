import { describe, expect, it } from "vitest";

import { cleanReviewText, isFeedReview } from "@workspace/trpc/lib/legacy-reviews-feed-shared";

// 2026-12-09: the Google page moved to Javably; reviews.js stays as a frozen
// feed for two client sites. These helpers moved here from
// google-reviews-shared.ts (cleanReviewText kept its old cases).
describe("legacy reviews feed: cleanReviewText", () => {
  it("turns <br> tags into newlines and drops other tags", () => {
    expect(cleanReviewText("Great<br>job<br/>here <b>!</b>")).toBe("Great\njob\nhere !");
  });
  it("collapses runs of blank lines and trims", () => {
    expect(cleanReviewText("  a\n\n\n\nb  ")).toBe("a\n\nb");
  });
  it("returns null for empty, whitespace or tag-only text", () => {
    expect(cleanReviewText(null)).toBeNull();
    expect(cleanReviewText("   ")).toBeNull();
    expect(cleanReviewText("<br>")).toBeNull();
  });
});

describe("legacy reviews feed: isFeedReview", () => {
  const r = (over: Partial<Parameters<typeof isFeedReview>[0]>) => ({
    rating: 5,
    text: "Great",
    showOnSite: null,
    deletedOnGoogle: false,
    ...over,
  });
  it("shows undecided 5-star reviews with text only", () => {
    expect(isFeedReview(r({}))).toBe(true);
    expect(isFeedReview(r({ rating: 4 }))).toBe(false);
    expect(isFeedReview(r({ text: "  " }))).toBe(false);
    expect(isFeedReview(r({ text: null }))).toBe(false);
  });
  it("the owner's choice wins over the 5-star rule", () => {
    expect(isFeedReview(r({ rating: 3, showOnSite: true }))).toBe(true);
    expect(isFeedReview(r({ showOnSite: false }))).toBe(false);
  });
  it("never shows a review deleted on Google", () => {
    expect(isFeedReview(r({ showOnSite: true, deletedOnGoogle: true }))).toBe(false);
  });
});
