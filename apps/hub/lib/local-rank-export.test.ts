import { describe, expect, it } from "vitest";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { exportFileName, scanToAiBrief, scanToCsv } from "./local-rank-export";

type Scan = RouterOutputs["localRank"]["getScan"];

const result = (rank: number, title: string) => ({ rank, title, placeId: title, cid: null, rating: 4.5, votes: 10 });

const scan: Scan = {
  id: "s1",
  keyword: "auto repair",
  status: "done",
  gridSize: 3,
  radiusMiles: 2,
  pointCount: 2,
  avgRank: 3,
  top3Pct: 50,
  top10Pct: 50,
  bestRank: 3,
  worstRank: 3,
  foundCount: 1,
  error: null,
  createdAt: "2026-11-30T20:00:00.000Z",
  finishedAt: "2026-11-30T20:01:00.000Z",
  placeId: "Me",
  centerLat: 30.3,
  centerLng: -81.5,
  fetchedCount: 2,
  points: [
    {
      id: "p1",
      row: 0,
      col: 0,
      lat: 30.31,
      lng: -81.51,
      rank: 3,
      fetched: true,
      error: null,
      topResults: [result(1, 'Joe\'s "Best" Auto, Inc.'), result(2, "Shop B"), result(3, "Me")],
    },
    { id: "p2", row: 0, col: 1, lat: 30.31, lng: -81.5, rank: null, fetched: true, error: null, topResults: [] },
  ],
  competitors: [{ key: "Shop B", title: "Shop B", placeId: "Shop B", top3Count: 1, appearances: 1, avgRank: 2 }],
};

describe("scanToCsv", () => {
  it("writes one row per point, quotes titles with commas or quotes, blank rank when not found", () => {
    const csv = scanToCsv(scan);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("row,col,lat,lng,rank,top1,top2,top3,top4,top5");
    expect(lines[1]).toBe('0,0,30.31,-81.51,3,"Joe\'s ""Best"" Auto, Inc.",Shop B,Me,,');
    expect(lines[2]).toBe("0,1,30.31,-81.5,,,,,,");
    expect(lines).toHaveLength(3);
  });
});

describe("scanToAiBrief", () => {
  it("starts with instructions, includes the numbers, competitors and the CSV", () => {
    const text = scanToAiBrief({
      meta: { businessName: "Jax Auto Lab", address: "8802 Corporate Square Ct", keyword: "auto repair", gridSize: 3, radiusMiles: 2 },
      scan,
      history: [
        { ...scan, id: "s1" },
        { ...scan, id: "s0", avgRank: 6, top3Pct: 0, finishedAt: "2026-11-20T20:01:00.000Z" },
      ],
    });
    expect(text.startsWith("You are a local SEO specialist.")).toBe(true);
    expect(text).toContain('"auto repair"');
    expect(text).toContain("Found at 1 of 2 points");
    expect(text).toContain("Top 3 share: 50%");
    expect(text).toContain("- Shop B: in the top 3 at 1 of 2 points, average rank 2");
    expect(text).toContain("- 2026-11-20: avg 6, top 3 0%");
    expect(text.endsWith("0,1,30.31,-81.5,,,,,,")).toBe(true);
  });

  it("says unknown instead of inventing numbers", () => {
    const text = scanToAiBrief({
      meta: { businessName: null, address: null, keyword: "x", gridSize: 3, radiusMiles: 2 },
      scan: { ...scan, avgRank: null, top3Pct: null, top10Pct: null, bestRank: null, worstRank: null, foundCount: 0, competitors: [] },
      history: [],
    });
    expect(text).toContain("Average rank (where found): unknown");
    expect(text).toContain("Best: unknown, Worst: unknown");
    expect(text).not.toContain("Trend (");
    expect(text).not.toContain("Who takes the top spots");
  });
});

describe("exportFileName", () => {
  it("slugs the keyword and dates the file", () => {
    expect(exportFileName("Steering & Suspension near me", "2026-11-30T20:01:00.000Z")).toBe(
      "local-rank-steering-suspension-near-me-2026-11-30.csv"
    );
    expect(exportFileName("!!!", "2026-11-30T20:01:00.000Z")).toBe("local-rank-scan-2026-11-30.csv");
  });
});
