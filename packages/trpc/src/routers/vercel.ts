import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { hubProject } from "@workspace/drizzle/schema";

import { cmsFullAccessProcedure, cmsProcedure, createTRPCRouter } from "../init";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import { ensureHosted } from "../lib/cms/hosted-project";
import { isApexDomain, normalizeDomain, subdomainOf } from "../lib/domain-shared";
import {
  addDomain,
  deploymentEvents,
  deploymentProjectId,
  domainConfig,
  findProjectByRepoId,
  getProject,
  isVercelConfigured,
  listDeployments,
  listDomains,
  removeDomain,
  verifyDomain,
} from "../lib/vercel";

// Vercel pages in the hub: the Vercel project linked to the hub project's
// GitHub repo (found by repo id, or the backup repo id, in the agency team), its deploys and domains.
// The client never sends a Vercel id: every call resolves the project from
// hub_project, so a project only ever reads or changes its own.

/** The linked Vercel project, or null when there's none. */
export const linkedProject = async (projectId: string) => {
  if (!isVercelConfigured()) return null;
  const row = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { repoId: true, backupRepoId: true, vercelProjectId: true },
  });
  // Uploads not yet moved to their org repo keep it in backupRepoId (the repo
  // the GitHub dialog shows); it's the one Vercel is linked to.
  const repoId = row?.repoId ?? row?.backupRepoId;
  if (repoId) {
    const project = await findProjectByRepoId(repoId, row?.vercelProjectId);
    if (project || !row?.backupRepoId || row.backupRepoId === repoId) return project;
    return findProjectByRepoId(row.backupRepoId, row.vercelProjectId);
  }
  if (row?.vercelProjectId) return getProject(row.vercelProjectId);
  return null;
};

const requireProject = async (projectId: string) => {
  const project = await linkedProject(projectId);
  if (!project) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This site isn't on Vercel yet." });
  return project;
};

const domainInput = z.object({
  domain: z
    .string()
    .max(253)
    .transform((value, ctx) => {
      const domain = normalizeDomain(value);
      if (!domain) {
        ctx.addIssue({ code: "custom", message: "Enter a domain like example.com." });
        return z.NEVER;
      }
      return domain;
    }),
});

const isBuilding = (state: string) => ["BUILDING", "QUEUED", "INITIALIZING"].includes(state);

export const vercelRouter = createTRPCRouter({
  /** Sidebar + page gate: the linked project, or null. */
  project: cmsProcedure.query(async ({ ctx }) => {
    const project = await linkedProject(ctx.projectId);
    return project ? { id: project.id, name: project.name } : null;
  }),

  /**
   * Hosting page "Publish it": host an uploaded site that never made it onto
   * hosting (org repo + Vercel). Owner or admin only.
   */
  publish: cmsFullAccessProcedure.mutation(async ({ ctx }) => {
    if (!(await isProjectOwnerOrAdmin(ctx.user, ctx.projectId))) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Only the project owner or an admin can publish the site.",
      });
    }
    const [row] = await db
      .select({ source: hubProject.source })
      .from(hubProject)
      .where(eq(hubProject.id, ctx.projectId))
      .limit(1);
    if (row?.source !== "upload") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Only an uploaded site can be published here." });
    }
    await ensureHosted(ctx.projectId);
    return { ok: true };
  }),

  /** Production deploy, project facts, domains and the latest deploys. */
  overview: cmsProcedure.query(async ({ ctx }) => {
    const project = await requireProject(ctx.projectId);
    const [recent, production, domains] = await Promise.all([
      listDeployments(project.id, { limit: 5 }),
      listDeployments(project.id, { limit: 10, target: "production" }),
      listDomains(project.id),
    ]);
    const current =
      production.deployments.find((d) => d.substate === "PROMOTED") ??
      production.deployments.find((d) => d.state === "READY") ??
      production.deployments[0] ??
      null;
    // Custom domains first, the vercel.app one last.
    const domainNames = domains
      .filter((d) => !d.gitBranch)
      .map((d) => d.name)
      .sort((a, b) => Number(a.endsWith(".vercel.app")) - Number(b.endsWith(".vercel.app")));
    return {
      project,
      production: current,
      domains: domainNames,
      recent: recent.deployments,
      building: recent.deployments.some((d) => isBuilding(d.state)),
    };
  }),

  deployments: cmsProcedure
    .input(z.object({ cursor: z.number().int().positive().nullish() }))
    .query(async ({ ctx, input }) => {
      const project = await requireProject(ctx.projectId);
      const page = await listDeployments(project.id, { limit: 20, until: input.cursor ?? null });
      return { ...page, building: page.deployments.some((d) => isBuilding(d.state)) };
    }),

  deploymentLog: cmsProcedure
    .input(z.object({ deploymentId: z.string().min(1).max(80) }))
    .query(async ({ ctx, input }) => {
      const project = await requireProject(ctx.projectId);
      if ((await deploymentProjectId(input.deploymentId)) !== project.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Deployment not found." });
      }
      return { lines: await deploymentEvents(input.deploymentId) };
    }),

  /** Every domain with its status and the DNS records still to set. */
  domains: cmsProcedure.query(async ({ ctx }) => {
    const project = await requireProject(ctx.projectId);
    const domains = await listDomains(project.id);
    const rows = await Promise.all(
      domains.map(async (d) => {
        const isDefault = d.name.endsWith(".vercel.app");
        const config = isDefault ? null : await domainConfig(d.name, project.id);
        const records: { type: string; name: string; value: string }[] = [];
        if (config?.misconfigured) {
          if (isApexDomain(d.name)) {
            if (config.ipv4) records.push({ type: "A", name: "@", value: config.ipv4 });
          } else if (config.cname) {
            records.push({ type: "CNAME", name: subdomainOf(d.name), value: config.cname });
          }
        }
        if (!d.verified) {
          for (const v of d.verification) {
            const host = v.domain === d.apexName ? "@" : v.domain.replace(new RegExp(`\\.${d.apexName.replace(/\./g, "\\.")}$`), "");
            records.push({ type: v.type, name: host, value: v.value });
          }
        }
        const status: "valid" | "invalid" | "pending" = !d.verified
          ? "pending"
          : config?.misconfigured
            ? "invalid"
            : "valid";
        return {
          name: d.name,
          redirect: d.redirect,
          gitBranch: d.gitBranch,
          isDefault,
          status,
          records,
        };
      })
    );
    rows.sort((a, b) => Number(a.isDefault) - Number(b.isDefault) || a.name.localeCompare(b.name));
    return { domains: rows, canEdit: ctx.role === "full-access" };
  }),

  addDomain: cmsFullAccessProcedure
    .input(domainInput.extend({ withWww: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireProject(ctx.projectId);
      if (input.domain.endsWith(".vercel.app")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Use your own domain." });
      }
      await addDomain(project.id, input.domain);
      // "www" redirects to the apex so there's one address.
      if (input.withWww && isApexDomain(input.domain)) {
        await addDomain(project.id, `www.${input.domain}`, input.domain);
      }
      return { ok: true };
    }),

  removeDomain: cmsFullAccessProcedure.input(domainInput).mutation(async ({ ctx, input }) => {
    const project = await requireProject(ctx.projectId);
    if (input.domain.endsWith(".vercel.app")) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The vercel.app address can't be removed." });
    }
    await removeDomain(project.id, input.domain);
    return { ok: true };
  }),

  verifyDomain: cmsFullAccessProcedure.input(domainInput).mutation(async ({ ctx, input }) => {
    const project = await requireProject(ctx.projectId);
    return { verified: await verifyDomain(project.id, input.domain) };
  }),
});
