import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { agencyClient, hubProject, user } from "@workspace/drizzle/schema";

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
