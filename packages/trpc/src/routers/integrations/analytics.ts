import "server-only";

import { requireFeature } from "@workspace/trpc/lib/payment/entitlements";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubAnalyticsNote, hubProject } from "@workspace/drizzle/schema";

import { cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../../init";
import {
  addDays,
  dayInZone,
  daysBetween,
  gaDateRanges,
  isIsoDay,
  mergeRanges,
  rangeError,
  resolveRange,
  type DayValue,
  type MarkerDeploy,
  type RangeInput,
  type ResolvedRange,
} from "../../lib/analytics-shared";
import {
  batch,
  isoDate,
  listGa4Properties,
  listWebMeasurementIds,
  num,
  RECONNECT,
  runGa4Report,
  type GaRequest,
  type RunReportResp,
} from "../../lib/ga4";
import { analyticsForAi, exportFileName } from "../../lib/analytics-export";
import { isAdminUser } from "../../lib/authz-shared";
import { ensureGaProperty } from "../../lib/ga-provision";
import { backupRepoAccess } from "../../lib/github-backup";
import { listBranchCommits, repoPath } from "../../lib/github-commits";
import { agencyGaEmail, getAgencyGoogleToken, isAgencyGoogleConfigured } from "../../lib/google-agency";
import { inspectSite } from "../../lib/inspect";
import { gscSiteUrlFor } from "../../lib/search-console";
import { listDeployments } from "../../lib/vercel";
import { linkedProject } from "../vercel";
import { connectSearchConsole, searchPerformanceForExport } from "./search-console";

// ─── Router ──────────────────────────────────────────────────────
// Every project reports on a GA4 property the agency Google account can read:
// the one lib/ga-provision created for it at creation time, or one an admin
// linked (a client's own property shared with the agency). Every call runs on
// the agency refresh token, so nobody links Google.

async function resolveProject(projectId: string) {
  const [row] = await db
    .select({
      gaPropertyId: hubProject.gaPropertyId,
      gaMeasurementId: hubProject.gaMeasurementId,
      gscSiteUrl: hubProject.gscSiteUrl,
      websiteUrl: hubProject.websiteUrl,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  }
  return row;
}

// Linking / switching a property is the agency's job: the picker lists every
// property the agency account can see, which clients must never browse.
const gaAdminProcedure = cmsProcedure.use(({ ctx, next }) => {
  if (!isAdminUser(ctx.user)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Analytics is linked by the agency. Contact us to link a property." });
  }
  return next();
});

const ownerRepoWhere = (projectId: string) => eq(hubProject.id, projectId);

const RANGES = { "7d": 7, "28d": 28, "90d": 90 } as const;

// ─── Reports with a previous period ──────────────────────────────
// Every query below sends two dateRanges (current + the equal-length period
// right before) and one batch per procedure, so a tab costs one Google call.

const isoDay = z.string().refine(isIsoDay, "Dates must look like 2026-01-31.");
const rangeInput = z.object({
  range: z.enum(["7d", "28d", "90d"]).optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
});
const eventName = z.string().min(1).max(100);

const gaRanges = (input: RangeInput) => {
  const error = rangeError(input);
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  return gaDateRanges(input);
};

type GaAccess = { token: string; propertyId: string };

/** Feature gate + the agency token + the project's property. */
async function gaAccess(ctx: { user: Parameters<typeof requireFeature>[0]; projectId: string }) {
  await requireFeature(ctx.user, ctx.projectId, "analytics");
  const project = await resolveProject(ctx.projectId);
  if (!project.gaPropertyId) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No Analytics property is linked to this site yet." });
  }
  const token = await getAgencyGoogleToken();
  return { token, propertyId: project.gaPropertyId };
}

/** Concrete days for an input, in the property's timezone (read off the response). */
const resolved = (input: RangeInput, reports: RunReportResp[]) => {
  const timeZone = reports.find((r) => r.metadata?.timeZone)?.metadata?.timeZone ?? "UTC";
  return { timeZone, range: resolveRange(input, dayInZone(new Date(), timeZone)) };
};

const byDate = { orderBys: [{ dimension: { dimensionName: "date" } }] };
const desc = (metricName: string) => ({ orderBys: [{ metric: { metricName }, desc: true }] });
const names = (list: readonly string[]) => list.map((name) => ({ name }));

/** A `date`-first report as one value per day from `from` to `to`, gaps as 0. */
const dailySeries = (report: RunReportResp, from: string, to: string, metricIndex = 0): DayValue[] => {
  const values = new Map<string, number>();
  for (const row of report.rows ?? []) {
    values.set(isoDate(row.dimensionValues?.[0]?.value ?? ""), num(row.metricValues?.[metricIndex]?.value));
  }
  return daysBetween(from, to).map((date) => ({ date, value: values.get(date) ?? 0 }));
};

const KPI_METRICS = [
  "activeUsers",
  "newUsers",
  "sessions",
  "engagedSessions",
  "engagementRate",
  "bounceRate",
  "screenPageViews",
  "averageSessionDuration",
  "keyEvents",
  "sessionKeyEventRate",
] as const;
type KpiMetric = (typeof KPI_METRICS)[number];

const DAILY_METRICS = ["activeUsers", "sessions", "keyEvents", "screenPageViews"] as const;

// What an event can be split by → the GA4 dimension. A whitelist: the client
// never names a GA dimension itself.
const BREAKDOWNS = {
  page: "pagePath",
  landingPage: "landingPage",
  channel: "sessionDefaultChannelGroup",
  source: "sessionSourceMedium",
  device: "deviceCategory",
  country: "country",
} as const;
const breakdownBy = z.enum(["page", "landingPage", "channel", "source", "device", "country"]);

const eventFilter = (event: string) => ({
  filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: event } },
});

// ─── Loaders (shared by the tab procedures and the AI export) ──────

/** Headline numbers vs the previous period, the daily lines, top pages and channels. */
async function loadOverview({ token, propertyId }: GaAccess, input: RangeInput) {
  const r = gaRanges(input);
  const reports = await batch(token, propertyId, [
    { dateRanges: r.ranges, metrics: names(KPI_METRICS) },
    { dateRanges: [r.span], dimensions: names(["date"]), metrics: names(DAILY_METRICS), ...byDate, limit: 1000 },
    { dateRanges: r.ranges, dimensions: names(["pagePath"]), metrics: names(["screenPageViews"]), ...desc("screenPageViews"), limit: 20 },
    { dateRanges: r.ranges, dimensions: names(["sessionDefaultChannelGroup"]), metrics: names(["sessions"]), ...desc("sessions"), limit: 16 },
  ]);
  const [totals, daily, pages, channels] = reports as [RunReportResp, RunReportResp, RunReportResp, RunReportResp];
  const { timeZone, range } = resolved(input, reports);

  const total = mergeRanges(totals.rows, 0, KPI_METRICS.length)[0];
  const kpis = Object.fromEntries(
    KPI_METRICS.map((metric, i) => [metric, { current: total?.current[i] ?? 0, previous: total?.previous[i] ?? 0 }])
  ) as Record<KpiMetric, { current: number; previous: number }>;

  const perMetric = DAILY_METRICS.map((_, i) => dailySeries(daily, range.prevFrom, range.to, i));
  return {
    range,
    timeZone,
    kpis,
    /** Both periods back to back (prevFrom..to); the client splits at `range.from`. */
    daily: daysBetween(range.prevFrom, range.to).map((date, d) => ({
      date,
      activeUsers: perMetric[0]![d]!.value,
      sessions: perMetric[1]![d]!.value,
      keyEvents: perMetric[2]![d]!.value,
      screenPageViews: perMetric[3]![d]!.value,
    })),
    topPages: mergeRanges(pages.rows, 1, 1)
      .slice(0, 10)
      .map((row) => ({ path: row.dims[0]!, views: row.current[0]!, previous: row.previous[0]! })),
    channels: mergeRanges(channels.rows, 1, 1)
      .slice(0, 8)
      .map((row) => ({ channel: row.dims[0]!, sessions: row.current[0]!, previous: row.previous[0]! })),
  };
}

/** Every event with its previous-period count, plus counts per event per day. */
async function loadEvents({ token, propertyId }: GaAccess, input: RangeInput) {
  const r = gaRanges(input);
  const reports = await batch(token, propertyId, [
    {
      dateRanges: r.ranges,
      dimensions: names(["eventName", "isKeyEvent"]),
      metrics: names(["eventCount", "totalUsers"]),
      ...desc("eventCount"),
      limit: 500,
    },
    {
      dateRanges: [r.span],
      dimensions: names(["date", "eventName"]),
      metrics: names(["eventCount"]),
      ...byDate,
      limit: 50000,
    },
  ]);
  const [list, perDay] = reports as [RunReportResp, RunReportResp];
  const { timeZone, range } = resolved(input, reports);

  // An event flagged as a key event partway through a period comes back as
  // two rows (isKeyEvent true and false): fold them into one.
  const events = new Map<string, { name: string; isKey: boolean; count: number; previous: number; users: number }>();
  for (const row of mergeRanges(list.rows, 2, 2)) {
    const name = row.dims[0]!;
    const entry = events.get(name) ?? { name, isKey: false, count: 0, previous: 0, users: 0 };
    entry.isKey ||= row.dims[1] === "true";
    entry.count += row.current[0]!;
    entry.previous += row.previous[0]!;
    entry.users = Math.max(entry.users, row.current[1]!);
    events.set(name, entry);
  }
  return {
    range,
    timeZone,
    events: Array.from(events.values()).sort((a, b) => b.count - a.count),
    /** Sparse (days with zero are absent), covering prevFrom..to. */
    byDay: (perDay.rows ?? []).map((row) => ({
      date: isoDate(row.dimensionValues?.[0]?.value ?? ""),
      name: row.dimensionValues?.[1]?.value ?? "",
      count: num(row.metricValues?.[0]?.value),
    })),
  };
}

/** Pages people view and pages they land on, with key events per page. */
async function loadPages({ token, propertyId }: GaAccess, input: RangeInput) {
  const r = gaRanges(input);
  const reports = await batch(token, propertyId, [
    {
      dateRanges: r.ranges,
      dimensions: names(["pagePath"]),
      metrics: names(["screenPageViews", "activeUsers", "userEngagementDuration", "keyEvents"]),
      ...desc("screenPageViews"),
      limit: 200,
    },
    {
      dateRanges: r.ranges,
      dimensions: names(["landingPage"]),
      metrics: names(["sessions", "engagementRate", "keyEvents"]),
      ...desc("sessions"),
      limit: 100,
    },
  ]);
  const [pages, landing] = reports as [RunReportResp, RunReportResp];
  const { timeZone, range } = resolved(input, reports);
  return {
    range,
    timeZone,
    pages: mergeRanges(pages.rows, 1, 4)
      .slice(0, 100)
      .map((row) => ({
        path: row.dims[0]!,
        views: row.current[0]!,
        previousViews: row.previous[0]!,
        users: row.current[1]!,
        /** Total engaged seconds across all users; divide by `users` for the average. */
        engagementSeconds: row.current[2]!,
        keyEvents: row.current[3]!,
        previousKeyEvents: row.previous[3]!,
      })),
    landingPages: mergeRanges(landing.rows, 1, 3)
      .slice(0, 50)
      .map((row) => ({
        path: row.dims[0]!,
        sessions: row.current[0]!,
        previousSessions: row.previous[0]!,
        /** 0..1 */
        engagementRate: row.current[1]!,
        keyEvents: row.current[2]!,
        previousKeyEvents: row.previous[2]!,
      })),
  };
}

/** Channels, source / medium, countries, devices, new vs returning. */
async function loadSources({ token, propertyId }: GaAccess, input: RangeInput) {
  const r = gaRanges(input);
  const reports = await batch(token, propertyId, [
    { dateRanges: r.ranges, dimensions: names(["sessionDefaultChannelGroup"]), metrics: names(["sessions", "keyEvents"]), ...desc("sessions"), limit: 24 },
    { dateRanges: r.ranges, dimensions: names(["sessionSourceMedium"]), metrics: names(["sessions", "activeUsers", "keyEvents"]), ...desc("sessions"), limit: 50 },
    { dateRanges: r.ranges, dimensions: names(["country"]), metrics: names(["activeUsers"]), ...desc("activeUsers"), limit: 30 },
    { dateRanges: r.ranges, dimensions: names(["deviceCategory"]), metrics: names(["activeUsers"]), ...desc("activeUsers") },
    { dateRanges: r.ranges, dimensions: names(["newVsReturning"]), metrics: names(["activeUsers"]), ...desc("activeUsers") },
  ]);
  const [channels, sources, countries, devices, newVsReturning] = reports as [
    RunReportResp,
    RunReportResp,
    RunReportResp,
    RunReportResp,
    RunReportResp,
  ];
  const { timeZone, range } = resolved(input, reports);
  const users = (report: RunReportResp, limit: number) =>
    mergeRanges(report.rows, 1, 1)
      .slice(0, limit)
      .map((row) => ({ key: row.dims[0]!, users: row.current[0]!, previous: row.previous[0]! }));
  return {
    range,
    timeZone,
    channels: mergeRanges(channels.rows, 1, 2)
      .slice(0, 12)
      .map((row) => ({ channel: row.dims[0]!, sessions: row.current[0]!, previous: row.previous[0]!, keyEvents: row.current[1]! })),
    sources: mergeRanges(sources.rows, 1, 3)
      .slice(0, 25)
      .map((row) => ({
        source: row.dims[0]!,
        sessions: row.current[0]!,
        previous: row.previous[0]!,
        users: row.current[1]!,
        keyEvents: row.current[2]!,
      })),
    countries: users(countries, 15),
    devices: users(devices, 6),
    // GA emits an occasional blank/"(not set)" bucket: noise next to two real ones.
    newVsReturning: users(newVsReturning, 6).filter((row) => row.key === "new" || row.key === "returning"),
  };
}

type MarkerCtx = { projectId: string; token: string | null; owner: string; repo: string };

/**
 * Notes + every change that went live in a window. Sites with a repo (their
 * own, or the agency-org repo uploads publish to) use the commits on the
 * default branch, dated when they landed: a deploy can bundle days of commits
 * (a hosting move put a week of work on one day). Sites without any repo fall
 * back to Vercel production deploys. Both are best
 * effort: a failure just means no change lines on the charts.
 */
async function loadMarkers(ctx: MarkerCtx, input: { from: string; to: string }) {
  const notes = await db
    .select({
      id: hubAnalyticsNote.id,
      date: hubAnalyticsNote.date,
      title: hubAnalyticsNote.title,
      detail: hubAnalyticsNote.detail,
    })
    .from(hubAnalyticsNote)
    .where(
      and(
        eq(hubAnalyticsNote.projectId, ctx.projectId),
        gte(hubAnalyticsNote.date, input.from),
        lte(hubAnalyticsNote.date, input.to)
      )
    )
    .orderBy(asc(hubAnalyticsNote.date));

  // A day of slack on both ends: the window is in the site's timezone, the
  // change times are UTC. The client drops whatever lands outside.
  const since = Date.parse(addDays(input.from, -1));
  const until = Date.parse(addDays(input.to, 2));
  const deploys: MarkerDeploy[] = [];
  try {
    // The client's own repo, else the agency-org repo an upload publishes to.
    const git =
      ctx.token && ctx.owner && ctx.repo
        ? { token: ctx.token, repoPath: repoPath(ctx.owner, ctx.repo) }
        : await backupRepoAccess(ctx.projectId);
    if (git) {
      for (const commit of await listBranchCommits(git.token, git.repoPath, { since, until })) {
        deploys.push({
          id: commit.sha,
          at: commit.at,
          source: "git",
          commitMessage: commit.message,
          commitSha: commit.sha,
          url: commit.url || null,
        });
      }
    } else {
      const project = await linkedProject(ctx.projectId);
      let cursor: number | null = null;
      for (let page = 0; project && page < 5; page++) {
        const result = await listDeployments(project.id, {
          limit: 100,
          target: "production",
          state: "READY",
          since,
          until: cursor,
        });
        for (const d of result.deployments) {
          const at = d.readyAt ?? d.createdAt;
          if (at < since || at > until) continue;
          deploys.push({
            id: d.id,
            at,
            source: "vercel",
            commitMessage: d.commitMessage ?? null,
            commitSha: d.commitSha ?? null,
            url: null,
          });
        }
        if (!result.next) break;
        cursor = result.next;
      }
    }
  } catch {
    // GitHub or Vercel unreachable: the charts still render, just without change lines.
  }
  return { deploys, notes };
}

export const analyticsRouter = createTRPCRouter({
  // Gate for the Analytics tab. A project with no property yet gets one here
  // (the creation-time provisioning may have run before the credential was
  // set, or failed); a failure shows as `error` instead of breaking the tab.
  status: cmsProcedure.query(async ({ ctx }) => {
    let project = await resolveProject(ctx.projectId);
    let error: string | null = null;
    const configured = isAgencyGoogleConfigured();
    if (configured && !project.gaPropertyId) {
      try {
        await ensureGaProperty(ctx.projectId);
        project = await resolveProject(ctx.projectId);
      } catch (err) {
        error = err instanceof Error ? err.message : "Couldn't create the Analytics property.";
      }
    }
    return {
      configured,
      connected: !!project.gaPropertyId,
      propertyId: project.gaPropertyId,
      measurementId: project.gaMeasurementId,
      websiteUrl: project.websiteUrl,
      isAdmin: isAdminUser(ctx.user),
      agencyEmail: agencyGaEmail(),
      error,
    };
  }),

  // Admin retry of the automatic provisioning (server unconfigured at creation, Google hiccup).
  provision: gaAdminProcedure.mutation(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    if (!isAgencyGoogleConfigured()) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The agency Google account isn't configured on this server." });
    }
    return ensureGaProperty(ctx.projectId);
  }),

  // Every GA4 property the agency account can read: its own accounts plus
  // properties clients shared with it. Powers the admin picker.
  properties: gaAdminProcedure.query(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    return listGa4Properties(await getAgencyGoogleToken());
  }),

  // Point the project at a property (a client's own, or back to the one the
  // hub created). The tag follows the property's first web stream.
  connect: gaAdminProcedure
    .input(z.object({ propertyId: z.string().regex(/^\d+$/) }))
    .mutation(async ({ ctx, input }) => {
      await requireFeature(ctx.user, ctx.projectId, "analytics");
      const token = await getAgencyGoogleToken();
      const properties = await listGa4Properties(token);
      if (!properties.some((p) => p.propertyId === input.propertyId)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "The agency Google account has no access to that property.",
        });
      }
      const [measurementId] = await listWebMeasurementIds(token, input.propertyId).catch(() => []);
      await db
        .update(hubProject)
        .set({ gaPropertyId: input.propertyId, gaMeasurementId: measurementId ?? null })
        .where(ownerRepoWhere(ctx.projectId));
      return { ok: true };
    }),

  // The install snippet's tag + whether the live site already carries it.
  // A tag found on the site also unlocks Search Console (verification runs
  // through the GA tag), so the first detection connects it on the spot.
  tag: cmsProcedure.query(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    const project = await resolveProject(ctx.projectId);
    if (!project.gaPropertyId) throw RECONNECT();

    let measurementId = project.gaMeasurementId;
    if (!measurementId) {
      const [first] = await listWebMeasurementIds(await getAgencyGoogleToken(), project.gaPropertyId);
      measurementId = first ?? null;
      if (measurementId) {
        await db.update(hubProject).set({ gaMeasurementId: measurementId }).where(ownerRepoWhere(ctx.projectId));
      }
    }

    let detected: boolean | null = null;
    if (measurementId && project.websiteUrl) {
      const id = measurementId;
      detected = await inspectSite(project.websiteUrl)
        .then((result) => result.findings.some((finding) => finding.ids.includes(id)))
        .catch(() => false);
    }
    let searchConsole: "connected" | "failed" | null = project.gscSiteUrl ? "connected" : null;
    if (detected && !project.gscSiteUrl && gscSiteUrlFor(project.websiteUrl)) {
      searchConsole = await connectSearchConsole(ctx.projectId)
        .then(() => "connected" as const)
        .catch(() => "failed" as const);
    }
    return { measurementId, websiteUrl: project.websiteUrl, detected, searchConsole };
  }),

  report: cmsProcedure
    .input(z.object({ range: z.enum(["7d", "28d", "90d"]).default("28d") }))
    .query(async ({ ctx, input }) => {
      const { token, propertyId } = await gaAccess(ctx);
      return runGa4Report(token, propertyId, {
        startDate: `${RANGES[input.range]}daysAgo`,
        endDate: "today",
      });
    }),

  overview: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => loadOverview(await gaAccess(ctx), input)),

  events: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => loadEvents(await gaAccess(ctx), input)),

  // One event split by page, channel, device…: where it happens.
  eventBreakdown: cmsProcedure
    .input(rangeInput.extend({ event: eventName, by: breakdownBy }))
    .query(async ({ ctx, input }) => {
      const { token, propertyId } = await gaAccess(ctx);
      const r = gaRanges(input);
      const reports = await batch(token, propertyId, [
        {
          dateRanges: r.ranges,
          dimensions: names([BREAKDOWNS[input.by]]),
          metrics: names(["eventCount", "totalUsers"]),
          dimensionFilter: eventFilter(input.event),
          ...desc("eventCount"),
          limit: 50,
        },
      ]);
      const { timeZone, range } = resolved(input, reports);
      return {
        range,
        timeZone,
        rows: mergeRanges(reports[0]!.rows, 1, 2)
          .slice(0, 25)
          .map((row) => ({ key: row.dims[0]!, current: row.current[0]!, previous: row.previous[0]!, users: row.current[1]! })),
      };
    }),

  // One event by day. No `by`: this period vs the previous one (or an explicit
  // period B). With `by` + `values`: one line per page / channel / device.
  eventSeries: cmsProcedure
    .input(
      rangeInput.extend({
        event: eventName,
        by: breakdownBy.optional(),
        values: z.array(z.string().max(500)).max(5).optional(),
        compareFrom: isoDay.optional(),
        compareTo: isoDay.optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { token, propertyId } = await gaAccess(ctx);
      const r = gaRanges(input);
      const custom = { from: input.compareFrom, to: input.compareTo };
      const customError = input.compareFrom || input.compareTo ? rangeError(custom) : null;
      if (customError) throw new TRPCError({ code: "BAD_REQUEST", message: customError });
      const periodB =
        input.compareFrom && input.compareTo
          ? { startDate: input.compareFrom, endDate: input.compareTo }
          : r.previous;
      const daily = { dimensions: names(["date"]), metrics: names(["eventCount"]), ...byDate, limit: 1000 };

      if (input.by && input.values?.length) {
        const dimension = BREAKDOWNS[input.by];
        const reports = await batch(token, propertyId, [
          {
            dateRanges: [r.current],
            dimensions: names(["date", dimension]),
            metrics: names(["eventCount"]),
            dimensionFilter: {
              andGroup: {
                expressions: [
                  eventFilter(input.event),
                  { filter: { fieldName: dimension, inListFilter: { values: input.values } } },
                ],
              },
            },
            ...byDate,
            limit: 5000,
          },
        ]);
        const { timeZone, range } = resolved(input, reports);
        const days = daysBetween(range.from, range.to);
        const series = input.values.map((key) => {
          const counts = new Map<string, number>();
          for (const row of reports[0]!.rows ?? []) {
            if (row.dimensionValues?.[1]?.value !== key) continue;
            counts.set(isoDate(row.dimensionValues?.[0]?.value ?? ""), num(row.metricValues?.[0]?.value));
          }
          return { key, points: days.map((date) => ({ date, value: counts.get(date) ?? 0 })) };
        });
        return { range, timeZone, previousRange: null, current: [] as DayValue[], previous: [] as DayValue[], series };
      }

      const reports = await batch(token, propertyId, [
        { dateRanges: [r.current], ...daily, dimensionFilter: eventFilter(input.event) },
        { dateRanges: [periodB], ...daily, dimensionFilter: eventFilter(input.event) },
      ]);
      const { timeZone, range } = resolved(input, reports);
      const previousRange =
        input.compareFrom && input.compareTo
          ? { from: input.compareFrom, to: input.compareTo }
          : { from: range.prevFrom, to: range.prevTo };
      return {
        range,
        timeZone,
        previousRange,
        current: dailySeries(reports[0]!, range.from, range.to),
        previous: dailySeries(reports[1]!, previousRange.from, previousRange.to),
        series: [] as { key: string; points: DayValue[] }[],
      };
    }),

  pages: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => loadPages(await gaAccess(ctx), input)),

  sources: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => loadSources(await gaAccess(ctx), input)),

  // Every report for the period as Markdown for an AI ("Export for AI"). One
  // Google call per section, run side by side; a section that fails says so in
  // the text instead of failing the whole export.
  exportReport: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => {
    const access = await gaAccess(ctx);
    const [overview, events, pages, sources, search, site] = await Promise.allSettled([
      loadOverview(access, input),
      loadEvents(access, input),
      loadPages(access, input),
      loadSources(access, input),
      searchPerformanceForExport(ctx.projectId, input),
      db
        .select({ name: hubProject.name, websiteUrl: hubProject.websiteUrl })
        .from(hubProject)
        .where(eq(hubProject.id, ctx.projectId))
        .limit(1),
    ]);
    const value = <T,>(result: PromiseSettledResult<T>) => (result.status === "fulfilled" ? result.value : null);
    const periods: ({ range: ResolvedRange; timeZone: string } | null)[] = [
      value(overview),
      value(events),
      value(pages),
      value(sources),
    ];
    const ga = periods.find((r) => r !== null);
    if (!ga) {
      // Nothing from Google at all: surface the real reason (reconnect, quota).
      throw (overview as PromiseRejectedResult).reason;
    }
    const markers = await loadMarkers(ctx, { from: ga.range.prevFrom, to: ga.range.to }).catch(() => null);
    const row = value(site)?.[0];
    const name = row?.name || ctx.repo || "Website";
    const markdown = analyticsForAi({
      site: { name, websiteUrl: row?.websiteUrl ?? null },
      generatedAt: new Date().toISOString(),
      range: ga.range,
      timeZone: ga.timeZone,
      overview: value(overview),
      events: value(events),
      pages: value(pages),
      sources: value(sources),
      search: search.status === "rejected" ? "error" : search.value,
      markers,
    });
    return { fileName: exportFileName(name, ga.range), markdown };
  }),

  // What changed on the site in a window: commits on the live branch (or
  // production deploys for sites without a GitHub repo) + manual notes.
  markers: cmsProcedure.input(z.object({ from: isoDay, to: isoDay })).query(async ({ ctx, input }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    return { ...(await loadMarkers(ctx, input)), canEdit: ctx.role === "full-access" };
  }),

  addNote: cmsFullAccessProcedure
    .input(
      z.object({
        date: isoDay,
        title: z.string().trim().min(1, "Say what changed.").max(120),
        detail: z.string().trim().max(500).default(""),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await requireFeature(ctx.user, ctx.projectId, "analytics");
      const [row] = await db
        .insert(hubAnalyticsNote)
        .values({
          projectId: ctx.projectId,
          date: input.date,
          title: input.title,
          detail: input.detail,
          createdBy: ctx.user.id,
        })
        .returning({ id: hubAnalyticsNote.id });
      return { id: row!.id };
    }),

  deleteNote: cmsFullAccessProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    await db
      .delete(hubAnalyticsNote)
      .where(and(eq(hubAnalyticsNote.id, input.id), eq(hubAnalyticsNote.projectId, ctx.projectId)));
    return { ok: true };
  }),
});
