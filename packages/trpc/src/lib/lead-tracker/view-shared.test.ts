import { describe, expect, it } from "vitest";

import type { TrackedLead } from "./shared";
import {
  DEFAULT_LEAD_FILTERS,
  DEFAULT_LEAD_LAYOUT,
  filterLeads,
  moveLeadColumn,
  nextLeadSort,
  normalizeLeadLayout,
  parseLeadFilters,
  parseLeadSort,
  sortLeads,
} from "./view-shared";

const lead = (over: Partial<TrackedLead>): TrackedLead => ({
  placeId: over.name ?? "p",
  name: "Lead",
  category: "restaurant",
  primaryType: null,
  address: null,
  phone: null,
  lat: null,
  lng: null,
  distanceMiles: null,
  googleMapsUrl: null,
  rating: null,
  reviewCount: null,
  socialUrl: null,
  reviewLink: null,
  designReady: false,
  status: "new",
  notes: null,
  nfcCardsWrittenAt: null,
  claimedAt: null,
  firstSeenAt: null,
  updatedAt: null,
  ...over,
});

const leads = [
  lead({
    name: "Bunny's Donuts",
    status: "won",
    rating: 4.9,
    reviewCount: 200,
    phone: "(904) 274-2126",
  }),
  lead({
    name: "Ace Pest",
    category: "pest control",
    status: "hidden",
    rating: 4.5,
    reviewCount: 30,
  }),
  lead({
    name: "Cut Above",
    category: "barbershop",
    designReady: true,
    updatedAt: "2026-12-20T10:00:00Z",
    notes: "call back",
  }),
];
const names = (list: TrackedLead[]) => list.map((l) => l.name);

describe("filterLeads", () => {
  it("hides hidden leads by default", () => {
    expect(names(filterLeads(leads, DEFAULT_LEAD_FILTERS))).toEqual([
      "Bunny's Donuts",
      "Cut Above",
    ]);
  });

  it("combines filters with AND", () => {
    const out = filterLeads(leads, [
      { field: "status", op: "any_of", value: ["won", "hidden"] },
      { field: "rating", op: "gte", value: "4.8" },
    ]);
    expect(names(out)).toEqual(["Bunny's Donuts"]);
  });

  it("handles text, checkbox, empty and date filters", () => {
    expect(
      names(
        filterLeads(leads, [{ field: "name", op: "contains", value: "ace" }])
      )
    ).toEqual(["Ace Pest"]);
    expect(
      names(filterLeads(leads, [{ field: "designReady", op: "checked" }]))
    ).toEqual(["Cut Above"]);
    expect(
      names(filterLeads(leads, [{ field: "notes", op: "not_empty" }]))
    ).toEqual(["Cut Above"]);
    expect(
      names(
        filterLeads(leads, [
          { field: "updatedAt", op: "after", value: "2026-12-19" },
        ])
      )
    ).toEqual(["Cut Above"]);
    expect(
      filterLeads(leads, [
        { field: "updatedAt", op: "after", value: "2026-12-20" },
      ])
    ).toEqual([]);
  });

  it("ignores a filter nobody finished typing", () => {
    expect(
      filterLeads(leads, [{ field: "name", op: "contains", value: " " }])
    ).toHaveLength(3);
    expect(
      filterLeads(leads, [{ field: "status", op: "any_of", value: [] }])
    ).toHaveLength(3);
    expect(
      filterLeads(leads, [{ field: "rating", op: "gte", value: "" }])
    ).toHaveLength(3);
  });

  it("searches names, notes and phone digits", () => {
    expect(names(filterLeads(leads, [], "donut"))).toEqual(["Bunny's Donuts"]);
    expect(names(filterLeads(leads, [], "call back"))).toEqual(["Cut Above"]);
    expect(names(filterLeads(leads, [], "904274"))).toEqual(["Bunny's Donuts"]);
    expect(names(filterLeads(leads, [], "904-274"))).toEqual([
      "Bunny's Donuts",
    ]);
  });
});

describe("parseLeadFilters", () => {
  it("drops unknown fields and ops, and repairs values", () => {
    expect(
      parseLeadFilters([
        { field: "nope", op: "contains", value: "x" },
        { field: "name", op: "gte", value: "x" },
        { field: "status", op: "any_of", value: "won" },
        { field: "rating", op: "gte", value: 4 },
        { field: "designReady", op: "checked", value: "junk" },
      ])
    ).toEqual([
      { field: "status", op: "any_of", value: [] },
      { field: "rating", op: "gte", value: "" },
      { field: "designReady", op: "checked" },
    ]);
    expect(parseLeadFilters("x")).toBeNull();
  });
});

describe("sorting", () => {
  it("sorts both ways with empty values last", () => {
    expect(names(sortLeads(leads, { field: "rating", dir: "desc" }))).toEqual([
      "Bunny's Donuts",
      "Ace Pest",
      "Cut Above",
    ]);
    expect(names(sortLeads(leads, { field: "rating", dir: "asc" }))).toEqual([
      "Ace Pest",
      "Bunny's Donuts",
      "Cut Above",
    ]);
    expect(names(sortLeads(leads, { field: "name", dir: "asc" }))).toEqual([
      "Ace Pest",
      "Bunny's Donuts",
      "Cut Above",
    ]);
    expect(sortLeads(leads, null)).toBe(leads);
  });

  it("sorts status in pipeline order, not by letter", () => {
    expect(names(sortLeads(leads, { field: "status", dir: "asc" }))).toEqual([
      "Cut Above",
      "Bunny's Donuts",
      "Ace Pest",
    ]);
  });

  it("cycles asc, desc, off and reads the URL value", () => {
    expect(nextLeadSort(null, "name")).toEqual({ field: "name", dir: "asc" });
    expect(nextLeadSort({ field: "name", dir: "asc" }, "name")).toEqual({
      field: "name",
      dir: "desc",
    });
    expect(nextLeadSort({ field: "name", dir: "desc" }, "name")).toBeNull();
    expect(parseLeadSort("rating:desc")).toEqual({
      field: "rating",
      dir: "desc",
    });
    expect(parseLeadSort("nope:desc")).toBeNull();
    expect(parseLeadSort("rating:up")).toBeNull();
  });
});

describe("column layout", () => {
  it("falls back to the default and never hides Name", () => {
    expect(normalizeLeadLayout(null)).toEqual(DEFAULT_LEAD_LAYOUT);
    const layout = normalizeLeadLayout({
      order: ["status", "name", "gone"],
      hidden: ["name", "status", "gone"],
    });
    expect(layout.order.slice(0, 2)).toEqual(["status", "name"]);
    expect(layout.order).toHaveLength(DEFAULT_LEAD_LAYOUT.order.length);
    expect(layout.hidden).toContain("status");
    expect(layout.hidden).not.toContain("name");
    expect(layout.hidden).not.toContain("gone");
  });

  it("moves a column one step and stops at the ends", () => {
    const moved = moveLeadColumn(DEFAULT_LEAD_LAYOUT, "status", -1);
    expect(moved.order.slice(0, 2)).toEqual(["status", "name"]);
    expect(moveLeadColumn(DEFAULT_LEAD_LAYOUT, "name", -1)).toBe(
      DEFAULT_LEAD_LAYOUT
    );
  });
});
