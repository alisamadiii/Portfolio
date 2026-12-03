// Pure helpers for the Reviews AI app (no DB, no network) so the hub tests can
// import them. The server side lives in ./reviews-ai and ./gbp.

import type { ReviewAiMode, ReviewAiToneExample } from "@workspace/drizzle/schema";

/** AI drafts per review: the first one + 3 regenerations (GHL-style cap). */
export const MAX_GENERATIONS = 4;
/** Past replies fed to the AI as tone examples. */
export const MAX_TONE_EXAMPLES = 15;
/** Longest wait the settings accept: one week. */
export const MAX_WAIT_MINUTES = 7 * 24 * 60;

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

/** GBP v4 starRating enum ("FIVE") → 1..5, null for STAR_RATING_UNSPECIFIED. */
export const starRating = (value: string | null | undefined): number | null =>
  (value && STARS[value]) || null;

/** A review as the GBP v4 reviews.list endpoint returns it (fields we read). */
export type GbpReview = {
  name: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
};

/**
 * Google appends machine translations as "(Translated by Google) …
 * (Original) …". The AI should answer the reviewer's own words.
 */
export const cleanComment = (comment: string | null | undefined): string | null => {
  const text = (comment ?? "").trim();
  if (!text) return null;
  const original = text.split(/\(Original\)\s*/i)[1];
  return (original ?? text.replace(/^\(Translated by Google\)\s*/i, "")).trim() || null;
};

export const reviewerName = (review: Pick<GbpReview, "reviewer">) =>
  review.reviewer?.isAnonymous ? "A Google user" : review.reviewer?.displayName?.trim() || "A Google user";

/** What happens to a new review once its wait is over. */
export type ReplyAction = "post" | "approve" | "none";

export const decideAction = (mode: ReviewAiMode, autoMinRating: number, rating: number): ReplyAction => {
  if (mode === "off") return "none";
  if (mode === "auto" && rating >= autoMinRating) return "post";
  return "approve";
};

export const dueAt = (reviewCreatedAt: Date, waitMinutes: number) =>
  new Date(reviewCreatedAt.getTime() + Math.max(0, waitMinutes) * 60_000);

/** Only reviews written after the app was switched on get answered. */
export const isAnswerable = (review: GbpReview, enabledAt: Date | null) =>
  !!enabledAt && !review.reviewReply?.comment && new Date(review.createTime).getTime() >= enabledAt.getTime();

export const canRegenerate = (generations: number) => generations < MAX_GENERATIONS;

/** The owner's sign-off goes on every reply, on its own line, never twice. */
export const withFooter = (draft: string, footer: string | null | undefined) => {
  const body = draft.trim();
  const tail = (footer ?? "").trim();
  if (!tail || body.endsWith(tail)) return body;
  return `${body}\n\n${tail}`;
};

/** The owner's own past replies, newest first, as tone examples for the AI. */
export const toneExamplesFrom = (reviews: GbpReview[]): ReviewAiToneExample[] =>
  reviews
    .filter((r) => r.reviewReply?.comment?.trim() && starRating(r.starRating))
    .slice(0, MAX_TONE_EXAMPLES)
    .map((r) => ({
      rating: starRating(r.starRating)!,
      review: cleanComment(r.comment) ?? "",
      reply: r.reviewReply!.comment!.trim(),
    }));

export type ReplyPromptInput = {
  businessName: string;
  businessPhone?: string | null;
  rating: number;
  reviewer: string;
  comment: string | null;
  toneExamples: ReviewAiToneExample[];
  styleNote?: string | null;
};

const SYSTEM_RULES = [
  "You write the business owner's public reply to a Google review.",
  "Write only the reply text: no subject, no quotes, no sign-off or signature (one is added later), no hashtags.",
  "Keep it short: 2 to 4 sentences, under 80 words.",
  "Sound like a real local business owner, warm and specific. Mention one concrete thing the reviewer said when there is one. Use the reviewer's first name when it looks like a real name.",
  "Never invent facts, names, prices, discounts, offers or promises. Never mention AI.",
  "Do not use em dashes. Use commas, colons or periods instead.",
  "Write in the language of the review.",
  "For 1 to 3 stars: thank them, acknowledge the problem without arguing or blaming, apologize where it fits, and invite them to contact the business directly so it can be made right. Never repeat private details.",
  "When there is no written review, write one or two sentences of thanks.",
].join("\n");

export function buildReplyPrompt(input: ReplyPromptInput): { system: string; user: string } {
  const voice: string[] = [];
  if (input.styleNote?.trim()) voice.push(`The owner's notes on their voice:\n${input.styleNote.trim()}`);
  if (input.toneExamples.length) {
    voice.push(
      "Past replies the owner wrote themselves. Match their tone, length and wording habits:\n" +
        input.toneExamples
          .map((e, i) => `${i + 1}. ${e.rating}★ review: ${e.review || "(no text)"}\n   Owner reply: ${e.reply}`)
          .join("\n")
    );
  }
  const system = [
    SYSTEM_RULES,
    `Business: ${input.businessName}.`,
    input.businessPhone ? `Business phone (use it only on 1 to 3 star replies): ${input.businessPhone}.` : "",
    ...voice,
  ]
    .filter(Boolean)
    .join("\n\n");
  const user = `New ${input.rating}★ review from ${input.reviewer}:\n${input.comment ?? "(rating only, no written review)"}`;
  return { system, user };
}
