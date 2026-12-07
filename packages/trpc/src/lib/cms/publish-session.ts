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
import { requireFeature } from "../payment/entitlements";
import { ensureHosted } from "./hosted-project";
import { createOctokitInstance } from "./octokit";
import { getToken } from "./token";
import { notify } from "../notifications/notify";
import { notificationTemplates } from "../notifications/templates";

/**
 * Publishing a live-preview session, shared by the canvas Publish button
 * (`cms.previewSession.publish`) and the MCP connector's `publish` tool
 * (apps/api `POST /api/pilot/mcp/publish`, acting as the hub user). One code
 * path for every project (client GitHub repos and agency-hosted uploads
 * alike): the pilot squash + push, the close and the branch cleanup. The
 * hub never calls a host; the site's host (Vercel for agency-hosted
 * projects) deploys the pushed commit.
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
  source: "installation" | "upload" | "none";
  owner: string;
  repo: string;
};

export type PublishResult = {
  merged: boolean;
  sha: string | null;
};

/**
 * content-pilot squashes the session branch (preview/<id> or a named branch)
 * into the default branch locally as ONE commit authored by the project owner
 * (so git-contributor checks like Vercel's see a known collaborator on the
 * deployed branch), pushes, and the hub then deletes the branch and ends
 * the session. On a conflict nothing is lost — the branch and session stay
 * intact. The caller must already hold full access on the project.
 */
export async function publishSession(ctx: PublishCtx, sessionId: string): Promise<PublishResult> {
  if (ctx.source === "none") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This workspace has no website yet." });
  }
  await requireFeature(ctx.user, ctx.projectId, "ai-chat");
  const session = await sessionForRepo(ctx.projectId, sessionId);

  // A leftover upload (imported before agency hosting) gets its org repo +
  // Vercel project first, so the squash below pushes like every project.
  if (ctx.source === "upload") await ensureHosted(ctx.projectId);

  // Throws CONFLICT when production moved under the session (the pilot
  // restores the session branch, so nothing is lost).
  const { sha, changed } = await publishPreviewSession(session.id);
  await closePreviewSession(session.id, "published");
  await db
    .update(hubProject)
    .set({ githubUpdatedAt: new Date() })
    .where(eq(hubProject.id, ctx.projectId));
  // An upload session's branch was never pushed: nothing to clean up.
  if (ctx.token) await deleteBranchRef(ctx.token, ctx.owner, ctx.repo, session.branch);
  // The hub bell for the rest of the team (not the person who published).
  if (changed) {
    void notify(
      { projectId: ctx.projectId, exceptUserId: ctx.user.id },
      notificationTemplates["publish.done"].build({ sessionId: session.id, by: ctx.user.name || ctx.user.email || null })
    );
  }
  return { merged: changed, sha };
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
  if (!token && source === "installation") {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Token not found" });
  }
  return publishSession(
    { user: input.user, projectId: input.projectId, token, source, owner, repo },
    input.sessionId
  );
}
