import { randomUUID } from "crypto";

import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { githubInstallation, hubProject } from "@workspace/drizzle/schema";

import {
  authenticatedProcedure,
  cmsFullAccessProcedure,
  createTRPCRouter,
} from "../init";
import { isAdminUser } from "../lib/authz-shared";
import { signImportToken } from "../lib/cms/edit-token";
import { ensureHosted, isAgencyProject } from "../lib/cms/hosted-project";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import {
  attachPlaceholderToProject,
  cancelUploadProject,
  claimProjectForUpload,
  finalizeUploadProject,
  importSecret,
  reserveUploadProject,
  revertProjectToNone,
} from "../lib/cms/upload-project";
import { provisionInBackground } from "../lib/ga-provision";
import { newProjectSlug } from "../lib/project-slug";
import { checkGithubRepoFramework } from "../lib/detect-framework";
import { normalizeWebsiteUrl } from "../lib/website-url";
import { createOctokitInstance } from "../lib/cms/octokit";
import {
  appJwt,
  installationForRepo,
  isGithubAppConfigured,
  mintInstallationToken,
} from "../lib/github-app";
import { getConnectedAccount } from "../lib/integrations";

// ─── Deploy / import flow ────────────────────────────────────────
// "Add project": pick a GitHub repo + enter its live website URL (used for the
// iframe preview + as the project's website_url). Every project is repo-keyed
// (hub_project.projectId). The importing user's id is stored as
// githubConnectedUserId — that user owns the project.
//
// The only import source is a GitHub App installation ("Ali Samadi App"): the
// repo owner installs the app, installation tokens power every read/commit,
// and nobody's personal GitHub token is involved.

const splitRepo = (fullName: string) => {
  const [owner, repo] = fullName.split("/");
  if (!owner || !repo) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid repository." });
  }
  return { owner, repo };
};

/**
 * Create the hub_project for an imported repo. Always a new row: one GitHub
 * repo can back several projects (e.g. a test copy). repoId is stored only for
 * GitHub get/push; project identity is the row's uuid id.
 */
type GhRepo = {
  id: number;
  owner: string;
  repo: string;
  private: boolean;
  defaultBranch: string;
  updatedAt: string | null;
};

/** hub_project repo columns for a GitHub repo (new import or attach). */
const githubRow = (ghRepo: GhRepo) => ({
  source: "github",
  repoId: ghRepo.id,
  owner: ghRepo.owner,
  repo: ghRepo.repo,
  private: ghRepo.private,
  defaultBranch: ghRepo.defaultBranch,
  githubUpdatedAt: new Date(ghRepo.updatedAt ?? Date.now()),
  syncedAt: new Date(),
});

async function insertGithubProject(
  userId: string,
  ghRepo: GhRepo,
  websiteUrl?: string | null
): Promise<string> {
  const id = randomUUID();
  const [row] = await db
    .insert(hubProject)
    .values({
      id,
      ...githubRow(ghRepo),
      slug: await newProjectSlug(ghRepo.repo, id),
      // The importing user owns this project (access filtering + full-access role).
      githubConnectedUserId: userId,
      ...(websiteUrl ? { websiteUrl } : {}),
    })
    .returning({ id: hubProject.id });

  provisionInBackground(row!.id);
  return row!.id;
}

const ghAppHeaders = (auth: string) => ({
  authorization: `Bearer ${auth}`,
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
});

type InstallationMeta = {
  installationId: number;
  accountLogin: string;
  accountId: number;
  accountType: string;
  repositorySelection: string;
  suspended: boolean;
};

/** Live installation metadata from GitHub (also the webhook-miss backfill). */
async function fetchInstallation(
  installationId: number
): Promise<InstallationMeta | null> {
  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}`,
    { headers: ghAppHeaders(appJwt()) }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    id: number;
    account?: { id: number; login: string; type?: string } | null;
    repository_selection?: string;
    suspended_at?: string | null;
  };
  if (!data.account) return null;
  return {
    installationId: data.id,
    accountLogin: data.account.login,
    accountId: data.account.id,
    accountType: data.account.type ?? "User",
    repositorySelection: data.repository_selection ?? "selected",
    suspended: !!data.suspended_at,
  };
}

/**
 * Resolve a repo via a linked installation of the caller (metadata read with
 * the installation token). Returns null when none of the caller's
 * installations covers the repo — the import then fails with an install prompt.
 */
async function resolveRepoViaInstallation(
  userId: string,
  isAdmin: boolean,
  repoFullName: string
) {
  if (!isGithubAppConfigured()) return null;
  const { owner, repo } = splitRepo(repoFullName);
  const covering = await installationForRepo(owner, repo).catch(() => null);
  if (!covering) return null;

  // Only repo admins can install a GitHub App, so coverage by an installation
  // the caller linked is a stronger grant than the OAuth push check.
  const [linked] = await db
    .select({ linkedUserId: githubInstallation.linkedUserId })
    .from(githubInstallation)
    .where(eq(githubInstallation.installationId, covering.installationId))
    .limit(1);
  if (!isAdmin && linked?.linkedUserId !== userId) return null;

  const { token } = await mintInstallationToken(covering.installationId);
  const octokit = createOctokitInstance(token);
  const { data } = await octokit.rest.repos.get({
    owner,
    repo,
  });
  return {
    octokit,
    id: data.id,
    owner: data.owner.login,
    repo: data.name,
    private: data.private,
    defaultBranch: data.default_branch,
    updatedAt: data.updated_at ?? null,
  };
}

export const deployRouter = createTRPCRouter({
  // GitHub App install entry point (null when the app isn't configured).
  appInstallUrl: authenticatedProcedure.query(async () => {
    const name = process.env.GITHUB_APP_NAME;
    if (!name || !isGithubAppConfigured()) return { url: null };
    return { url: `https://github.com/apps/${name}/installations/new` };
  }),

  /**
   * Claim an installation after GitHub's post-install redirect (the hub setup
   * page passes installation_id). The claim is authorized against GitHub, not
   * the query string: the caller's connected GitHub account must BE the
   * installation account (user install) or the user who clicked install (org
   * install, from the webhook's sender). Admins bypass.
   */
  linkInstallation: authenticatedProcedure
    .input(z.object({ installationId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (!isGithubAppConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "The GitHub App is not configured on this server.",
        });
      }
      const meta = await fetchInstallation(input.installationId);
      if (!meta) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This installation does not exist on GitHub.",
        });
      }

      // Backfill/refresh the row (covers a missed or racing webhook).
      await db
        .insert(githubInstallation)
        .values({
          installationId: meta.installationId,
          accountLogin: meta.accountLogin,
          accountId: meta.accountId,
          accountType: meta.accountType,
          repositorySelection: meta.repositorySelection,
          suspendedAt: meta.suspended ? new Date() : null,
          removedAt: null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: githubInstallation.installationId,
          set: {
            accountLogin: meta.accountLogin,
            accountId: meta.accountId,
            accountType: meta.accountType,
            repositorySelection: meta.repositorySelection,
            suspendedAt: meta.suspended ? new Date() : null,
            removedAt: null,
            updatedAt: new Date(),
          },
        });

      const user = ctx.session.user;
      if (!isAdminUser(user)) {
        const connected = await getConnectedAccount(user.id, "github");
        const [row] = await db
          .select({ senderGithubId: githubInstallation.senderGithubId })
          .from(githubInstallation)
          .where(eq(githubInstallation.installationId, meta.installationId))
          .limit(1);
        const callerGithubId = connected?.accountId;
        const allowed =
          !!callerGithubId &&
          (callerGithubId === String(meta.accountId) ||
            (row?.senderGithubId != null &&
              callerGithubId === String(row.senderGithubId)));
        if (!allowed) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Sign in with the GitHub account that installed the app to link it.",
          });
        }
      }

      await db
        .update(githubInstallation)
        .set({ linkedUserId: user.id, updatedAt: new Date() })
        .where(eq(githubInstallation.installationId, meta.installationId));
      return { accountLogin: meta.accountLogin };
    }),

  // The caller's linked, active installations (import-source picker).
  installations: authenticatedProcedure.query(async ({ ctx }) => {
    const rows = await db
      .select({
        installationId: githubInstallation.installationId,
        accountLogin: githubInstallation.accountLogin,
        accountType: githubInstallation.accountType,
        repositorySelection: githubInstallation.repositorySelection,
        suspendedAt: githubInstallation.suspendedAt,
      })
      .from(githubInstallation)
      .where(
        and(
          eq(githubInstallation.linkedUserId, ctx.session.user.id),
          isNull(githubInstallation.removedAt)
        )
      );
    return rows.map((row) => ({
      installationId: row.installationId,
      accountLogin: row.accountLogin,
      accountType: row.accountType,
      repositorySelection: row.repositorySelection,
      suspended: !!row.suspendedAt,
    }));
  }),

  // Repos one of the caller's installations covers (same shape as githubRepos).
  installationRepos: authenticatedProcedure
    .input(z.object({ installationId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await db
        .select({ linkedUserId: githubInstallation.linkedUserId })
        .from(githubInstallation)
        .where(eq(githubInstallation.installationId, input.installationId))
        .limit(1);
      if (
        !row ||
        (row.linkedUserId !== ctx.session.user.id &&
          !isAdminUser(ctx.session.user))
      ) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { token } = await mintInstallationToken(input.installationId);
      const octokit = createOctokitInstance(token);
      const repos = await octokit.paginate(
        octokit.rest.apps.listReposAccessibleToInstallation,
        { per_page: 100 }
      );
      return repos
        .sort(
          (a, b) =>
            new Date(b.pushed_at ?? 0).getTime() -
            new Date(a.pushed_at ?? 0).getTime()
        )
        .map((r) => ({
          id: r.id,
          fullName: r.full_name,
          owner: r.owner.login,
          name: r.name,
          defaultBranch: r.default_branch,
          private: r.private,
          pushedAt: r.pushed_at,
        }));
    }),

  // GitHub source: link a repo. The live site is hosted by the client (their
  // own host deploys from the repo); websiteUrl is its optional address. Only static sites get in,
  // checked BEFORE save.
  importGithub: authenticatedProcedure
    .input(
      z.object({
        repoFullName: z.string().min(1),
        websiteUrl: z.string().trim().max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const { ghRepo, websiteUrl } = await checkGithubImport(ctx.session.user, input);
      const projectId = await insertGithubProject(userId, ghRepo, websiteUrl);
      return { repo: ghRepo.repo, projectId };
    }),

  // ─── Attach a website to a workspace that has none (source "none") ──
  // Same project id throughout, so business details, apps and billing stay put.

  attachGithub: authenticatedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        repoFullName: z.string().min(1),
        websiteUrl: z.string().trim().max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await requireOwnNoneRow(ctx.session.user, input.projectId);
      const { ghRepo, websiteUrl } = await checkGithubImport(ctx.session.user, input);
      const updated = await db
        .update(hubProject)
        .set({ ...githubRow(ghRepo), ...(websiteUrl ? { websiteUrl } : {}) })
        .where(and(eq(hubProject.id, input.projectId), eq(hubProject.source, "none")))
        .returning({ id: hubProject.id });
      if (!updated.length) {
        throw new TRPCError({ code: "CONFLICT", message: "This workspace already has a website." });
      }
      if (websiteUrl) provisionInBackground(input.projectId, true);
      return { projectId: input.projectId };
    }),

  // Browser zip upload into the workspace: step 1 switches the row to an
  // upload (still visible) and mints the import token; the browser posts the
  // zip to the pilot, then finalizeUpload({ projectId, background: true }).
  attachUpload: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await requireOwnNoneRow(ctx.session.user, input.projectId);
      return claimProjectForUpload(input.projectId);
    }),

  // Error/cancel path of attachUpload: back to "none", never deleted.
  detachUpload: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await requireOwnUploadRow(ctx.session.user, input.projectId);
      await revertProjectToNone(input.projectId);
      return { ok: true };
    }),

  // "Coming soon" placeholder site, hosted in the background. ok:false means
  // the push failed and the workspace stays without a website.
  attachPlaceholder: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireOwnNoneRow(ctx.session.user, input.projectId);
      const ok = await attachPlaceholderToProject(input.projectId, project.name?.trim() || "Coming soon");
      return { ok };
    }),

  // ─── Upload source (no GitHub) ────────────────────────────────────
  // Folder/zip import: the user drops a folder or zip; the browser uploads
  // it STRAIGHT to content-pilot (Vercel body caps rule out proxying) with a
  // one-time import token minted here. The row starts hidden and is revealed
  // by finalizeUpload once the workspace verifiably exists on the pilot.

  // Step 1: reserve the project row (hidden) + mint the one-time import token.
  importUpload: authenticatedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(({ ctx, input }) => reserveUploadProject(ctx.session.user.id, input.name)),

  // Step 2 (after the browser's zip upload): verify the workspace landed on
  // content-pilot, host it (org repo + Vercel), then reveal the row.
  // `background` (attached uploads): reveal now, host after.
  finalizeUpload: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid(), background: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const project = await requireOwnUploadRow(ctx.session.user, input.projectId);
      await finalizeUploadProject(input.projectId, { hostInBackground: input.background });
      return { projectId: input.projectId, name: project.repo };
    }),

  // Error path: drop a reserved-but-never-finalized row so the name frees up.
  cancelUpload: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await requireOwnUploadRow(ctx.session.user, input.projectId);
      await cancelUploadProject(input.projectId);
      return { ok: true };
    }),

  // ─── Replace an agency-hosted project's source ("Import" inside a project) ──
  // Same direct browser → pilot upload as the first import, but into the
  // existing workspace: the pilot builds the new tree as one commit on main,
  // pushes it to the org repo and swaps it in; Vercel deploys the push.
  // Client-owned GitHub repos update through GitHub.
  replaceUploadToken: cmsFullAccessProcedure.mutation(async ({ ctx }) => {
    if (!(await isAgencyProject(ctx.projectId))) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Only uploaded projects can import a new version.",
      });
    }
    return {
      token: signImportToken(
        { projectId: ctx.projectId, scope: "replace" },
        importSecret()
      ),
    };
  }),

  // After the pilot accepted the replace: mark the project as changed.
  finalizeReplace: cmsFullAccessProcedure.mutation(async ({ ctx }) => {
    if (!(await isAgencyProject(ctx.projectId))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Not an uploaded project." });
    }
    await db
      .update(hubProject)
      .set({ githubUpdatedAt: new Date() })
      .where(eq(hubProject.id, ctx.projectId));
    // A leftover upload gets its org repo + Vercel project now.
    if (ctx.source === "upload") await ensureHosted(ctx.projectId);
    return { ok: true };
  }),
});

/**
 * Shared checks of importGithub/attachGithub: the caller's linked installation
 * covers the repo, it's a supported static site, and the URL is usable.
 */
async function checkGithubImport(
  user: { id: string; email: string; role?: string | null },
  input: { repoFullName: string; websiteUrl?: string }
) {
  // Only an installation the caller linked grants the import — installing
  // a GitHub App requires repo admin, so coverage is the ownership proof.
  const ghRepo = await resolveRepoViaInstallation(user.id, isAdminUser(user), input.repoFullName);
  if (!ghRepo) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "Install the GitHub App on this repository (and link the installation) to import it.",
    });
  }
  const check = await checkGithubRepoFramework(ghRepo.octokit, {
    owner: ghRepo.owner,
    repo: ghRepo.repo,
    ref: ghRepo.defaultBranch,
  });
  if (!check.ok) {
    throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
  }
  let websiteUrl: string | null = null;
  if (input.websiteUrl) {
    websiteUrl = normalizeWebsiteUrl(input.websiteUrl);
    if (!websiteUrl) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Enter the live website, e.g. www.example.com",
      });
    }
  }
  return { ghRepo, websiteUrl };
}

/** A "none" (no website) row the caller owns (or admin), or a clear error. */
async function requireOwnNoneRow(
  user: { id: string; email: string; role?: string | null },
  projectId: string
) {
  const [project] = await db
    .select({ source: hubProject.source, name: hubProject.name })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!project) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
  if (!(await isProjectOwnerOrAdmin(user, projectId))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner can add a website." });
  }
  if (project.source !== "none") {
    throw new TRPCError({ code: "CONFLICT", message: "This workspace already has a website." });
  }
  return project;
}

/** The caller's own upload-sourced row (admins pass), or a clear error. */
async function requireOwnUploadRow(
  user: { id: string; email: string; role?: string | null },
  projectId: string
) {
  const [project] = await db
    .select({
      repo: hubProject.repo,
      source: hubProject.source,
      githubConnectedUserId: hubProject.githubConnectedUserId,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!project || project.source !== "upload") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Upload not found." });
  }
  if (!isAdminUser(user) && project.githubConnectedUserId !== user.id) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Not your upload." });
  }
  return project;
}
