import { describe, expect, it } from "vitest";

import {
  HEX_RE,
  LAYOUTS,
  PRESETS,
  REVIEW_WIDGET_LAYOUTS,
  onAccent,
  widgetPayload,
  type WidgetSettings,
} from "@workspace/trpc/lib/review-widget-shared";

// 2026-12-08 Google → Website widget (client-hub-design/reviews-widgets-handoff/).

describe("onAccent", () => {
  it("puts ink or white on the accent, whichever contrasts more", () => {
    expect(onAccent("#FC8464")).toBe("#221F1C");
    expect(onAccent("#E8A317")).toBe("#221F1C");
    expect(onAccent("#1F4D3A")).toBe("#FFFFFF");
    expect(onAccent("#221F1C")).toBe("#FFFFFF");
  });
  it("stays readable on very light and very dark custom colors", () => {
    expect(onAccent("#FFE680")).toBe("#221F1C");
    expect(onAccent("#101010")).toBe("#FFFFFF");
  });
  it("has an answer for every preset", () => {
    for (const c of PRESETS) expect(["#221F1C", "#FFFFFF"]).toContain(onAccent(c));
  });
});

describe("HEX_RE", () => {
  it("accepts #rgb and #rrggbb, nothing else", () => {
    expect(HEX_RE.test("#fff")).toBe(true);
    expect(HEX_RE.test("#FC8464")).toBe(true);
    expect(HEX_RE.test("FC8464")).toBe(false);
    expect(HEX_RE.test("#FC846")).toBe(false);
    expect(HEX_RE.test("#GGGGGG")).toBe(false);
  });
});

describe("layouts", () => {
  it("lists all 10 layouts, each with a tile name", () => {
    expect(LAYOUTS.map((l) => l.id)).toEqual([...REVIEW_WIDGET_LAYOUTS]);
    expect(LAYOUTS).toHaveLength(10);
  });
});

describe("widgetPayload", () => {
  const settings: WidgetSettings = {
    layout: "carousel",
    accent: "#FC8464",
    theme: "light",
    count: 6,
    title: "What our customers say",
    badgeSide: "left",
    showReplies: false,
  };
  const reviews = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    name: `R${i}`,
    photo: null,
    stars: 5,
    text: "Great",
    date: "2026-11-30",
    reply: "Thanks!",
  }));
  const summary = { name: "Jax", rating: 5, total: 196, mapsUrl: null, writeReviewUrl: null };
  it("limits the reviews to the chosen count (0 = all, 50 max)", () => {
    expect(widgetPayload(settings, summary, [20, 0, 0, 0, 0], reviews).reviews).toHaveLength(6);
    expect(widgetPayload({ ...settings, count: 0 }, summary, [20, 0, 0, 0, 0], reviews).reviews).toHaveLength(20);
  });
  it("only sends replies when Show my replies is on", () => {
    expect(widgetPayload(settings, summary, [20, 0, 0, 0, 0], reviews).reviews[0]!.reply).toBeNull();
    expect(widgetPayload({ ...settings, showReplies: true }, summary, [20, 0, 0, 0, 0], reviews).reviews[0]!.reply).toBe("Thanks!");
  });
  it("keeps the rating and total from Google, never counted from the reviews", () => {
    expect(widgetPayload(settings, summary, [20, 0, 0, 0, 0], reviews).summary.total).toBe(196);
  });
});
