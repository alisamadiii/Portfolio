// Pure helpers for the Google reviews website widget (no DB, no network) so
// the hub and its tests can import them. Spec:
// client-hub-design/reviews-widgets-handoff/. The widget itself is
// apps/api/public/reviews-widget.js (same contrast rule, re-implemented).

import {
  REVIEW_WIDGET_LAYOUTS,
  REVIEW_WIDGET_THEMES,
  type ReviewWidgetLayout,
  type ReviewWidgetTheme,
} from "@workspace/drizzle/schema";

export { REVIEW_WIDGET_LAYOUTS, REVIEW_WIDGET_THEMES, type ReviewWidgetLayout, type ReviewWidgetTheme };

export const LAYOUTS: { id: ReviewWidgetLayout; name: string; text: string }[] = [
  { id: "carousel", name: "Carousel", text: "Cards slide sideways" },
  { id: "masonry", name: "Masonry wall", text: "For a full reviews page" },
  { id: "quote", name: "Big quote", text: "One review at a time" },
  { id: "marquee", name: "Marquee", text: "Two rows that move" },
  { id: "badge", name: "Rating badge", text: "Floating corner pill" },
  { id: "summary", name: "Summary + list", text: "Score, bars and list" },
  { id: "bubbles", name: "Bubbles", text: "Chat style, with replies" },
  { id: "spotlight", name: "Spotlight + grid", text: "One big, three small" },
  { id: "strip", name: "Compact strip", text: "One slim line" },
  { id: "photo-cards", name: "Photo cards", text: "Big avatars" },
];

export const DEFAULT_ACCENT = "#FC8464";
export const PRESETS = ["#FC8464", "#D93A2B", "#E8A317", "#1F4D3A", "#1F6FEB", "#221F1C"];
export const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const COUNTS = [6, 12, 0] as const;
export const DEFAULT_TITLE = "What our customers say";

const INK = "#221F1C";

/** WCAG relative luminance of a #rgb / #rrggbb color. */
export const luminance = (hex: string) => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16) || 0;
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * f(((n >> 16) & 255) / 255) + 0.7152 * f(((n >> 8) & 255) / 255) + 0.0722 * f((n & 255) / 255);
};

/** Text on the accent: ink or white, whichever contrasts more. */
export const onAccent = (hex: string) => {
  const l = luminance(hex);
  const inkL = luminance(INK);
  return (l + 0.05) / (inkL + 0.05) >= 1.05 / (l + 0.05) ? INK : "#FFFFFF";
};

export type WidgetSettings = {
  layout: ReviewWidgetLayout;
  accent: string;
  theme: ReviewWidgetTheme;
  count: number;
  title: string;
  badgeSide: "left" | "right";
  showReplies: boolean;
};

export type WidgetReview = {
  id: string;
  name: string;
  photo: string | null;
  stars: number;
  text: string;
  date: string;
  reply: string | null;
};

export type WidgetPayload = {
  settings: WidgetSettings;
  summary: {
    name: string | null;
    rating: number | null;
    total: number | null;
    mapsUrl: string | null;
    writeReviewUrl: string | null;
  };
  /** Saved reviews by star, 5 → 1 (Summary bars). Google's API only gives the average + total. */
  stars: [number, number, number, number, number];
  reviews: WidgetReview[];
};

/** The public JSON: reviews limited by count (0 = all, 50 max), replies only when switched on. */
export function widgetPayload(
  settings: WidgetSettings,
  summary: WidgetPayload["summary"],
  stars: WidgetPayload["stars"],
  reviews: WidgetReview[]
): WidgetPayload {
  const limit = settings.count > 0 ? settings.count : 50;
  return {
    settings,
    summary,
    stars,
    reviews: reviews.slice(0, limit).map((r) => ({ ...r, reply: settings.showReplies ? r.reply : null })),
  };
}
