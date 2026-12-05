import "server-only";

import { requireFeature } from "@workspace/trpc/lib/payment/entitlements";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import { cmsProcedure, createTRPCRouter } from "../../init";
import { isAdminUser } from "../../lib/authz-shared";
import { getAgencyGoogleToken, isAgencyGoogleConfigured } from "../../lib/google-agency";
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
  addSite,
  findSitemapUrl,
  GSC_RECONNECT,
  gscSiteUrlFor,
  isSitemap,
  listSitemaps,
  listSites,
  query,
  getVerificationTokens,
  submitSitemap,
  verifySite,
  type GscRow,
  type VerificationMethod,
} from "../../lib/search-console";

// ─── Search Console (Analytics › Search tab) ─────────────────────
// Runs on the agency Google account (lib/google-agency), like Analytics: the
// site is verified through the project's GA tag and added automatically, or
// an admin picks one of the agency's Search Console properties (a domain
// property the client shared, say). Every read uses the agency token.

async function resolveProject(projectId: string) {
  const [row] = await db
    .select({
      gscSiteUrl: hubProject.gscSiteUrl,
      gaMeasurementId: hubProject.gaMeasurementId,
      websiteUrl: hubProject.websiteUrl,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
  return row;
}

/** Feature gate + the agency token + the project's property. */
async function gscAccess(ctx: { user: Parameters<typeof requireFeature>[0]; projectId: string }) {
  await requireFeature(ctx.user, ctx.projectId, "analytics");
  const project = await resolveProject(ctx.projectId);
  if (!project.gscSiteUrl) throw GSC_RECONNECT();
  const token = await getAgencyGoogleToken();
  return { token, siteUrl: project.gscSiteUrl, websiteUrl: project.websiteUrl };
}

/** Who may connect, disconnect and submit sitemaps: admins and project owners. */
const canManage = (ctx: { user: Parameters<typeof isAdminUser>[0]; role: string }) =>
  isAdminUser(ctx.user) || ctx.role === "full-access";

const gscManageProcedure = cmsProcedure.use(({ ctx, next }) => {
  if (!canManage(ctx)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the project owner or the agency can change Search Console." });
  }
  return next();
});

// The agency's own site list: admin only, clients never browse it.
const gscAdminProcedure = cmsProcedure.use(({ ctx, next }) => {
  if (!isAdminUser(ctx.user)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Search Console is set up by the agency. Contact us to connect it." });
  }
  return next();
});

/** The site's verification prerequisites: agency credential + a usable site URL. */
async function verifiableSite(projectId: string) {
  if (!isAgencyGoogleConfigured()) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The agency Google account isn't configured on this server." });
  }
  const project = await resolveProject(projectId);
  const siteUrl = gscSiteUrlFor(project.websiteUrl);
  if (!siteUrl) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Add this site's website address in Settings first." });
  }
  return { project, siteUrl };
}

/**
 * Verify the site with whatever Google can see (the GA tag when the project
 * has one, then the meta tag, then the HTML file) and add it to the agency
 * Search Console. Throws the last of Google's reasons when nothing matched.
 * Shared with analytics.tag, which calls it the first time the tag is found.
 */
export async function connectSearchConsole(projectId: string): Promise<{ siteUrl: string; method: VerificationMethod }> {
  const { project, siteUrl } = await verifiableSite(projectId);
  const token = await getAgencyGoogleToken();
  const methods: VerificationMethod[] = [...(project.gaMeasurementId ? (["ANALYTICS"] as const) : []), "META", "FILE"];
  let lastError: unknown = null;
  let method: VerificationMethod | null = null;
  for (const candidate of methods) {
    try {
      await verifySite(token, siteUrl, candidate);
      method = candidate;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!method) throw lastError;
  await addSite(token, siteUrl);
  await db.update(hubProject).set({ gscSiteUrl: siteUrl }).where(eq(hubProject.id, projectId));
  return { siteUrl, method };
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
  if (!project.gscSiteUrl) return null;
  const token = await getAgencyGoogleToken();
  return { siteUrl: project.gscSiteUrl, ...(await loadSearchPerformance(token, project.gscSiteUrl, input)) };
}

export const searchConsoleRouter = createTRPCRouter({
  status: cmsProcedure.query(async ({ ctx }) => {
    const project = await resolveProject(ctx.projectId);
    const configured = isAgencyGoogleConfigured();
    return {
      configured,
      isAdmin: isAdminUser(ctx.user),
      canManage: canManage(ctx),
      connected: !!project.gscSiteUrl,
      siteUrl: project.gscSiteUrl,
      /** One-click connect is possible: the site has a URL Google can verify. */
      canAutoConnect: configured && !!gscSiteUrlFor(project.websiteUrl),
      hasTag: !!project.gaMeasurementId,
      websiteUrl: project.websiteUrl,
    };
  }),

  // One click: verify (GA tag, meta tag or file) + add under the agency account.
  autoConnect: gscManageProcedure.mutation(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    return connectSearchConsole(ctx.projectId);
  }),

  // The meta tag and HTML file Google accepts for this site, for installing
  // verification by hand when the Analytics tag isn't enough.
  verificationTokens: gscManageProcedure.query(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    const { siteUrl } = await verifiableSite(ctx.projectId);
    const tokens = await getVerificationTokens(await getAgencyGoogleToken(), siteUrl);
    return { siteUrl, ...tokens };
  }),

  // The agency account's verified properties, for the admin picker.
  // `suggested` = the one that covers this project's website.
  sites: gscAdminProcedure.query(async ({ ctx }) => {
    await requireFeature(ctx.user, ctx.projectId, "analytics");
    const token = await getAgencyGoogleToken();
    const [sites, project] = await Promise.all([listSites(token), resolveProject(ctx.projectId)]);
    const verified = sites.filter((site) => site.permissionLevel !== "siteUnverifiedUser");
    return { sites: verified, suggested: matchGscSite(project.websiteUrl, verified) };
  }),

  connect: gscAdminProcedure
    .input(z.object({ siteUrl: z.string().min(1).max(300) }))
    .mutation(async ({ ctx, input }) => {
      await requireFeature(ctx.user, ctx.projectId, "analytics");
      const token = await getAgencyGoogleToken();
      const sites = await listSites(token);
      const site = sites.find((entry) => entry.siteUrl === input.siteUrl);
      if (!site || site.permissionLevel === "siteUnverifiedUser") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "The agency Google account has no verified access to that property.",
        });
      }
      await db.update(hubProject).set({ gscSiteUrl: input.siteUrl }).where(eq(hubProject.id, ctx.projectId));
      return { ok: true };
    }),

  // Unlink only: the site stays verified in Search Console.
  disconnect: gscManageProcedure.mutation(async ({ ctx }) => {
    await db.update(hubProject).set({ gscSiteUrl: null }).where(eq(hubProject.id, ctx.projectId));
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
      canSubmit: canManage(ctx) && !!websiteUrl,
      sitemaps: await listSitemaps(token, siteUrl),
    };
  }),

  // Tell Google the sitemap changed (a new page went live). Finds the live
  // sitemap on the project's own website; a custom URL must be on that host.
  submitSitemap: gscManageProcedure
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
