import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import z from "zod";

import {
  authenticatedProcedure,
  collaboratorProcedure,
  createTRPCRouter,
} from "@workspace/trpc/init";
import { createHttpError, toTRPCError } from "@workspace/trpc/lib/cms/errors";
import { assertRepoAccessByProjectId } from "@workspace/trpc/lib/cms/authz";
import { isProjectOwner } from "@workspace/trpc/lib/cms/project-access";
import { resolveProjectByProjectId } from "@workspace/trpc/lib/cms/repo-id";
import { accessibleProjectsWhere } from "@workspace/trpc/lib/cms/accessible-projects";
import { getRepoSnapshot } from "@workspace/trpc/lib/cms/github-cache-file";
import { getToken } from "@workspace/trpc/lib/cms/token";
import { revalidateRepoCache } from "@workspace/trpc/lib/cms/revalidate";
import {
  installationForRepo,
  isGithubAppConfigured,
} from "@workspace/trpc/lib/github-app";
import { fetchFramePolicy, type FramePolicy } from "@workspace/trpc/lib/frame-policy";
import { normalizeWebsiteUrl } from "@workspace/trpc/lib/website-url";
import type { AppId } from "@workspace/trpc/lib/apps";
import { publicObjectUrl } from "@workspace/trpc/lib/r2";
import { db } from "@workspace/drizzle/index";
import { agencyClient, hubProject, type CollaboratorRole } from "@workspace/drizzle/schema";

export const reposRouter = createTRPCRouter({
  // Every project the caller can access — derived entirely from the session.
  // No owner/keyword input: the set is small (one hub_project row per project),
  // so the account switcher and search filter it client-side.
  listMine: collaboratorProcedure.query(async ({ ctx }) => {
    try {
      // websiteUrl is the project's own stored URL. Plans come from
      // plans.mine (usePlans on the client).
        const rows = await db
          .select({
            owner: hubProject.owner,
            repo: hubProject.repo,
            projectId: hubProject.id,
            source: hubProject.source,
            private: hubProject.private,
            defaultBranch: hubProject.defaultBranch,
            updatedAt: hubProject.githubUpdatedAt,
            websiteUrl: hubProject.websiteUrl,
            name: hubProject.name,
            apps: hubProject.apps,
            vercelProjectId: hubProject.vercelProjectId,
            githubConnectedUserId: hubProject.githubConnectedUserId,
            logoKey: hubProject.logoKey,
          })
          .from(hubProject)
          .where(accessibleProjectsWhere(ctx))
          .orderBy(desc(hubProject.githubUpdatedAt));

        const userId = ctx.session.user.id;
        // Projects the caller owns through their agency account: owners too,
        // same as isProjectOwner.
        const agencyOwned = new Set(
          (
            await db
              .select({ projectId: agencyClient.projectId })
              .from(agencyClient)
              .where(eq(agencyClient.userId, userId))
          ).map((r) => r.projectId)
        );
        const isOwner = (row: { projectId: string; githubConnectedUserId: string | null }) =>
          row.githubConnectedUserId === userId || agencyOwned.has(row.projectId);
        return rows.map((row) => ({
          owner: row.owner,
          repo: row.repo,
          projectId: row.projectId,
          source: row.source,
          private: row.private,
          defaultBranch: row.defaultBranch,
          updatedAt: row.updatedAt.toISOString(),
          websiteUrl: row.websiteUrl ?? null,
          name: row.name ?? null,
          logoUrl: publicObjectUrl(row.logoKey),
          apps: (row.apps ?? []) as AppId[],
          // Agency-hosted (org repo + Vercel): Import replace, GitHub dialog,
          // Source Code.
          hosted: !!row.vercelProjectId,
          // The caller's role on this project, for the shell's nav gating
          // (settings group only for full access). The importer and admins own
          // the project; otherwise the collaborator invite's role, else
          // view-only (agency-owned sites reach here through ownedAgency).
          // Owner (importer or agency owner) or admin: the project Settings page.
          ownerOrAdmin: ctx.isAdmin || isOwner(row),
          role: (ctx.isAdmin || isOwner(row)
            ? "full-access"
            : (ctx.collaborations?.find((c) => c.projectId === row.projectId)
                ?.role ?? "view-only")) as CollaboratorRole,
        }));
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw toTRPCError(error);
      }
    }),

  /**
   * Whether each accessible project's website can be iframed on the hub
   * (`origin`), for the gallery thumbnails. Sites whose security headers
   * (X-Frame-Options / CSP frame-ancestors) refuse framing get "blocked", so
   * the card shows a placeholder instead of a blank frame. Only the caller's
   * own projects' stored URLs are fetched.
   */
  framePolicies: collaboratorProcedure
    .input(z.object({ origin: z.string().url() }))
    .query(async ({ ctx, input }) => {
      const rows = await db
        .select({ projectId: hubProject.id, websiteUrl: hubProject.websiteUrl })
        .from(hubProject)
        .where(accessibleProjectsWhere(ctx));
      const entries = await Promise.all(
        rows
          // Only public websites (older rows may predate normalizeWebsiteUrl's host rules).
          .filter((row) => row.websiteUrl && normalizeWebsiteUrl(row.websiteUrl) !== null)
          .map(async (row) => [
            row.projectId,
            await fetchFramePolicy(row.websiteUrl!, new URL(input.origin).origin),
          ] as const)
      );
      return Object.fromEntries(entries) as Record<string, FramePolicy>;
    }),

  /**
   * Repo metadata + branch list (port of what the [owner]/[repo] layout resolved
   * server-side: getToken + getRepoSnapshot). Access control = getToken.
   */
  getSnapshot: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ input, ctx }) => {
      try {
        // Resolves the exact project (owner + name) and enforces the caller's
        // Hub access in one step.
        const project = await assertRepoAccessByProjectId(
          ctx.session.user,
          input.projectId
        );
        const owner = project.owner;
        const repo = project.repo;

        const { token, role } = await getToken(
          ctx.session.user,
          input.projectId
        );
        // Importer or agency client; drives the hub's owner controls.
        const isOwner = await isProjectOwner(ctx.session.user.id, {
          projectId: project.id,
          githubConnectedUserId: project.githubConnectedUserId,
        });

        // Uploaded projects have no GitHub repo: synthesize the snapshot from
        // the project row. One branch ('main'), always private, no cache
        // revalidation — the files live in content-pilot's workspace.
        if (project.source === "upload" || project.source === "none") {
          return {
            id: 0,
            owner,
            ownerId: 0,
            repo,
            defaultBranch: project.defaultBranch,
            branches: [project.defaultBranch],
            isPrivate: true,
            projectId: input.projectId,
            myRole: role,
            isOwner,
            websiteUrl: project.websiteUrl ?? null,
            name: project.name ?? null,
            apps: (project.apps ?? []) as AppId[],
            // "none" = business-only workspace, no website attached yet.
            source: project.source as "upload" | "none",
          };
        }

        if (!token) throw createHttpError("Token not found", 401);

        // Spread copy: the snapshot is module-cached per repo and shared
        // across users — the caller's role must never be written into it.
        let snapshot;
        try {
          snapshot = await getRepoSnapshot(owner, repo, token);
        } catch (snapshotError) {
          // We already confirmed the project exists (projectId resolved) and the
          // caller has Hub access (assertRepoAccessByProjectId). So a GitHub
          // 404/403 here means the App's installation can't reach the repo —
          // a distinct, actionable case, NOT "repository removed".
          const status =
            (snapshotError as { status?: number; statusCode?: number })
              ?.status ??
            (snapshotError as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 403) {
            throw new TRPCError({
              code: "UNPROCESSABLE_CONTENT",
              message: `The GitHub App can't access "${owner}/${repo}". The repository may have been renamed or removed from the app's repository access — update the app's installation to include it.`,
            });
          }
          throw snapshotError;
        }

        // Opening a project reconciles its cache with the live branch HEAD
        // (replaces the old push webhook). Best-effort — never blocks the open.
        if (snapshot.defaultBranch) {
          await revalidateRepoCache(owner, repo, snapshot.defaultBranch, token);
        }

        // websiteUrl (thumbnail/preview + hooks) comes from the project row
        // already loaded by assertRepoAccessByProjectId.

        return {
          ...snapshot,
          projectId: input.projectId,
          myRole: role,
          isOwner,
          websiteUrl: project.websiteUrl ?? null,
          name: project.name ?? null,
          apps: (project.apps ?? []) as AppId[],
          source: "github" as const,
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw toTRPCError(error);
      }
    }),

  /**
   * Can the platform reach this repo? "ok" when the GitHub App's installation
   * covers it, "missing" when the owner needs to install (or fix) the app.
   * Fails open on transient errors — a GitHub blip never blocks a project.
   */
  installationStatus: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      try {
        // Owner/repo names only for people on the project (throws otherwise,
        // which reads as "ok" below).
        await assertRepoAccessByProjectId(ctx.session.user, input.projectId);
        const project = await resolveProjectByProjectId(input.projectId);
        if (!project) return { status: "ok" as const };
        // Uploaded projects have no GitHub repo to install anything on.
        if (project.source === "upload" || project.source === "none") return { status: "ok" as const };
        const { owner, repo } = project;

        if (isGithubAppConfigured()) {
          const covering = await installationForRepo(owner, repo).catch(
            () => null
          );
          if (covering) return { status: "ok" as const };
        }

        // Unconfigured server = honest "missing" with no install link: getToken
        // can't mint anything either way, so "ok" would just route the user to
        // a dead error card instead of the overlay's "ask the owner" hint.
        const appName = process.env.GITHUB_APP_NAME;
        return {
          status: "missing" as const,
          owner,
          repo,
          installUrl:
            appName && isGithubAppConfigured()
              ? `https://github.com/apps/${appName}/installations/new`
              : null,
        };
      } catch {
        return { status: "ok" as const };
      }
    }),
});
