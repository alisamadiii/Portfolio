import "server-only";

import { eq } from "drizzle-orm";

import { agencyClient, hubProject, type CollaboratorRole } from "@workspace/drizzle/schema";

import { isAdminUser, roleAtLeast } from "../authz-shared";
import { installationCommitAuthor } from "../github-app";
import { projectDisplayName } from "../partners-shared";
import { getEntitlements } from "../payment/entitlements";
import { canUse } from "../payment/plans";
import { accessibleProjectsWhere } from "./accessible-projects";
import { collaboratorMatchesUser } from "./collaborator-access";
import { db } from "./db";
import type { McpProject } from "./mcp-shared";

export type McpUser = {
  id: string;
  email: string;
  name?: string | null;
  role?: string | null;
};

/**
 * The websites a hub user may edit through the MCP connector — the same set
 * `cms.repos.listMine` shows, narrowed to projects where the user can write
 * (content-editor or better) and the plan includes AI chat (admins pass the
 * plan gate, as in requireFeature). Shaped for pilot's `open_preview`, which
 * forwards owner/repo/source/commit author to POST /api/v1/sessions exactly
 * like `previewSession.start` does.
 */
export async function listMcpProjects(user: McpUser): Promise<McpProject[]> {
  const isAdmin = isAdminUser(user);
  // Retry once: the shared Neon WebSocket pool can drop a query on cold start.
  const collaboratorsQuery = () =>
    db.query.hubCollaborator.findMany({ where: collaboratorMatchesUser(user) });
  const collaborations = isAdmin ? null : await collaboratorsQuery().catch(collaboratorsQuery);

  const rows = await db
    .select({
      id: hubProject.id,
      owner: hubProject.owner,
      repo: hubProject.repo,
      source: hubProject.source,
      websiteUrl: hubProject.websiteUrl,
      netlifySiteUrl: hubProject.netlifySiteUrl,
      name: hubProject.name,
      githubConnectedUserId: hubProject.githubConnectedUserId,
    })
    .from(hubProject)
    .where(
      accessibleProjectsWhere({ isAdmin, collaborations, session: { user: { id: user.id } } })
    );
  if (!rows.length) return [];

  const agencyOwned = new Set(
    (
      await db
        .select({ projectId: agencyClient.projectId })
        .from(agencyClient)
        .where(eq(agencyClient.userId, user.id))
    ).map((row) => row.projectId)
  );
  const roleFor = (row: { id: string; githubConnectedUserId: string | null }): CollaboratorRole =>
    isAdmin || row.githubConnectedUserId === user.id || agencyOwned.has(row.id)
      ? "full-access"
      : (collaborations?.find((c) => c.projectId === row.id)?.role ?? "view-only");

  const editable = rows
    .map((row) => ({ row, role: roleFor(row) }))
    .filter(({ role }) => roleAtLeast(role, "content-editor"));
  if (!editable.length) return [];

  const entitlements = await getEntitlements(editable.map(({ row }) => row.id));
  const entitled = editable.filter((_, index) =>
    canUse(entitlements[index], "ai-chat", { isAdmin })
  );

  const uploadAuthor = user.email
    ? { commitAuthorName: user.name || user.email, commitAuthorEmail: user.email }
    : {};

  return Promise.all(
    entitled.map(async ({ row, role }): Promise<McpProject> => {
      const author =
        row.source === "upload"
          ? uploadAuthor
          : await installationCommitAuthor(row.owner, row.repo).then((a) =>
              a ? { commitAuthorName: a.name, commitAuthorEmail: a.email } : {}
            );
      const website = row.websiteUrl ?? row.netlifySiteUrl ?? null;
      return {
        id: row.id,
        name: projectDisplayName(row),
        owner: row.owner,
        repo: row.repo,
        source: row.source === "upload" ? "upload" : "github",
        ...author,
        ...(website && isHttpUrl(website) ? { websiteUrl: website } : {}),
        canPublish: role === "full-access",
      };
    })
  );
}

const isHttpUrl = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
};
