import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubNotification, hubProject, user } from "@workspace/drizzle/schema";

import { projectMemberUserIds } from "../project-owner";
import { publicObjectUrl } from "../r2";
import { publishNotification } from "./bus";
import type { NotifyInput } from "./templates";
import type { NotificationItem } from "./types";

export type { NotifyInput };

// The one way to create a hub notification. Anything in the api (tRPC,
// crons, webhooks) calls it, with a builder from templates.ts:
//
//   void notify({ projectId }, notificationTemplates["lead.form"].build({ ... }));
//
// { projectId }: about a project, goes to everyone with access to it
//   (exceptUserId: skip the person who did it, e.g. who published).
// { userId } / { email }: about one account (an email with no account = no-op).
// { userId, projectId }: one person, shown as about that project (admin tester).
// Never throws: a failed notification must not break the action behind it.

export type NotifyTarget =
  | { projectId: string; userId?: undefined; exceptUserId?: string | null }
  | { userId: string; projectId?: string | null }
  | { email: string };

/** Project label shown on a notification row (name, else the repo). */
export const projectNameSql = sql<string>`coalesce(${hubProject.name}, ${hubProject.repo})`;

async function recipients(to: NotifyTarget): Promise<string[]> {
  if ("userId" in to && to.userId) return [to.userId];
  if ("projectId" in to && to.projectId) {
    const ids = await projectMemberUserIds(to.projectId);
    const except = "exceptUserId" in to ? to.exceptUserId : null;
    return except ? ids.filter((id) => id !== except) : ids;
  }
  if (!("email" in to)) return [];
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${to.email.trim().toLowerCase()}`)
    .limit(1);
  return row ? [row.id] : [];
}

export async function notify(to: NotifyTarget, input: NotifyInput): Promise<void> {
  try {
    const userIds = await recipients(to);
    if (userIds.length === 0) return;
    const projectId = "projectId" in to ? (to.projectId ?? null) : null;

    const rows = await db
      .insert(hubNotification)
      .values(
        userIds.map((userId) => ({
          userId,
          projectId,
          type: input.type,
          title: input.title,
          body: input.body ?? null,
          imageUrl: input.imageUrl ?? null,
          href: input.href ?? null,
          data: input.data ?? null,
          dedupeKey: input.dedupeKey ?? null,
        }))
      )
      .onConflictDoNothing()
      .returning();
    if (rows.length === 0) return;

    const [project] = projectId
      ? await db
          .select({ name: projectNameSql, logoKey: hubProject.logoKey })
          .from(hubProject)
          .where(eq(hubProject.id, projectId))
          .limit(1)
      : [];

    for (const row of rows) {
      publishNotification(row.userId, toItem(row, project ?? null));
    }
  } catch (error) {
    console.error("[notify] failed", input.type, error);
  }
}

export function toItem(
  row: typeof hubNotification.$inferSelect,
  project: { name: string | null; logoKey: string | null } | null
): NotificationItem {
  return {
    id: row.id,
    projectId: row.projectId,
    projectName: project?.name ?? null,
    projectLogoUrl: publicObjectUrl(project?.logoKey ?? null),
    type: row.type,
    title: row.title,
    body: row.body,
    imageUrl: row.imageUrl,
    href: row.href,
    data: row.data ?? null,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
