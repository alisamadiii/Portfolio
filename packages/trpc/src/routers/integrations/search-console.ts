import "server-only";

import { requireFeature } from "@workspace/trpc/lib/payment/entitlements";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import { cmsProcedure, createTRPCRouter } from "../../init";
import { isAdminUser } from "../../lib/authz-shared";
import {
  dayInZone,
  daysBetween,
  gscRange,
  gscTotals,
  isIsoDay,
  matchGscSite,
  rangeError,
  type RangeInput,
} from "../../lib/analytics-shared";
import {
  findSitemapUrl,
  getSearchConsoleToken,
  GSC_RECONNECT,
  isSitemap,
  listSitemaps,
  listSites,
  query,
  submitSitemap,
  type GscRow,
} from "../../lib/search-console";

// ─── Search Console (Analytics › Search tab) ─────────────────────
// Same connection model as Google Analytics: whoever connects stores their
// user id + the chosen property on hub_project, and every read runs on THAT
// user's Google token, so other members see the data without linking Google.

async function resolveProject(projectId: string) {
  const [row] = await db
    .select({
      gscSiteUrl: hubProject.gscSiteUrl,
      gscConnectedUserId: hubProject.gscConnectedUserId,
      websiteUrl: hubProject.websiteUrl,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  return row;
}

/** Feature gate + the connected user's token + the project's property. */
async function gscAccess(ctx: { user: Parameters<typeof requireFeature>[0]; projectId: string }) {
  await requireFeature(ctx.user, ctx.projectId, "analytics");
  const project = await resolveProject(ctx.projectId);
  if (!project.gscSiteUrl || !project.gscConnectedUserId) throw GSC_RECONNECT();
  const token = await getSearchConsoleToken(project.gscConnectedUserId);
  return { token, siteUrl: project.gscSiteUrl, websiteUrl: project.websiteUrl };
}

const isoDay = z.string().refine(isIsoDay, "Dates must look like 2026-01-31.");
const rangeInput = z.object({
  range: z.enum(["7d", "28d", "90d"]).optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
});

/** Search Console reports days in Pacific time. */
const GSC_TIME_ZONE = "America/Los_Angeles";

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Current top rows with each one's previous-period numbers alongside. */
const withPrevious = (current: GscRow[], previous: GscRow[]) => {
  const before = new Map(previous.map((row) => [row.keys[0] ?? "", row]));
  return current.map((row) => {
    const prev = before.get(row.keys[0] ?? "");
    return {
      key: row.keys[0] ?? "",
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: row.position,
      previousClicks: prev?.clicks ?? 0,
      previousImpressions: prev?.impressions ?? 0,
      /** null = it didn't show up in search in the previous period. */
      previousPosition: prev ? prev.position : null,
    };
  });
};

/** Clicks, impressions, CTR and position by day, plus top queries and pages, each against the previous period. */
async function loadSearchPerformance(token: string, siteUrl: string, input: RangeInput) {
  const error = rangeError(input);
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  const range = gscRange(input, dayInZone(new Date(), GSC_TIME_ZONE));
  const current = { startDate: range.from, endDate: range.to };
  const previous = { startDate: range.prevFrom, endDate: range.prevTo };

  const [days, queries, queriesBefore, pages, pagesBefore] = await Promise.all([
    query(token, siteUrl, { startDate: range.prevFrom, endDate: range.to, dimensions: ["date"], rowLimit: 1000 }),
    query(token, siteUrl, { ...current, dimensions: ["query"], rowLimit: 50 }),
    query(token, siteUrl, { ...previous, dimensions: ["query"], rowLimit: 1000 }),
    query(token, siteUrl, { ...current, dimensions: ["page"], rowLimit: 50 }),
    query(token, siteUrl, { ...previous, dimensions: ["page"], rowLimit: 1000 }),
  ]);

  const byDay = new Map(days.map((row) => [row.keys[0] ?? "", row]));
  const daily = daysBetween(range.prevFrom, range.to).map((date) => {
    const row = byDay.get(date);
    return {
      date,
      clicks: row?.clicks ?? 0,
      impressions: row?.impressions ?? 0,
      /** null on days the site never showed up: there is no position to plot. */
      position: row && row.impressions > 0 ? row.position : null,
    };
  });
  const totalsOf = (from: string, to: string) =>
    gscTotals(days.filter((row) => (row.keys[0] ?? "") >= from && (row.keys[0] ?? "") <= to));

  return {
    range,
    timeZone: GSC_TIME_ZONE,
    totals: { current: totalsOf(range.from, range.to), previous: totalsOf(range.prevFrom, range.prevTo) },
    /** Both periods back to back (prevFrom..to); the client splits at `range.from`. */
    daily,
    queries: withPrevious(queries, queriesBefore),
    pages: withPrevious(pages, pagesBefore),
  };
}

/**
 * Search data for the AI export: null when Search Console isn't connected.
 * Errors (expired grant, Google down) propagate so the export can say so.
 */
export async function searchPerformanceForExport(projectId: string, input: RangeInput) {
  const project = await resolveProject(projectId);
  if (!project.gscSiteUrl || !project.gscConnectedUserId) return null;
  const token = await getSearchConsoleToken(project.gscConnectedUserId);
  return { siteUrl: project.gscSiteUrl, ...(await loadSearchPerformance(token, project.gscSiteUrl, input)) };
}

// Search Console runs on the agency's own Google account: only platform admins
// connect a site, switch it, or submit sitemaps. Clients read the data once an
// admin connected it, and ask the agency to set it up otherwise.
const gscAdminProcedure = cmsProcedure.use(({ ctx, next }) => {
  if (!isAdminUser(ctx.user)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Search Console is set up by the agency. Contact us to connect it." });
  }
  return next();
});

export const searchConsoleRouter = createTRPCRouter({
  status: cmsProcedure.query(async ({ ctx }) => {
    const project = await resolveProject(ctx.projectId);
    return {
      isAdmin: isAdminUser(ctx.user),
      connected: !!(project.gscSiteUrl && project.gscConnectedUserId),
      siteUrl: project.gscSiteUrl,
    };
  }),

  // Properties the admin's Google account has, for the picker right after
  // the consent flow. `suggested` = the one that covers this project's website.
  sites: gscAdminProcedure.query(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    const token = await getSearchConsoleToken(ctx.user.id);
    const [sites, project] = await Promise.all([listSites(token), resolveProject(ctx.projectId)]);
    const verified = sites.filter((site) => site.permissionLevel !== "siteUnverifiedUser");
    return { sites: verified, suggested: matchGscSite(project.websiteUrl, verified) };
  }),

  connect: gscAdminProcedure
    .input(z.object({ siteUrl: z.string().min(1).max(300) }))
    .mutation(async ({ ctx, input }) => {
      await requireFeature(ctx.user, ctx.projectId, "analytics");
      // Verify the caller's token really has this property before saving.
      const token = await getSearchConsoleToken(ctx.user.id);
      const sites = await listSites(token);
      const site = sites.find((entry) => entry.siteUrl === input.siteUrl);
      if (!site || site.permissionLevel === "siteUnverifiedUser") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Your Google account has no verified access to that property.",
        });
      }
      await db
        .update(hubProject)
        .set({ gscSiteUrl: input.siteUrl, gscConnectedUserId: ctx.user.id })
        .where(eq(hubProject.id, ctx.projectId));
      return { ok: true };
    }),

  disconnect: gscAdminProcedure.mutation(async ({ ctx }) => {
    await db
      .update(hubProject)
      .set({ gscSiteUrl: null, gscConnectedUserId: null })
      .where(eq(hubProject.id, ctx.projectId));
    return { ok: true };
  }),

  // Clicks, impressions, CTR and position by day, plus top queries and pages,
  // each against the previous period.
  performance: cmsProcedure.input(rangeInput).query(async ({ ctx, input }) => {
    const { token, siteUrl } = await gscAccess(ctx);
    return loadSearchPerformance(token, siteUrl, input);
  }),

  sitemaps: cmsProcedure.query(async ({ ctx }) => {
    const { token, siteUrl, websiteUrl } = await gscAccess(ctx);
    return {
      canSubmit: isAdminUser(ctx.user) && !!websiteUrl,
      sitemaps: await listSitemaps(token, siteUrl),
    };
  }),

  // Tell Google the sitemap changed (a new page went live). Finds the live
  // sitemap on the project's own website; a custom URL must be on that host.
  submitSitemap: gscAdminProcedure
    .input(z.object({ url: z.string().url().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { token, siteUrl, websiteUrl } = await gscAccess(ctx);
      let origin: URL;
      try {
        origin = new URL(websiteUrl ?? "");
      } catch {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Add this site's website address in Settings first.",
        });
      }

      let feedUrl: string | null;
      if (input.url) {
        const custom = new URL(input.url);
        if (!/^https?:$/.test(custom.protocol) || bareHost(custom.hostname) !== bareHost(origin.hostname)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `The sitemap must be on ${bareHost(origin.hostname)}.`,
          });
        }
        feedUrl = (await isSitemap(custom.toString())) ? custom.toString() : null;
      } else {
        feedUrl = await findSitemapUrl(origin.origin);
      }
      if (!feedUrl) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: input.url
            ? "That address doesn't return a sitemap."
            : `No sitemap found at ${origin.origin}/sitemap-index.xml or /sitemap.xml.`,
        });
      }
      await submitSitemap(token, siteUrl, feedUrl);
      return { url: feedUrl };
    }),
});
