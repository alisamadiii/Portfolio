import "server-only";

import { and, eq, isNotNull, or, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { agencyClient, hubCollaborator, hubProject, user } from "@workspace/drizzle/schema";

// The fallback recipient when notifyEmail is empty: the project owner's
// account email, else the agency row's owner (what the form routes use).
export async function projectOwnerEmail(projectId: string): Promise<string | null> {
  const [owner] = await db
    .select({ email: user.email })
    .from(hubProject)
    .innerJoin(user, eq(user.id, hubProject.githubConnectedUserId))
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (owner) return owner.email;
  const [agencyOwner] = await db
    .select({ email: user.email })
    .from(agencyClient)
    .innerJoin(user, eq(user.id, agencyClient.userId))
    .where(eq(agencyClient.projectId, projectId))
    .limit(1);
  return agencyOwner?.email ?? null;
}

/** Where a project's notifications go: its notify address, else the owner. */
export async function projectNotifyEmail(projectId: string): Promise<string | null> {
  const [row] = await db
    .select({ notifyEmail: hubProject.notifyEmail })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  return row?.notifyEmail || (await projectOwnerEmail(projectId));
}

/**
 * Every account with access to the project: the owner (importer + agency
 * client) and the collaborators bound to an account. Admins aren't included.
 */
export async function projectMemberUserIds(projectId: string): Promise<string[]> {
  const [project, agencyOwners, collaborators] = await Promise.all([
    db
      .select({ userId: hubProject.githubConnectedUserId })
      .from(hubProject)
      .where(eq(hubProject.id, projectId))
      .limit(1),
    db.select({ userId: agencyClient.userId }).from(agencyClient).where(eq(agencyClient.projectId, projectId)),
    db
      .select({ userId: hubCollaborator.userId })
      .from(hubCollaborator)
      .where(and(eq(hubCollaborator.projectId, projectId), isNotNull(hubCollaborator.userId))),
  ]);
  const ids = [...project, ...agencyOwners, ...collaborators].flatMap((r) => (r.userId ? [r.userId] : []));
  return [...new Set(ids)];
}

/** The projects a user is a member of (owner, agency client, collaborator): the reverse of projectMemberUserIds. */
export async function userMemberProjects(userId: string): Promise<{ id: string; name: string }[]> {
  const name = sql<string>`coalesce(${hubProject.name}, ${hubProject.repo})`;
  const rows = await db
    .selectDistinct({ id: hubProject.id, name })
    .from(hubProject)
    .leftJoin(agencyClient, eq(agencyClient.projectId, hubProject.id))
    .leftJoin(hubCollaborator, eq(hubCollaborator.projectId, hubProject.id))
    .where(
      or(
        eq(hubProject.githubConnectedUserId, userId),
        eq(agencyClient.userId, userId),
        eq(hubCollaborator.userId, userId)
      )
    );
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}
