// ─── Analytics → text for an AI (pure) ───────────────────────────
// The hub's "Export for AI" button: every report for one period, as Markdown
// an assistant can read top to bottom and turn into page-by-page advice.
// Client-safe (no server imports), covered by apps/hub/lib/analytics.test.ts.
// Unknown numbers are "n/a", never guessed; no em dashes anywhere.

import {
  AUTOMATIC_EVENTS,
  groupMarkersByDay,
  markerImpact,
  pctChange,
  type MarkerDeploy,
  type MarkerNote,
  type ResolvedRange,
} from "./analytics-shared";

type Pair = { current: number; previous: number };

export type AnalyticsExportData = {
  site: { name: string; websiteUrl: string | null };
  /** ISO timestamp the export was made. */
  generatedAt: string;
  range: ResolvedRange;
  timeZone: string;
  overview: {
    kpis: Record<
      | "activeUsers"
      | "newUsers"
      | "sessions"
      | "engagedSessions"
      | "engagementRate"
      | "bounceRate"
      | "screenPageViews"
      | "averageSessionDuration"
      | "keyEvents"
      | "sessionKeyEventRate",
      Pair
    >;
    daily: { date: string; activeUsers: number; sessions: number; keyEvents: number; screenPageViews: number }[];
  } | null;
  events: {
    events: { name: string; isKey: boolean; count: number; previous: number; users: number }[];
    byDay: { date: string; name: string; count: number }[];
  } | null;
  pages: {
    pages: { path: string; views: number; previousViews: number; users: number; engagementSeconds: number; keyEvents: number; previousKeyEvents: number }[];
    landingPages: { path: string; sessions: number; previousSessions: number; engagementRate: number; keyEvents: number; previousKeyEvents: number }[];
  } | null;
  sources: {
    channels: { channel: string; sessions: number; previous: number; keyEvents: number }[];
    sources: { source: string; sessions: number; previous: number; users: number; keyEvents: number }[];
    countries: { key: string; users: number; previous: number }[];
    devices: { key: string; users: number; previous: number }[];
    newVsReturning: { key: string; users: number; previous: number }[];
  } | null;
  /** null = Search Console not connected; "error" = connected but Google didn't answer. */
  search:
    | {
        siteUrl: string;
        range: ResolvedRange;
        totals: { current: SearchTotals; previous: SearchTotals };
        daily: { date: string; clicks: number; impressions: number; position: number | null }[];
        queries: SearchRow[];
        pages: SearchRow[];
      }
    | null
    | "error";
  markers: { deploys: MarkerDeploy[]; notes: MarkerNote[] } | null;
};
type SearchTotals = { clicks: number; impressions: number; ctr: number | null; position: number | null };
type SearchRow = {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  previousClicks: number;
  previousImpressions: number;
  previousPosition: number | null;
};

const NA = "n/a";
const int = (value: number) => Math.round(value).toLocaleString("en-US");
const rate = (value: number | null | undefined) => (value == null ? NA : `${(value * 100).toFixed(1)}%`);
const position = (value: number | null | undefined) => (value == null ? NA : value.toFixed(1));
const seconds = (value: number) => {
  const m = Math.floor(value / 60);
  const s = Math.round(value % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};
/** "+12.5%", or n/a when there was nothing before. */
const change = (current: number, previous: number | null | undefined) => {
  if (previous == null) return NA;
  const pct = pctChange(current, previous);
  if (pct === null) return current > 0 ? "new" : NA;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
};
const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ");

function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return "_No data in this period._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map((_, i) => (i === 0 ? "---" : "---:")).join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

const unavailable = "_Not available: Google didn't answer for this section._";

/** Every analytics report for the period as one Markdown document for an AI. */
export function analyticsForAi(data: AnalyticsExportData): string {
  const { range, overview, events, pages, sources, search, markers } = data;
  const out: string[] = [];
  const site = data.site.websiteUrl ? `${data.site.name} (${data.site.websiteUrl})` : data.site.name;

  out.push(
    `# Website analytics: ${data.site.name}`,
    "",
    `- Website: ${data.site.websiteUrl ?? NA}`,
    `- Period: ${range.from} to ${range.to} (${range.days} days)`,
    `- Compared with: ${range.prevFrom} to ${range.prevTo} (the ${range.days} days before)`,
    `- Timezone: ${data.timeZone}`,
    `- Exported: ${data.generatedAt}`,
    "",
    "## How to use this",
    "",
    `You are reviewing the website ${site} for a local business. The data below comes from Google Analytics 4${search && search !== "error" ? " and Google Search Console" : ""}.`,
    "\"Key events\" are the actions that matter to the business (calls, form sends, orders). Custom events are named by the site, for example phone_click or form_submit.",
    "\"Website changes\" lists what was published to the site and when, with the numbers before and after each change.",
    "",
    "Please:",
    "1. Summarize how the site did this period against the previous one, in plain words.",
    "2. Say which website changes look like they helped or hurt, and how sure you can be (small numbers are noisy).",
    "3. Go page by page through the landing pages and top pages: what is working, what is not, and specific changes to make.",
    "4. Point out where visitors come from and which sources bring customers (key events), and what to do more of.",
    "5. If search data is included: which searches to target, pages that rank but get few clicks, and new pages worth adding.",
    "6. End with a short, prioritized to-do list.",
    "",
    "Numbers are exact counts from Google. n/a means not available. Change % compares with the previous period."
  );

  // Summary
  out.push("", "## Summary");
  if (!overview) out.push("", unavailable);
  else {
    const k = overview.kpis;
    const row = (label: string, pair: Pair, fmt: (n: number) => string) => [
      label,
      fmt(pair.current),
      fmt(pair.previous),
      change(pair.current, pair.previous),
    ];
    out.push(
      "",
      table(
        ["Metric", "This period", "Previous period", "Change"],
        [
          row("Visitors", k.activeUsers, int),
          row("New visitors", k.newUsers, int),
          row("Sessions", k.sessions, int),
          row("Engaged sessions", k.engagedSessions, int),
          row("Page views", k.screenPageViews, int),
          row("Key events", k.keyEvents, int),
          row("Key event rate (per session)", k.sessionKeyEventRate, rate),
          row("Engagement rate", k.engagementRate, rate),
          row("Bounce rate (lower is better)", k.bounceRate, rate),
          row("Average session length", k.averageSessionDuration, seconds),
        ]
      )
    );
  }

  // Website changes
  out.push("", "## Website changes");
  if (!markers) out.push("", unavailable);
  else {
    const days = groupMarkersByDay(markers.deploys, markers.notes, data.timeZone).filter(
      (day) => day.date >= range.prevFrom && day.date <= range.to
    );
    if (days.length === 0) out.push("", "_No changes were published in these two periods._");
    const values = (pick: (day: NonNullable<AnalyticsExportData["overview"]>["daily"][number]) => number) =>
      Object.fromEntries((overview?.daily ?? []).map((day) => [day.date, pick(day)]));
    const sessions = values((day) => day.sessions);
    const keyEvents = values((day) => day.keyEvents);
    const window = { from: range.prevFrom, to: range.to };
    const all = days.map((day) => day.date);
    for (const day of days) {
      out.push("", `### ${day.date}${day.date < range.from ? " (previous period)" : ""}`, "");
      for (const item of day.items) {
        if (item.kind === "note") out.push(`- Note: ${item.title}${item.detail ? `. ${item.detail}` : ""}`);
        else out.push(`- Published: ${item.title}`);
      }
      if (!overview) continue;
      const impact = (label: string, series: Record<string, number>) => {
        const result = markerImpact(series, day.date, window, all);
        if (result.status === "pending") return `- ${label}: not enough days of data around this change yet.`;
        const notes = [
          result.partialWeek ? "less than a week each side, weekdays can skew it" : "",
          result.overlaps ? "another change is close by" : "",
        ].filter(Boolean);
        return `- ${label}: ${int(result.before)} in the ${result.days} days before, ${int(result.after)} in the ${result.days} days after (${change(result.after, result.before)})${notes.length ? `. Note: ${notes.join("; ")}` : ""}.`;
      };
      out.push(impact("Sessions", sessions), impact("Key events", keyEvents));
    }
  }

  // Day by day
  out.push("", "## Day by day");
  if (!overview) out.push("", unavailable);
  else {
    const custom = (events?.events ?? [])
      .filter((event) => !AUTOMATIC_EVENTS.has(event.name) && event.count > 0)
      .slice(0, 5)
      .map((event) => event.name);
    const counts = new Map((events?.byDay ?? []).map((row) => [`${row.name}|${row.date}`, row.count]));
    out.push(
      "",
      table(
        ["Date", "Visitors", "Sessions", "Page views", "Key events", ...custom],
        overview.daily
          .filter((day) => day.date >= range.from)
          .map((day) => [
            day.date,
            int(day.activeUsers),
            int(day.sessions),
            int(day.screenPageViews),
            int(day.keyEvents),
            ...custom.map((name) => int(counts.get(`${name}|${day.date}`) ?? 0)),
          ])
      )
    );
  }

  // Events
  out.push("", "## Events");
  if (!events) out.push("", unavailable);
  else {
    out.push(
      "",
      table(
        ["Event", "Key event", "Count", "Previous", "Change", "Users"],
        events.events.map((event) => [
          event.name,
          event.isKey ? "yes" : "no",
          int(event.count),
          int(event.previous),
          change(event.count, event.previous),
          int(event.users),
        ])
      )
    );
  }

  // Pages
  out.push("", "## Landing pages (where visits start)");
  if (!pages) out.push("", unavailable);
  else {
    out.push(
      "",
      table(
        ["Landing page", "Sessions", "Change", "Engagement rate", "Key events", "Key events change"],
        pages.landingPages.map((page) => [
          page.path || "(not set)",
          int(page.sessions),
          change(page.sessions, page.previousSessions),
          rate(page.engagementRate),
          int(page.keyEvents),
          change(page.keyEvents, page.previousKeyEvents),
        ])
      ),
      "",
      "## All pages",
      "",
      table(
        ["Page", "Views", "Change", "Visitors", "Time per visitor", "Key events", "Key events change"],
        pages.pages.map((page) => [
          page.path,
          int(page.views),
          change(page.views, page.previousViews),
          int(page.users),
          page.users ? seconds(page.engagementSeconds / page.users) : NA,
          int(page.keyEvents),
          change(page.keyEvents, page.previousKeyEvents),
        ])
      )
    );
  }

  // Sources
  out.push("", "## Where visitors come from");
  if (!sources) out.push("", unavailable);
  else {
    const users = (title: string, label: string, rows: { key: string; users: number; previous: number }[]) => [
      "",
      `### ${title}`,
      "",
      table([label, "Visitors", "Previous", "Change"], rows.map((row) => [row.key, int(row.users), int(row.previous), change(row.users, row.previous)])),
    ];
    out.push(
      "",
      "### Channels",
      "",
      table(
        ["Channel", "Sessions", "Previous", "Change", "Key events"],
        sources.channels.map((row) => [row.channel, int(row.sessions), int(row.previous), change(row.sessions, row.previous), int(row.keyEvents)])
      ),
      "",
      "### Sources",
      "",
      table(
        ["Source / medium", "Sessions", "Previous", "Change", "Visitors", "Key events"],
        sources.sources.map((row) => [row.source, int(row.sessions), int(row.previous), change(row.sessions, row.previous), int(row.users), int(row.keyEvents)])
      ),
      ...users("Devices", "Device", sources.devices),
      ...users("Countries", "Country", sources.countries),
      ...users("New and returning visitors", "Type", sources.newVsReturning)
    );
  }

  // Search
  if (search === "error") out.push("", "## Google Search", "", "_Not available: Search Console didn't answer._");
  else if (search) {
    const { current, previous } = search.totals;
    const rows = (list: SearchRow[]) =>
      list.map((row) => [
        row.key,
        int(row.clicks),
        change(row.clicks, row.previousClicks),
        int(row.impressions),
        rate(row.ctr),
        position(row.position),
        position(row.previousPosition),
      ]);
    const searchHeaders = (first: string) => [first, "Clicks", "Clicks change", "Impressions", "Click rate", "Position", "Previous position"];
    out.push(
      "",
      "## Google Search",
      "",
      `Search Console property ${search.siteUrl}, ${search.range.from} to ${search.range.to} (Pacific time, Google reports about three days late). Position: 1 is the top result, lower is better.`,
      "",
      table(
        ["Metric", "This period", "Previous period", "Change"],
        [
          ["Clicks", int(current.clicks), int(previous.clicks), change(current.clicks, previous.clicks)],
          ["Impressions", int(current.impressions), int(previous.impressions), change(current.impressions, previous.impressions)],
          ["Click rate", rate(current.ctr), rate(previous.ctr), NA],
          ["Average position", position(current.position), position(previous.position), NA],
        ]
      ),
      "",
      "### Searches people used",
      "",
      table(searchHeaders("Search"), rows(search.queries)),
      "",
      "### Pages shown in Google",
      "",
      table(searchHeaders("Page"), rows(search.pages)),
      "",
      "### Search by day",
      "",
      table(
        ["Date", "Clicks", "Impressions", "Position"],
        search.daily
          .filter((day) => day.date >= search.range.from)
          .map((day) => [day.date, int(day.clicks), int(day.impressions), position(day.position)])
      )
    );
  }

  return out.join("\n") + "\n";
}

/** "bunnys-donut-shop-analytics-2026-11-06-to-2026-12-03.md" */
export const exportFileName = (siteName: string, range: { from: string; to: string }) =>
  `${siteName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site"}-analytics-${range.from}-to-${range.to}.md`;
