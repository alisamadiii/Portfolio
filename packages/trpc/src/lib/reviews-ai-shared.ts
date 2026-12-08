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
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
};

/**
 * Google's total went down since the last sync: a review was deleted on
 * Google, so this sync re-reads the newest 100 (incremental syncs never see
 * deletions). Compared with Google's previous total, not with what we saved:
 * only the newest 100 are saved, and Google can list a new review before it
 * counts it.
 */
export const needsFullSync = (googleTotal: number | null, lastTotal: number | null) =>
  googleTotal !== null && lastTotal !== null && googleTotal < lastTotal;

export type GbpNotification = { type: string; location: string; review: string | null };

/**
 * A Pub/Sub push body from Google Business Profile notifications:
 * { message: { data: base64 JSON { type, location: "accounts/…/locations/…", review? } } }.
 * Returns the listing as "locations/<id>" (how hub_review_ai stores it), or
 * null for anything we don't act on. Base64 decoding is passed in so this
 * stays pure (Node Buffer on the server, atob in tests).
 */
export function parseGbpNotification(body: unknown, decode: (b64: string) => string): GbpNotification | null {
  const data = (body as { message?: { data?: unknown } } | null)?.message?.data;
  if (typeof data !== "string") return null;
  let msg: { type?: unknown; location?: unknown; review?: unknown };
  try {
    msg = JSON.parse(decode(data));
  } catch {
    return null;
  }
  if (msg.type !== "NEW_REVIEW" && msg.type !== "UPDATED_REVIEW") return null;
  const source = typeof msg.location === "string" ? msg.location : typeof msg.review === "string" ? msg.review : "";
  const id = /locations\/([^/]+)/.exec(source)?.[1];
  if (!id) return null;
  return { type: msg.type, location: `locations/${id}`, review: typeof msg.review === "string" ? msg.review : null };
}

/** The GBP review id: the last segment of accounts/…/locations/…/reviews/<id>. */
export const gbpReviewId = (name: string) => name.split("/").pop() ?? name;

/** A location as the Business Information API returns it (readMask fields we read). */
export type GbpLocationRaw = {
  name: string;
  title?: string;
  websiteUri?: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string };
  serviceArea?: { places?: { placeInfos?: { placeName?: string }[] } };
  metadata?: { mapsUri?: string; newReviewUri?: string };
};

/** "8802 Corporate Square Ct, Jacksonville, FL", or "Service area · Jacksonville, FL" without a storefront. */
export const formatGbpAddress = (loc: Pick<GbpLocationRaw, "storefrontAddress" | "serviceArea">): string | null => {
  const a = loc.storefrontAddress;
  const city = [a?.locality, a?.administrativeArea].filter(Boolean).join(", ");
  const street = a?.addressLines?.filter(Boolean).join(" ");
  if (street || city) return [street, city].filter(Boolean).join(", ");
  const place = loc.serviceArea?.places?.placeInfos?.find((p) => p.placeName)?.placeName;
  return place ? `Service area · ${place}` : loc.serviceArea ? "Service area" : null;
};

const host = (url: string | null | undefined) => {
  if (!url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};

/**
 * Connect step 2: the listing to pre-select for this website. Its websiteUri
 * host matches the project's domain, else the closest title match, else the
 * first. Never connects on its own; the client still presses Connect.
 */
export const pickLocation = <T extends { location: string; title: string; websiteUri: string | null }>(
  locations: T[],
  project: { domain: string | null; name: string | null }
): T | null => {
  if (!locations.length) return null;
  const domain = host(project.domain);
  const byHost = domain ? locations.find((l) => host(l.websiteUri) === domain) : undefined;
  if (byHost) return byHost;
  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const want = words(project.name ?? "");
  let best: T | null = null;
  let bestScore = 0;
  for (const l of locations) {
    const score = [...words(l.title)].filter((w) => want.has(w)).length;
    if (score > bestScore) [best, bestScore] = [l, score];
  }
  return best ?? locations[0]!;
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
  "Every review is about this business. Never suggest the reviewer meant a different business or question whether the review belongs here, even when it mentions things you don't know the business does.",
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

/** How a reply got posted, from hub_review_ai_reply.posted_by ("email", "ai" or a user id). */
export const replyVia = (postedBy: string): "hub" | "email" | "auto" =>
  postedBy === "email" ? "email" : postedBy === "ai" ? "auto" : "hub";
