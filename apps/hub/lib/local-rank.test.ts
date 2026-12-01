import { describe, expect, it } from "vitest";

import { parseMapsResponse } from "@workspace/trpc/lib/dataforseo";
import {
  aggregate,
  buildGrid,
  competitors,
  looksLikeBusinessName,
  normalizeKeywords,
  rankBucket,
  rankLabel,
  zoomForRadius,
} from "@workspace/trpc/lib/local-rank-shared";
import { distanceMiles } from "@workspace/trpc/lib/places";

const center = { centerLat: 30.3322, centerLng: -81.6557 }; // Jacksonville

describe("buildGrid", () => {
  it("puts the center cell on the listing and the corners radius*sqrt2 away", () => {
    const grid = buildGrid({ ...center, gridSize: 7, radiusMiles: 5 });
    expect(grid).toHaveLength(49);
    const mid = grid.find((c) => c.row === 3 && c.col === 3)!;
    expect(mid.lat).toBeCloseTo(center.centerLat, 6);
    expect(mid.lng).toBeCloseTo(center.centerLng, 6);
    const corner = grid.find((c) => c.row === 0 && c.col === 0)!;
    const d = distanceMiles({ lat: center.centerLat, lng: center.centerLng }, { lat: corner.lat, lng: corner.lng });
    expect(d).toBeGreaterThan(5 * Math.SQRT2 - 0.15);
    expect(d).toBeLessThan(5 * Math.SQRT2 + 0.15);
  });

  it("row 0 is north and col 0 is west", () => {
    const grid = buildGrid({ ...center, gridSize: 5, radiusMiles: 2 });
    const nw = grid.find((c) => c.row === 0 && c.col === 0)!;
    const se = grid.find((c) => c.row === 4 && c.col === 4)!;
    expect(nw.lat).toBeGreaterThan(se.lat);
    expect(nw.lng).toBeLessThan(se.lng);
  });

  it("keeps 7 decimals (DataForSEO's limit)", () => {
    const grid = buildGrid({ ...center, gridSize: 9, radiusMiles: 3.3 });
    for (const c of grid) {
      expect(String(c.lat).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(7);
      expect(String(c.lng).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(7);
    }
  });
});

describe("rankBucket / rankLabel", () => {
  it("buckets by rank and treats missing as low", () => {
    expect(rankBucket(1, true)).toBe("top3");
    expect(rankBucket(3, true)).toBe("top3");
    expect(rankBucket(4, true)).toBe("top10");
    expect(rankBucket(10, true)).toBe("top10");
    expect(rankBucket(11, true)).toBe("top20");
    expect(rankBucket(20, true)).toBe("top20");
    expect(rankBucket(21, true)).toBe("low");
    expect(rankBucket(null, true)).toBe("low");
    expect(rankBucket(null, false)).toBe("pending");
  });

  it("labels not found as 100+ and pending as empty", () => {
    expect(rankLabel(7)).toBe("7");
    expect(rankLabel(null)).toBe("100+");
    expect(rankLabel(150)).toBe("100+");
    expect(rankLabel(null, false)).toBe("");
  });
});

describe("aggregate", () => {
  it("averages found points and shares over every point", () => {
    const agg = aggregate([
      { rank: 1, fetched: true },
      { rank: 3, fetched: true },
      { rank: 8, fetched: true },
      { rank: null, fetched: true },
      { rank: null, fetched: false },
    ]);
    expect(agg.avgRank).toBe(4);
    expect(agg.top3Pct).toBe(40);
    expect(agg.top10Pct).toBe(60);
    expect(agg.bestRank).toBe(1);
    expect(agg.worstRank).toBe(8);
    expect(agg.foundCount).toBe(3);
  });

  it("is all null when nothing was found", () => {
    const agg = aggregate([{ rank: null, fetched: true }]);
    expect(agg).toEqual({ avgRank: null, top3Pct: null, top10Pct: null, bestRank: null, worstRank: null, foundCount: 0 });
  });
});

describe("competitors", () => {
  const r = (rank: number, title: string, placeId: string | null = title) => ({
    rank,
    title,
    placeId,
    cid: null,
    rating: null,
    votes: null,
  });

  it("excludes the business, groups by place and sorts by top-3 presence", () => {
    const list = competitors(
      [
        { topResults: [r(1, "A"), r(2, "Me"), r(3, "B")] },
        { topResults: [r(1, "B"), r(2, "A"), r(5, "C")] },
        { topResults: [r(4, "A")] },
      ],
      "Me"
    );
    expect(list.map((c) => c.title)).toEqual(["A", "B", "C"]);
    expect(list[0]).toMatchObject({ top3Count: 2, appearances: 3, avgRank: 2.3 });
    expect(list[2]).toMatchObject({ top3Count: 0, appearances: 1, avgRank: 5 });
  });

  it("falls back to the title when a result has no ids", () => {
    const list = competitors([{ topResults: [r(1, "Pop-up", null), r(2, "pop-up", null)] }], null);
    expect(list).toHaveLength(1);
    expect(list[0]!.appearances).toBe(2);
  });
});

describe("normalizeKeywords", () => {
  it("trims, drops empties and case-insensitive duplicates, caps at 5", () => {
    expect(normalizeKeywords([" plumber ", "", "Plumber", "roofer", "a", "b", "c", "d"])).toEqual([
      "plumber",
      "roofer",
      "a",
      "b",
      "c",
    ]);
  });
});

describe("parseMapsResponse", () => {
  const ok = {
    status_code: 20000,
    tasks: [
      {
        status_code: 20000,
        status_message: "Ok.",
        cost: 0.002,
        result: [
          {
            items: [
              { type: "maps_paid_item", rank_group: 1, rank_absolute: 1, title: "Ad", place_id: "ad" },
              { type: "maps_search", rank_group: 1, rank_absolute: 2, title: "Other", place_id: "x" },
              { type: "maps_search", rank_group: 3, rank_absolute: 4, title: "Me", place_id: "ChIJme" },
            ],
          },
        ],
      },
    ],
  };

  it("keeps organic maps results and the task cost", () => {
    const parsed = parseMapsResponse(ok);
    expect(parsed.cost).toBe(0.002);
    expect(parsed.items.map((i) => i.title)).toEqual(["Other", "Me"]);
    expect(parsed.items.find((i) => i.place_id === "ChIJme")?.rank_group).toBe(3);
  });

  it("throws on a failed task or an empty response", () => {
    expect(() => parseMapsResponse({ status_code: 40101, status_message: "Auth error.", tasks: [] })).toThrow(/40101/);
    expect(() => parseMapsResponse({ tasks: [{ status_code: 40501, status_message: "Invalid Field" }] })).toThrow(/40501/);
  });
});

describe("looksLikeBusinessName", () => {
  const name = "Jax Auto Lab & Repair Shop";
  it("flags the name and close variants", () => {
    expect(looksLikeBusinessName("Jax auto lab", name)).toBe(true);
    expect(looksLikeBusinessName("jax auto lab & repair shop", name)).toBe(true);
    expect(looksLikeBusinessName("Jax Auto Lab Jacksonville", name)).toBe(true);
  });
  it("lets service keywords through", () => {
    expect(looksLikeBusinessName("auto repair", name)).toBe(false);
    expect(looksLikeBusinessName("mechanic near me", name)).toBe(false);
    expect(looksLikeBusinessName("brake repair shop", name)).toBe(false);
    expect(looksLikeBusinessName("auto repair", null)).toBe(false);
  });
});

describe("zoomForRadius", () => {
  it("widens the viewport with the grid (lat 30)", () => {
    expect(zoomForRadius(1, 30)).toBe(15);
    expect(zoomForRadius(2, 30)).toBe(14);
    expect(zoomForRadius(5, 30)).toBe(13);
    expect(zoomForRadius(10, 30)).toBe(12);
    expect(zoomForRadius(25, 30)).toBe(11);
  });
  it("clamps to the allowed range", () => {
    expect(zoomForRadius(0.5, 30)).toBe(15);
    expect(zoomForRadius(100, 30)).toBe(11);
  });
});
