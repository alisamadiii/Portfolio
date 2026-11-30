import "server-only";

import { eq } from "drizzle-orm";

import {
  agencyClient,
  hubProject,
  type CollaboratorRole,
} from "@workspace/drizzle/schema";

import { isAdminUser, roleAtLeast } from "../authz-shared";
import { getProjectTiers } from "../content-pilot";
import { installationCommitAuthor } from "../github-app";
import { projectDisplayName } from "../partners-shared";
import { TIER_LABELS, tierAllowsAi } from "../payment/tiers";
import { accessibleProjectsWhere } from "./accessible-projects";
import { collaboratorMatchesUser } from "./collaborator-access";
import { db } from "./db";
import {
  mcpExclusionReason,
  type McpExcludedProject,
  type McpProject,
  type McpProjectList,
} from "./mcp-shared";

export type McpUser = {
  id: string;
  email: string;
  name?: string | null;
  role?: string | null;
};

/**
 * The websites a hub user may edit through the MCP connector — the same set
 * `cms.repos.listMine` shows, narrowed to projects where the user can write
 * (content-editor or better) and the workspace tier (content-pilot) is Basic
 * or Pro. Pilot enforces the tier for everyone, so admins don't bypass it. Shaped for pilot's `open_preview`, which
 * forwards owner/repo/source/commit author to POST /api/v1/sessions exactly
 * like `previewSession.start` does.
 */
export async function listMcpProjects(user: McpUser): Promise<McpProject[]> {
  return (await listMcpProjectsDetailed(user)).projects;
}

/**
 * Same list plus every visible project that was left out and why (view-only
 * role, or a plan without AI chat). Pilot relays the reasons to the AI and
 * the consent page shows them, so an empty list is never a mystery.
 */
export async function listMcpProjectsDetailed(
  user: McpUser
): Promise<McpProjectList> {
  const isAdmin = isAdminUser(user);
  // Retry once: the shared Neon WebSocket pool can drop a query on cold start.
  const collaboratorsQuery = () =>
    db.query.hubCollaborator.findMany({ where: collaboratorMatchesUser(user) });
  const collaborations = isAdmin
    ? null
    : await collaboratorsQuery().catch(collaboratorsQuery);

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
      accessibleProjectsWhere({
        isAdmin,
        collaborations,
        session: { user: { id: user.id } },
      })
    );
  if (!rows.length) return { projects: [], excluded: [] };

  const agencyOwned = new Set(
    (
      await db
        .select({ projectId: agencyClient.projectId })
        .from(agencyClient)
        .where(eq(agencyClient.userId, user.id))
    ).map((row) => row.projectId)
  );
  const roleFor = (row: {
    id: string;
    githubConnectedUserId: string | null;
  }): CollaboratorRole =>
    isAdmin || row.githubConnectedUserId === user.id || agencyOwned.has(row.id)
      ? "full-access"
      : (collaborations?.find((c) => c.projectId === row.id)?.role ??
        "view-only");

  const withRole = rows.map((row) => ({ row, role: roleFor(row) }));
  const editable = withRole.filter(({ role }) =>
    roleAtLeast(role, "content-editor")
  );
  const excluded: McpExcludedProject[] = withRole
    .filter(({ role }) => !roleAtLeast(role, "content-editor"))
    .map(({ row }) => ({
      id: row.id,
      name: projectDisplayName(row),
      reason: "role",
      plan: "",
    }));
  if (!editable.length) return { projects: [], excluded };

  const tiers = await getProjectTiers(editable.map(({ row }) => row.id));
  const entitled = editable.filter(({ row }) => {
    const tier = tiers[row.id] ?? "free";
    const reason = mcpExclusionReason({
      isAdmin,
      canEdit: true,
      hasAiChat: tierAllowsAi(tier),
    });
    if (reason)
      excluded.push({
        id: row.id,
        name: projectDisplayName(row),
        reason,
        plan: TIER_LABELS[tier],
      });
    return !reason;
  });

  const uploadAuthor = user.email
    ? {
        commitAuthorName: user.name || user.email,
        commitAuthorEmail: user.email,
      }
    : {};

  const projects = await Promise.all(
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
  return { projects, excluded };
}

const isHttpUrl = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
};
