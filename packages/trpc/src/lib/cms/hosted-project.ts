import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import { attachOrigin, getImport } from "../content-pilot";
import { deleteOrgRepo, ensureOrgRepo } from "../github-backup";
import { deleteVercelProject, deployMain, ensureVercelProject, productionUrl } from "../vercel";

/**
 * Makes an uploaded project agency-hosted, the one hosting path for every
 * drag-drop / zip / server-side upload:
 *  1. a private repo in the agency org (GITHUB_BACKUP_ORG),
 *  2. pilot links the workspace to it and pushes main,
 *  3. a Vercel project linked to the repo + its first production deploy.
 * The row then becomes a normal GitHub project (source 'github', org owner)
 * so sessions, publish and the MCP connector take the exact same path as a
 * client's own GitHub repo: Publish pushes to main and Vercel deploys it.
 *
 * Idempotent and safe to retry at any step: the repo is adopted by its
 * description (project id), the origin attach re-pushes, the Vercel project
 * is adopted by name + linked repo. A no-op once `vercelProjectId` is set.
 *
 * A failed attempt rolls back what it created itself (the Vercel project,
 * then the org repo), so retries never leave empty repos behind. A repo or
 * project it only adopted (an old backup repo, an earlier attempt's Vercel
 * project) is kept.
 */
export async function ensureHosted(projectId: string): Promise<void> {
  try {
    await hostProject(projectId);
  } catch (error) {
    // BAD_GATEWAY is HTTP 502, which Cloudflare replaces with its own HTML
    // page in front of the api: the client then only sees "Failed to fetch".
    if (error instanceof TRPCError && error.code === "BAD_GATEWAY") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message, cause: error });
    }
    throw error;
  }
}

async function hostProject(projectId: string): Promise<void> {
  const created = { repo: false, vercelProjectId: null as string | null };
  try {
    await hostSteps(projectId, created);
  } catch (error) {
    if (created.vercelProjectId) await deleteVercelProject(created.vercelProjectId);
    if (created.repo) await deleteOrgRepo(projectId);
    throw error;
  }
}

async function hostSteps(
  projectId: string,
  created: { repo: boolean; vercelProjectId: string | null }
): Promise<void> {
  const [project] = await db
    .select({
      source: hubProject.source,
      repo: hubProject.repo,
      name: hubProject.name,
      websiteUrl: hubProject.websiteUrl,
      vercelProjectId: hubProject.vercelProjectId,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
  if (project.vercelProjectId) return;
  if (project.source !== "upload") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only uploaded projects are hosted by the agency." });
  }

  const status = await getImport(projectId);
  if (!status.exists) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "This project's files are missing from the preview server. Re-import the project.",
    });
  }

  const repo = await ensureOrgRepo(projectId);
  created.repo = repo.created;
  await attachOrigin(projectId, repo.org, repo.name);

  const vercelProject = await ensureVercelProject({
    name: repo.name,
    org: repo.org,
    repo: repo.name,
    framework: status.framework,
  });
  if (vercelProject.created) created.vercelProjectId = vercelProject.id;
  await deployMain(vercelProject, repo.id);
  const url = project.websiteUrl ? null : await productionUrl(vercelProject.id);

  await db
    .update(hubProject)
    .set({
      source: "github",
      // Keep the name the client knew (the repo slug gains an id suffix).
      name: project.name ?? project.repo,
      owner: repo.org,
      repo: repo.name,
      repoId: repo.id,
      private: true,
      defaultBranch: "main",
      vercelProjectId: vercelProject.id,
      ...(url && { websiteUrl: url }),
      githubUpdatedAt: new Date(),
    })
    .where(eq(hubProject.id, projectId));
}

/** Agency-hosted (org repo + Vercel) or a not-yet-hosted upload. */
export async function isAgencyProject(projectId: string): Promise<boolean> {
  const [row] = await db
    .select({ source: hubProject.source, vercelProjectId: hubProject.vercelProjectId })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  return Boolean(row && (row.vercelProjectId || row.source === "upload"));
}
