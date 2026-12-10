// Legacy reviews feed (reviews.js), FROZEN 2026-12-09: Google reviews moved
// to Javably. Pure helpers shared by the server lib and the hub tests.

/**
 * Google review text comes with <br> tags for line breaks. Turns them into
 * newlines, drops any other tag, and trims; null when nothing is left.
 */
export const cleanReviewText = (value: string | null | undefined) =>
  value
    ?.replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim() || null;

/**
 * Whether a saved review shows on the website: the owner's per-review choice
 * (show_on_site) wins; undecided reviews show when they are 5 stars with text.
 */
export const isFeedReview = (r: { rating: number; text: string | null; showOnSite: boolean | null; deletedOnGoogle: boolean }) =>
  !r.deletedOnGoogle && (r.showOnSite ?? (r.rating === 5 && !!r.text?.trim()));
