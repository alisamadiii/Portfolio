import "server-only";

import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import {
  closePreviewSession,
  getPreviewSession,
  publishPreviewSession,
} from "../content-pilot";
import { backupRepoForPublish } from "../github-backup";
import { deployProjectToNetlify, netlifyPlan, type NetlifyDeployStatus } from "../netlify";
import { requireFeature } from "../payment/entitlements";
import { createOctokitInstance } from "./octokit";
import { getToken } from "./token";

/**
 * Publishing a live-preview session, shared by the canvas Publish button
 * (`cms.previewSession.publish`) and the MCP connector's `publish` tool
 * (apps/api `POST /api/pilot/mcp/publish`, acting as the hub user). One code
 * path so the Netlify precondition, the pilot squash, the close and the
 * deploy / branch cleanup can never drift apart.
 */

/** The session must be the project's current one; anything else already ended. */
export const sessionForRepo = async (projectId: string, sessionId: string) => {
  const session = await getPreviewSession(projectId);
  if (!session || session.id !== sessionId) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "This editing session has already ended.",
    });
  }
  return session;
};

export const deleteBranchRef = async (
  token: string,
  owner: string,
  repo: string,
  branch: string
) => {
  const octokit = createOctokitInstance(token);
  await octokit.rest.git
    .deleteRef({ owner, repo, ref: `heads/${branch}` })
    .catch(() => {
      // Branch may never have been pushed (no commits) — nothing to delete.
    });
};

export type PublishUser = {
  id: string;
  email: string;
  name?: string | null;
  role?: string | null;
};

/** The cms ctx fields publish needs (a `cmsFullAccessProcedure` ctx satisfies it). */
export type PublishCtx = {
  user: PublishUser;
  projectId: string;
  token: string | null;
  source: "installation" | "upload";
  owner: string;
  repo: string;
};

export type PublishResult = {
  merged: boolean;
  sha: string | null;
  netlify: NetlifyDeployStatus | "failed" | null;
};

/**
 * content-pilot squashes the session branch (preview/<id> or a named branch)
 * into the default branch locally as ONE commit authored by the project owner
 * (so git-contributor licensing like Netlify's sees a known collaborator on
 * the deployed branch), pushes, and the hub then deletes the branch and ends
 * the session. On a conflict nothing is lost — the branch and session stay
 * intact. The caller must already hold full access on the project.
 */
export async function publishSession(ctx: PublishCtx, sessionId: string): Promise<PublishResult> {
  await requireFeature(ctx.user, ctx.projectId, "ai-chat");
  const session = await sessionForRepo(ctx.projectId, sessionId);

  // Uploads deploy to the project's linked Netlify site. With no site and
  // no owner Netlify to create one on, the publish is refused BEFORE the
  // squash, so the edits stay in the editor.
  if (ctx.source === "upload") {
    const plan = await netlifyPlan(ctx.projectId, ctx.user);
    if (plan.action === "needs_netlify") {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Connect Netlify to host your website.",
      });
    }
  }

  // Throws CONFLICT when production moved under the session (the pilot
  // restores the session branch, so nothing is lost). The client's host
  // (Netlify) deploys the pushed commit.
  // Upload projects also mirror main to their backup-org repo (the hub
  // links or creates it; pilot pushes). Never blocks the publish.
  const backupRepo = ctx.source === "upload" ? await backupRepoForPublish(ctx.projectId) : null;
  const { sha, changed } = await publishPreviewSession(session.id, { backupRepo });

  await closePreviewSession(session.id, "published");
  // Upload projects only: "deploying" to the project's Netlify site,
  // whoever publishes (project-scoped, see planNetlifyHost).
  let netlify: NetlifyDeployStatus | "failed" | null = null;
  if (ctx.source === "upload") {
    // Local-only publish: no GitHub refs to clean up. Bump the activity
    // timestamp so the gallery sorts the freshly published site up.
    await db
      .update(hubProject)
      .set({ githubUpdatedAt: new Date() })
      .where(eq(hubProject.id, ctx.projectId));
    // The squash already landed, so a Netlify failure must not fail the
    // publish: the Netlify page shows the error and can redeploy.
    netlify = await deployProjectToNetlify(ctx.projectId, ctx.user).catch((error) => {
      console.error("[publish] netlify deploy failed", error);
      return "failed" as const;
    });
  } else {
    if (!ctx.token) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This feature is not available for uploaded projects.",
      });
    }
    await deleteBranchRef(ctx.token, ctx.owner, ctx.repo, session.branch);
  }
  return { merged: changed, sha, netlify };
}

/**
 * Server-to-server entry (the MCP connector): resolves the same ctx
 * `cmsFullAccessProcedure` would build for this user — project row, role,
 * GitHub installation token — and refuses anything below full access.
 */
export async function publishSessionAs(input: {
  user: PublishUser;
  projectId: string;
  sessionId: string;
}): Promise<PublishResult> {
  const { token, source, role, owner, repo } = await getToken(input.user, input.projectId);
  if (role !== "full-access") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Full access required." });
  }
  if (!token && source !== "upload") {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Token not found" });
  }
  return publishSession(
    { user: input.user, projectId: input.projectId, token, source, owner, repo },
    input.sessionId
  );
}
