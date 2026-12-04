// ─── Analytics shared (pure) ─────────────────────────────────────
// Range math, period merging and marker impact for the hub Analytics page.
// No server-only imports and no date library: the router and the client both
// import this, and apps/hub/lib/analytics.test.ts covers it. Days are always
// "YYYY-MM-DD" strings in the reporting timezone.

export const RANGE_DAYS = { "7d": 7, "28d": 28, "90d": 90 } as const;
export type RangePreset = keyof typeof RANGE_DAYS;
export const MAX_CUSTOM_DAYS = 366;
/** Events Google records on its own; real conversions are everything else. */
export const AUTOMATIC_EVENTS = new Set(["page_view", "session_start", "first_visit", "user_engagement", "scroll"]);
/** Search Console data lands about three days late. */
export const GSC_LAG_DAYS = 3;

export type RangeInput = { range?: RangePreset; from?: string; to?: string };
export type ResolvedRange = {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  /** Length of each period, inclusive. */
  days: number;
};

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const toMs = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1);
};

export const isIsoDay = (value: string) =>
  ISO_DAY.test(value) && new Date(toMs(value)).toISOString().slice(0, 10) === value;

export const addDays = (day: string, n: number) =>
  new Date(toMs(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `a` to `b` (negative when b is earlier). */
export const dayDiff = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY_MS);

/** Every day from `from` to `to`, inclusive. */
/** Saturday or Sunday, for a "YYYY-MM-DD" day (calendar day, no timezone shift). */
export const isWeekend = (day: string) => {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
};

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const n = Math.min(dayDiff(from, to), 2 * MAX_CUSTOM_DAYS);
  for (let i = 0; i <= n; i++) out.push(addDays(from, i));
  return out;
}

/** The calendar day an instant falls on in `timeZone`. */
export function dayInZone(at: Date | number | string, timeZone: string): string {
  const date = at instanceof Date ? at : new Date(at);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    // Unknown zone name: fall back to the UTC day rather than throwing.
    return date.toISOString().slice(0, 10);
  }
}

/** Why a custom range is unusable, or null when it is fine. */
export function rangeError(input: RangeInput): string | null {
  if (!input.from && !input.to) return null;
  if (!input.from || !input.to) return "Pick both a start and an end date.";
  if (!isIsoDay(input.from) || !isIsoDay(input.to)) return "Dates must look like 2026-01-31.";
  if (dayDiff(input.from, input.to) < 0) return "The start date is after the end date.";
  if (dayDiff(input.from, input.to) + 1 > MAX_CUSTOM_DAYS) return `Pick at most ${MAX_CUSTOM_DAYS} days.`;
  return null;
}

/**
 * Concrete current + previous periods. Presets cover complete days only
 * (ending yesterday, or `lagDays` earlier); the previous period is the same
 * number of days right before. Throws on an invalid custom range.
 */
export function resolveRange(input: RangeInput, today: string, lagDays = 1): ResolvedRange {
  const error = rangeError(input);
  if (error) throw new Error(error);
  let from: string;
  let to: string;
  if (input.from && input.to) {
    from = input.from;
    to = input.to;
  } else {
    to = addDays(today, -lagDays);
    from = addDays(to, -(RANGE_DAYS[input.range ?? "28d"] - 1));
  }
  const days = dayDiff(from, to) + 1;
  const prevTo = addDays(from, -1);
  return { from, to, prevFrom: addDays(prevTo, -(days - 1)), prevTo, days };
}

/** Search Console periods: presets end `GSC_LAG_DAYS` before today (Pacific). */
export const gscRange = (input: RangeInput, todayPacific: string) =>
  resolveRange(input, todayPacific, GSC_LAG_DAYS);

/**
 * The GA4 `dateRanges` for an input. Presets use GA's relative dates so the
 * property's own timezone decides what "yesterday" is; index 0 is the current
 * period, index 1 the previous one.
 */
export function gaDateRanges(input: RangeInput, compare = true) {
  let current: { startDate: string; endDate: string };
  let previous: { startDate: string; endDate: string };
  if (input.from && input.to) {
    const r = resolveRange(input, input.to);
    current = { startDate: r.from, endDate: r.to };
    previous = { startDate: r.prevFrom, endDate: r.prevTo };
  } else {
    const n = RANGE_DAYS[input.range ?? "28d"];
    current = { startDate: `${n}daysAgo`, endDate: "yesterday" };
    previous = { startDate: `${2 * n}daysAgo`, endDate: `${n + 1}daysAgo` };
  }
  return {
    current,
    previous,
    /** One window covering both periods, for daily series. */
    span: { startDate: previous.startDate, endDate: current.endDate },
    ranges: compare ? [current, previous] : [current],
  };
}

// ─── Period merging ──────────────────────────────────────────────

export type GaRow = {
  dimensionValues?: { value?: string }[];
  metricValues?: { value?: string }[];
};

export type RangedRow = {
  /** The row's own dimensions joined (without GA's dateRange). */
  key: string;
  dims: string[];
  current: number[];
  previous: number[];
};

const toNumber = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Fold a two-dateRange GA response into one row per key. With two ranges GA
 * appends a `dateRange` dimension ("date_range_0" current, "date_range_1"
 * previous) after the requested ones; with one range it is absent and every
 * row is current. A key missing from one period reads 0 there. Sorted by the
 * first metric of the current period, busiest first.
 */
export function mergeRanges(rows: GaRow[] | undefined, dimCount: number, metricCount: number): RangedRow[] {
  const byKey = new Map<string, RangedRow>();
  for (const row of rows ?? []) {
    const values = row.dimensionValues ?? [];
    const dims = Array.from({ length: dimCount }, (_, i) => values[i]?.value ?? "");
    const key = dims.join("\u0000");
    let merged = byKey.get(key);
    if (!merged) {
      merged = {
        key,
        dims,
        current: new Array<number>(metricCount).fill(0),
        previous: new Array<number>(metricCount).fill(0),
      };
      byKey.set(key, merged);
    }
    const metrics = Array.from({ length: metricCount }, (_, i) => toNumber(row.metricValues?.[i]?.value));
    if (values[dimCount]?.value === "date_range_1") merged.previous = metrics;
    else merged.current = metrics;
  }
  return Array.from(byKey.values()).sort((a, b) => (b.current[0] ?? 0) - (a.current[0] ?? 0));
}

/** Percent change, or null when there is no previous value to compare with. */
export const pctChange = (current: number, previous: number) =>
  previous === 0 ? null : ((current - previous) / previous) * 100;

export type DayValue = { date: string; value: number };

/**
 * Line two periods up by day index (day 1 vs day 1) for an overlaid chart.
 * As long as the current period; a shorter previous period leaves nulls.
 */
export function alignByIndex(current: DayValue[], previous: DayValue[]) {
  return current.map((point, index) => ({
    index,
    date: point.date,
    current: point.value,
    previousDate: previous[index]?.date ?? null,
    previous: previous[index]?.value ?? null,
  }));
}

// ─── Change markers ──────────────────────────────────────────────

export type MarkerDeploy = {
  id: string;
  /** Epoch ms the change landed: the push to the live branch, or the deploy going live. */
  at: number;
  /** "git" = a commit on the default branch; "vercel" = a production deploy (sites without a GitHub repo). */
  source?: "git" | "vercel";
  commitMessage: string | null;
  commitSha: string | null;
  url: string | null;
};
export type MarkerNote = { id: string; date: string; title: string; detail: string };

export type MarkerItem =
  | {
      kind: "deploy";
      id: string;
      title: string;
      commitSha: string | null;
      url: string | null;
      at: number;
      source: "git" | "vercel";
    }
  | { kind: "note"; id: string; title: string; detail: string };

export type MarkerDay = { date: string; items: MarkerItem[] };

/**
 * One marker per day, oldest first. Deploy timestamps are UTC instants, so
 * they are placed on the day they happened in the reporting timezone; several
 * changes on one day collapse into a single marker.
 */
export function groupMarkersByDay(deploys: MarkerDeploy[], notes: MarkerNote[], timeZone: string): MarkerDay[] {
  const byDay = new Map<string, MarkerItem[]>();
  const push = (date: string, item: MarkerItem) => {
    const items = byDay.get(date);
    if (items) items.push(item);
    else byDay.set(date, [item]);
  };
  for (const note of notes) {
    push(note.date, { kind: "note", id: note.id, title: note.title, detail: note.detail });
  }
  for (const deploy of [...deploys].sort((a, b) => a.at - b.at)) {
    const title = (deploy.commitMessage ?? "").split("\n")[0]?.trim() || "Website update";
    push(dayInZone(deploy.at, timeZone), {
      kind: "deploy",
      id: deploy.id,
      title,
      commitSha: deploy.commitSha,
      url: deploy.url,
      at: deploy.at,
      source: deploy.source ?? "vercel",
    });
  }
  return Array.from(byDay.entries())
    .map(([date, items]) => ({ date, items }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export type MarkerImpact =
  | {
      status: "pending";
      /** First day a comparison is possible, or null when the days before the change are missing. */
      readyOn: string | null;
    }
  | {
      status: "ready";
      before: number;
      after: number;
      /** Days summed on each side. */
      days: number;
      /** null when `before` is 0: show the absolute change instead. */
      pct: number | null;
      /** Fewer than 7 days per side: weekday mix can skew it. */
      partialWeek: boolean;
      /** Another change sits inside one of the two windows. */
      overlaps: boolean;
    };

const MIN_IMPACT_DAYS = 3;

/**
 * Before vs after for one change: the same number of complete days on each
 * side of `day` (the day itself is skipped, it is half old site, half new).
 * 14 days when both sides have them, else 7, else whatever both sides have.
 * Under 3 days per side there is nothing honest to say yet. Only for counts
 * (sessions, events, clicks), never for rates.
 */
export function markerImpact(
  values: Record<string, number>,
  day: string,
  data: { from: string; to: string },
  otherDays: string[] = []
): MarkerImpact {
  const before = dayDiff(data.from, day);
  const after = dayDiff(day, data.to);
  const available = Math.min(before, after);
  const n = available >= 14 ? 14 : available >= 7 ? 7 : available;
  if (n < MIN_IMPACT_DAYS) {
    return { status: "pending", readyOn: before >= MIN_IMPACT_DAYS ? addDays(day, MIN_IMPACT_DAYS + 1) : null };
  }
  let sumBefore = 0;
  let sumAfter = 0;
  for (let i = 1; i <= n; i++) {
    sumBefore += values[addDays(day, -i)] ?? 0;
    sumAfter += values[addDays(day, i)] ?? 0;
  }
  return {
    status: "ready",
    before: sumBefore,
    after: sumAfter,
    days: n,
    pct: pctChange(sumAfter, sumBefore),
    partialWeek: n < 7,
    overlaps: otherDays.some((other) => other !== day && Math.abs(dayDiff(day, other)) <= n),
  };
}

// ─── Search Console ──────────────────────────────────────────────

export type GscSite = { siteUrl: string; permissionLevel: string };

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/**
 * The verified Search Console property that covers a website, or null. A
 * domain property ("sc-domain:acme.com") wins over URL-prefix ones because it
 * includes every protocol and subdomain; among prefixes https beats http.
 */
export function matchGscSite(websiteUrl: string | null | undefined, sites: GscSite[]): string | null {
  if (!websiteUrl) return null;
  let host: string;
  try {
    host = bareHost(new URL(/^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`).hostname);
  } catch {
    return null;
  }
  const usable = sites.filter((site) => site.permissionLevel !== "siteUnverifiedUser");

  const domains = usable
    .filter((site) => site.siteUrl.startsWith("sc-domain:"))
    .map((site) => ({ site, domain: site.siteUrl.slice("sc-domain:".length).toLowerCase() }))
    .filter(({ domain }) => host === domain || host.endsWith(`.${domain}`))
    .sort((a, b) => b.domain.length - a.domain.length);
  if (domains[0]) return domains[0].site.siteUrl;

  const prefixes = usable.filter((site) => {
    try {
      const url = new URL(site.siteUrl);
      return bareHost(url.hostname) === host && (url.pathname === "/" || url.pathname === "");
    } catch {
      return false;
    }
  });
  return (prefixes.find((site) => site.siteUrl.startsWith("https://")) ?? prefixes[0])?.siteUrl ?? null;
}

export type GscTotals = { clicks: number; impressions: number; ctr: number | null; position: number | null };

/**
 * Totals from daily rows: clicks and impressions add up, CTR is recomputed
 * and average position is weighted by impressions (a plain mean would let a
 * one-impression day count as much as a busy one).
 */
export function gscTotals(rows: { clicks: number; impressions: number; position: number }[]): GscTotals {
  let clicks = 0;
  let impressions = 0;
  let weighted = 0;
  for (const row of rows) {
    clicks += row.clicks;
    impressions += row.impressions;
    weighted += row.position * row.impressions;
  }
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : null,
    position: impressions ? weighted / impressions : null,
  };
}
