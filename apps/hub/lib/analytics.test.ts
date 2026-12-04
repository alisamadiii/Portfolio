import { describe, expect, it } from "vitest";

import {
  addDays,
  alignByIndex,
  dayDiff,
  dayInZone,
  daysBetween,
  gaDateRanges,
  groupMarkersByDay,
  gscRange,
  isWeekend,
  gscTotals,
  markerImpact,
  matchGscSite,
  mergeRanges,
  pctChange,
  rangeError,
  resolveRange,
  type GaRow,
} from "@workspace/trpc/lib/analytics-shared";
import { analyticsForAi, exportFileName, type AnalyticsExportData } from "@workspace/trpc/lib/analytics-export";

describe("resolveRange", () => {
  it("presets cover complete days ending yesterday", () => {
    expect(resolveRange({ range: "7d" }, "2026-12-04")).toEqual({
      from: "2026-11-27",
      to: "2026-12-03",
      prevFrom: "2026-11-20",
      prevTo: "2026-11-26",
      days: 7,
    });
  });

  it("defaults to 28 days", () => {
    const r = resolveRange({}, "2026-12-04");
    expect(r.days).toBe(28);
    expect(r.from).toBe("2026-11-06");
  });

  it("custom range gets an equal-length previous period right before it", () => {
    expect(resolveRange({ from: "2026-12-01", to: "2026-12-03" }, "2026-12-04")).toEqual({
      from: "2026-12-01",
      to: "2026-12-03",
      prevFrom: "2026-11-28",
      prevTo: "2026-11-30",
      days: 3,
    });
  });

  it("a single custom day compares with the day before", () => {
    const r = resolveRange({ from: "2026-12-01", to: "2026-12-01" }, "2026-12-04");
    expect(r).toMatchObject({ prevFrom: "2026-11-30", prevTo: "2026-11-30", days: 1 });
  });

  it("crosses month and year boundaries", () => {
    const r = resolveRange({ range: "7d" }, "2027-01-03");
    expect(r).toMatchObject({ from: "2026-12-27", to: "2027-01-02", prevFrom: "2026-12-20" });
  });

  it("handles a leap day", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(dayDiff("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("rejects from after to", () => {
    expect(() => resolveRange({ from: "2026-12-03", to: "2026-12-01" }, "2026-12-04")).toThrow(/after the end/);
  });

  it("rejects more than 366 days and allows exactly 366", () => {
    expect(rangeError({ from: "2026-01-01", to: "2027-01-02" })).toMatch(/at most 366/);
    expect(rangeError({ from: "2026-01-01", to: "2027-01-01" })).toBeNull();
  });

  it("rejects half a custom range and impossible dates", () => {
    expect(rangeError({ from: "2026-12-01" })).toMatch(/both/);
    expect(rangeError({ from: "2026-02-30", to: "2026-03-01" })).toMatch(/look like/);
  });
});

describe("gscRange", () => {
  it("presets end three days back because Search Console lags", () => {
    expect(gscRange({ range: "7d" }, "2026-12-04")).toMatchObject({ from: "2026-11-25", to: "2026-12-01" });
  });

  it("custom ranges are used as given", () => {
    expect(gscRange({ from: "2026-11-01", to: "2026-11-10" }, "2026-12-04")).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-10",
    });
  });
});

describe("gaDateRanges", () => {
  it("presets use GA relative dates with a back-to-back previous period", () => {
    const r = gaDateRanges({ range: "7d" });
    expect(r.ranges).toEqual([
      { startDate: "7daysAgo", endDate: "yesterday" },
      { startDate: "14daysAgo", endDate: "8daysAgo" },
    ]);
    expect(r.span).toEqual({ startDate: "14daysAgo", endDate: "yesterday" });
  });

  it("compare off sends only the current period", () => {
    expect(gaDateRanges({ range: "28d" }, false).ranges).toHaveLength(1);
  });

  it("custom ranges are absolute", () => {
    expect(gaDateRanges({ from: "2026-12-01", to: "2026-12-03" }).ranges).toEqual([
      { startDate: "2026-12-01", endDate: "2026-12-03" },
      { startDate: "2026-11-28", endDate: "2026-11-30" },
    ]);
  });
});

const row = (dims: string[], metrics: number[]): GaRow => ({
  dimensionValues: dims.map((value) => ({ value })),
  metricValues: metrics.map((value) => ({ value: String(value) })),
});

describe("mergeRanges", () => {
  it("folds current and previous rows into one row per key", () => {
    const merged = mergeRanges(
      [row(["/", "date_range_0"], [10, 4]), row(["/", "date_range_1"], [6, 3]), row(["/menu", "date_range_0"], [20, 9])],
      1,
      2
    );
    expect(merged).toEqual([
      { key: "/menu", dims: ["/menu"], current: [20, 9], previous: [0, 0] },
      { key: "/", dims: ["/"], current: [10, 4], previous: [6, 3] },
    ]);
  });

  it("a key only in the previous period reads 0 now and sorts last", () => {
    const merged = mergeRanges([row(["/old", "date_range_1"], [50]), row(["/new", "date_range_0"], [1])], 1, 1);
    expect(merged.map((r) => r.key)).toEqual(["/new", "/old"]);
    expect(merged[1]).toMatchObject({ current: [0], previous: [50] });
  });

  it("totals row has no dimensions of its own", () => {
    const merged = mergeRanges([row(["date_range_0"], [100, 0.5]), row(["date_range_1"], [80, 0.4])], 0, 2);
    expect(merged).toEqual([{ key: "", dims: [], current: [100, 0.5], previous: [80, 0.4] }]);
  });

  it("a single date range has no dateRange dimension: everything is current", () => {
    expect(mergeRanges([row(["/"], [7])], 1, 1)).toEqual([{ key: "/", dims: ["/"], current: [7], previous: [0] }]);
  });

  it("missing or non-numeric metric values read 0", () => {
    const merged = mergeRanges([{ dimensionValues: [{ value: "/" }], metricValues: [{ value: "abc" }] }], 1, 2);
    expect(merged[0]?.current).toEqual([0, 0]);
  });

  it("two dimensions keep separate keys", () => {
    const merged = mergeRanges(
      [row(["call", "true", "date_range_0"], [3]), row(["call", "false", "date_range_0"], [1])],
      2,
      1
    );
    expect(merged).toHaveLength(2);
  });

  it("no rows gives an empty list", () => {
    expect(mergeRanges(undefined, 1, 1)).toEqual([]);
  });

  it("top N is cut after merging, by the current period", () => {
    const merged = mergeRanges(
      [row(["a", "date_range_1"], [99]), row(["b", "date_range_0"], [5]), row(["c", "date_range_0"], [9])],
      1,
      1
    ).slice(0, 2);
    expect(merged.map((r) => r.key)).toEqual(["c", "b"]);
  });
});

describe("pctChange", () => {
  it("is null with no previous value", () => {
    expect(pctChange(5, 0)).toBeNull();
  });
  it("computes growth and decline", () => {
    expect(pctChange(15, 10)).toBe(50);
    expect(pctChange(5, 10)).toBe(-50);
  });
});

describe("alignByIndex", () => {
  it("pairs day 1 with day 1", () => {
    expect(
      alignByIndex(
        [{ date: "2026-12-01", value: 4 }, { date: "2026-12-02", value: 6 }],
        [{ date: "2026-11-29", value: 1 }, { date: "2026-11-30", value: 2 }]
      )
    ).toEqual([
      { index: 0, date: "2026-12-01", current: 4, previousDate: "2026-11-29", previous: 1 },
      { index: 1, date: "2026-12-02", current: 6, previousDate: "2026-11-30", previous: 2 },
    ]);
  });

  it("a shorter previous period leaves nulls, a longer one is cut", () => {
    const short = alignByIndex([{ date: "a", value: 1 }, { date: "b", value: 2 }], [{ date: "x", value: 9 }]);
    expect(short[1]).toMatchObject({ previous: null, previousDate: null });
    const long = alignByIndex([{ date: "a", value: 1 }], [{ date: "x", value: 9 }, { date: "y", value: 8 }]);
    expect(long).toHaveLength(1);
  });
});

/** 1 per day before the change, `after` per day from the change on. */
const stepSeries = (from: string, to: string, change: string, after: number) =>
  Object.fromEntries(daysBetween(from, to).map((d) => [d, d >= change ? after : 1]));

describe("markerImpact", () => {
  const data = { from: "2026-11-01", to: "2026-11-30" };

  it("uses 14 days per side when both sides have them", () => {
    const impact = markerImpact(stepSeries(data.from, data.to, "2026-11-15", 2), "2026-11-15", data);
    expect(impact).toEqual({
      status: "ready",
      before: 14,
      after: 28,
      days: 14,
      pct: 100,
      partialWeek: false,
      overlaps: false,
    });
  });

  it("falls back to 7 days when one side is shorter than 14", () => {
    const impact = markerImpact(stepSeries(data.from, data.to, "2026-11-10", 3), "2026-11-10", data);
    expect(impact).toMatchObject({ status: "ready", days: 7, before: 7, after: 21, partialWeek: false });
  });

  it("uses what both sides have under a week and flags it", () => {
    const impact = markerImpact(stepSeries(data.from, data.to, "2026-11-26", 2), "2026-11-26", data);
    expect(impact).toMatchObject({ status: "ready", days: 4, before: 4, after: 8, partialWeek: true });
  });

  it("the change day itself is excluded", () => {
    const values = stepSeries(data.from, data.to, "2026-11-15", 1);
    values["2026-11-15"] = 1000;
    expect(markerImpact(values, "2026-11-15", data)).toMatchObject({ before: 14, after: 14, pct: 0 });
  });

  it("is pending until three complete days have passed", () => {
    expect(markerImpact({}, "2026-11-29", data)).toEqual({ status: "pending", readyOn: "2026-12-03" });
  });

  it("is pending on the last day of the data", () => {
    expect(markerImpact({}, "2026-11-30", data)).toMatchObject({ status: "pending" });
  });

  it("is pending with no ready date when the days before are missing", () => {
    expect(markerImpact({}, "2026-11-01", data)).toEqual({ status: "pending", readyOn: null });
  });

  it("before = 0 gives no percentage", () => {
    const values = Object.fromEntries(daysBetween("2026-11-16", "2026-11-30").map((d) => [d, 2]));
    expect(markerImpact(values, "2026-11-15", data)).toMatchObject({ before: 0, after: 28, pct: null });
  });

  it("missing days count as zero", () => {
    expect(markerImpact({}, "2026-11-15", data)).toMatchObject({ before: 0, after: 0, pct: null });
  });

  it("flags another change inside either window, ignoring itself", () => {
    const values = stepSeries(data.from, data.to, "2026-11-15", 1);
    expect(markerImpact(values, "2026-11-15", data, ["2026-11-15", "2026-11-20"])).toMatchObject({ overlaps: true });
    expect(markerImpact(values, "2026-11-15", data, ["2026-11-15"])).toMatchObject({ overlaps: false });
    expect(markerImpact(values, "2026-11-10", data, ["2026-11-25"])).toMatchObject({ overlaps: false });
  });
});

describe("groupMarkersByDay", () => {
  const deploy = (id: string, iso: string, commitMessage: string | null = "Update menu") => ({
    id,
    at: Date.parse(iso),
    commitMessage,
    commitSha: "abc1234",
    url: null,
  });

  it("puts a late-evening deploy on the local day, not the UTC day", () => {
    // 03:30 UTC on Dec 2 is 22:30 on Dec 1 in New York.
    const days = groupMarkersByDay([deploy("d1", "2026-12-02T03:30:00Z")], [], "America/New_York");
    expect(days.map((d) => d.date)).toEqual(["2026-12-01"]);
  });

  it("collapses same-day deploys and notes into one marker, oldest day first", () => {
    const days = groupMarkersByDay(
      [deploy("d2", "2026-12-03T18:00:00Z"), deploy("d1", "2026-12-03T15:00:00Z"), deploy("d0", "2026-11-20T15:00:00Z")],
      [{ id: "n1", date: "2026-12-03", title: "New call button", detail: "" }],
      "America/New_York"
    );
    expect(days.map((d) => d.date)).toEqual(["2026-11-20", "2026-12-03"]);
    expect(days[1]?.items.map((i) => i.id)).toEqual(["n1", "d1", "d2"]);
  });

  it("uses the first commit line, or a plain label without one", () => {
    const days = groupMarkersByDay(
      [deploy("d1", "2026-12-03T15:00:00Z", "feat: hero\n\nlong body"), deploy("d2", "2026-12-04T15:00:00Z", null)],
      [],
      "UTC"
    );
    expect(days.map((d) => d.items[0]?.title)).toEqual(["feat: hero", "Website update"]);
  });

  it("an unknown timezone falls back to the UTC day", () => {
    expect(dayInZone(Date.parse("2026-12-02T03:30:00Z"), "Not/AZone")).toBe("2026-12-02");
  });
});

describe("matchGscSite", () => {
  const owner = (siteUrl: string, permissionLevel = "siteOwner") => ({ siteUrl, permissionLevel });

  it("prefers the domain property", () => {
    expect(matchGscSite("https://www.acme.com", [owner("https://www.acme.com/"), owner("sc-domain:acme.com")])).toBe(
      "sc-domain:acme.com"
    );
  });

  it("a domain property covers subdomains", () => {
    expect(matchGscSite("https://shop.acme.com/", [owner("sc-domain:acme.com")])).toBe("sc-domain:acme.com");
  });

  it("does not match a different domain that only ends the same", () => {
    expect(matchGscSite("https://notacme.com", [owner("sc-domain:acme.com")])).toBeNull();
  });

  it("matches a URL-prefix property ignoring www, preferring https", () => {
    expect(matchGscSite("https://acme.com", [owner("http://www.acme.com/"), owner("https://www.acme.com/")])).toBe(
      "https://www.acme.com/"
    );
    expect(matchGscSite("acme.com", [owner("http://acme.com/")])).toBe("http://acme.com/");
  });

  it("a URL-prefix property for another subdomain or a subfolder does not match", () => {
    expect(matchGscSite("https://acme.com", [owner("https://blog.acme.com/"), owner("https://acme.com/shop/")])).toBeNull();
  });

  it("skips unverified properties", () => {
    expect(matchGscSite("https://acme.com", [owner("sc-domain:acme.com", "siteUnverifiedUser")])).toBeNull();
  });

  it("returns null without a website or a match", () => {
    expect(matchGscSite(null, [owner("sc-domain:acme.com")])).toBeNull();
    expect(matchGscSite("https://acme.com", [])).toBeNull();
  });
});

describe("gscTotals", () => {
  it("sums clicks and impressions and weights position by impressions", () => {
    expect(
      gscTotals([
        { clicks: 1, impressions: 100, position: 10 },
        { clicks: 4, impressions: 300, position: 2 },
      ])
    ).toEqual({ clicks: 5, impressions: 400, ctr: 0.0125, position: 4 });
  });

  it("no impressions means unknown CTR and position", () => {
    expect(gscTotals([])).toEqual({ clicks: 0, impressions: 0, ctr: null, position: null });
  });
});

describe("daysBetween", () => {
  it("is inclusive on both ends", () => {
    expect(daysBetween("2026-11-29", "2026-12-01")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });
  it("is empty when the end is before the start", () => {
    expect(daysBetween("2026-12-02", "2026-12-01")).toEqual([]);
  });
});

describe("groupMarkersByDay with git commits", () => {
  const commit = (id: string, iso: string) => ({
    id,
    at: Date.parse(iso),
    source: "git" as const,
    commitMessage: `feat: ${id}\n\nbody`,
    commitSha: id,
    url: `https://github.com/o/r/commit/${id}`,
  });
  it("puts each commit on the day it was pushed, not one deploy day", () => {
    const days = groupMarkersByDay(
      [commit("a", "2026-11-28T15:00:00Z"), commit("b", "2026-11-30T15:00:00Z"), commit("c", "2026-11-30T18:00:00Z")],
      [],
      "America/New_York"
    );
    expect(days.map((d) => [d.date, d.items.length])).toEqual([
      ["2026-11-28", 1],
      ["2026-11-30", 2],
    ]);
  });
  it("keeps the source and uses the first line of the message", () => {
    const [day] = groupMarkersByDay([commit("a", "2026-11-28T15:00:00Z")], [], "UTC");
    expect(day!.items[0]).toMatchObject({ kind: "deploy", source: "git", title: "feat: a" });
  });
  it("treats deploys without a source as vercel", () => {
    const [day] = groupMarkersByDay(
      [{ id: "d", at: Date.parse("2026-11-28T15:00:00Z"), commitMessage: null, commitSha: null, url: null }],
      [],
      "UTC"
    );
    expect(day!.items[0]).toMatchObject({ source: "vercel", title: "Website update" });
  });
});

describe("analyticsForAi", () => {
  const range = { from: "2026-11-15", to: "2026-11-28", prevFrom: "2026-11-01", prevTo: "2026-11-14", days: 14 };
  const pair = (current: number, previous: number) => ({ current, previous });
  const base = (): AnalyticsExportData => ({
    site: { name: "Bunny's Donut Shop", websiteUrl: "https://www.bunnysdonutshop.com" },
    generatedAt: "2026-12-04T12:00:00.000Z",
    range,
    timeZone: "America/New_York",
    overview: {
      kpis: {
        activeUsers: pair(120, 100),
        newUsers: pair(90, 80),
        sessions: pair(150, 0),
        engagedSessions: pair(80, 70),
        engagementRate: pair(0.53, 0.5),
        bounceRate: pair(0.47, 0.5),
        screenPageViews: pair(400, 380),
        averageSessionDuration: pair(75, 60),
        keyEvents: pair(12, 8),
        sessionKeyEventRate: pair(0.08, 0.06),
      },
      daily: daysBetween(range.prevFrom, range.to).map((date) => ({
        date,
        activeUsers: 5,
        sessions: date < "2026-11-08" ? 4 : 8,
        keyEvents: 1,
        screenPageViews: 20,
      })),
    },
    events: {
      events: [
        { name: "page_view", isKey: false, count: 400, previous: 380, users: 120 },
        { name: "phone_click", isKey: true, count: 9, previous: 3, users: 8 },
      ],
      byDay: [{ date: "2026-11-20", name: "phone_click", count: 4 }],
    },
    pages: {
      pages: [{ path: "/menu|specials", views: 50, previousViews: 40, users: 30, engagementSeconds: 900, keyEvents: 2, previousKeyEvents: 1 }],
      landingPages: [{ path: "", sessions: 20, previousSessions: 0, engagementRate: 0.6, keyEvents: 3, previousKeyEvents: 0 }],
    },
    sources: {
      channels: [{ channel: "Organic Search", sessions: 70, previous: 60, keyEvents: 5 }],
      sources: [{ source: "google / organic", sessions: 70, previous: 60, users: 50, keyEvents: 5 }],
      countries: [{ key: "United States", users: 110, previous: 95 }],
      devices: [{ key: "mobile", users: 80, previous: 70 }],
      newVsReturning: [{ key: "new", users: 90, previous: 80 }],
    },
    search: null,
    markers: {
      deploys: [
        { id: "a", at: Date.parse("2026-11-08T15:00:00Z"), source: "git", commitMessage: "feat: new menu page", commitSha: "a", url: null },
        { id: "b", at: Date.parse("2026-11-27T15:00:00Z"), source: "git", commitMessage: "fix: phone link", commitSha: "b", url: null },
      ],
      notes: [],
    },
  });

  it("has every section, in reading order", () => {
    const md = analyticsForAi(base());
    const order = ["## How to use this", "## Summary", "## Website changes", "## Day by day", "## Events", "## Landing pages", "## All pages", "## Where visitors come from"];
    const at = order.map((h) => md.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("never contains an em dash", () => {
    expect(analyticsForAi(base())).not.toContain("\u2014");
  });
  it("leaves the search section out when Search Console isn't connected", () => {
    expect(analyticsForAi(base())).not.toContain("## Google Search");
  });
  it("says search is unavailable when Google didn't answer", () => {
    expect(analyticsForAi({ ...base(), search: "error" })).toContain("Search Console didn't answer");
  });
  it("shows 'new' when there was nothing before, not a made-up percentage", () => {
    expect(analyticsForAi(base())).toMatch(/\| Sessions \| 150 \| 0 \| new \|/);
  });
  it("gives before and after numbers for a change with enough days", () => {
    expect(analyticsForAi(base())).toContain("- Sessions: 28 in the 7 days before, 56 in the 7 days after (+100.0%)");
  });
  it("says a recent change has not enough data yet", () => {
    expect(analyticsForAi(base())).toContain("- Sessions: not enough days of data around this change yet.");
  });
  it("adds custom event columns to the day table, skipping Google's own events", () => {
    const md = analyticsForAi(base());
    expect(md).toContain("| Date | Visitors | Sessions | Page views | Key events | phone_click |");
    expect(md).toContain("| 2026-11-20 | 5 | 8 | 20 | 1 | 4 |");
  });
  it("escapes pipes and names blank landing pages", () => {
    const md = analyticsForAi(base());
    expect(md).toContain("/menu\\|specials");
    expect(md).toContain("| (not set) |");
  });
  it("marks a section unavailable instead of failing", () => {
    expect(analyticsForAi({ ...base(), pages: null })).toContain("Not available: Google didn't answer");
  });
  it("builds a safe file name", () => {
    expect(exportFileName("Bunny's Donut Shop", range)).toBe("bunny-s-donut-shop-analytics-2026-11-15-to-2026-11-28.md");
  });
});

describe("isWeekend", () => {
  it("is true for Saturday and Sunday only", () => {
    // 2026-11-28 is a Saturday.
    expect(daysBetween("2026-11-27", "2026-11-30").map(isWeekend)).toEqual([false, true, true, false]);
  });
  it("reads the calendar day, whatever the machine's timezone", () => {
    expect(isWeekend("2026-11-29")).toBe(true);
    expect(isWeekend("2026-12-04")).toBe(false);
  });
});
