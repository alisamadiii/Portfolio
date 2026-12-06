import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubInboxSettings } from "@workspace/drizzle/schema";

export type InboxSettingsRow = typeof hubInboxSettings.$inferSelect;

export const NOT_CONTACTED_WINDOWS = [30, 60, 120, 240, 1440] as const;

/** The project's Inbox settings, created with defaults on first read. */
export async function ensureInboxSettings(projectId: string): Promise<InboxSettingsRow> {
  const existing = await db.query.hubInboxSettings.findFirst({ where: eq(hubInboxSettings.projectId, projectId) });
  if (existing) return existing;
  const [row] = await db.insert(hubInboxSettings).values({ projectId }).onConflictDoNothing({ target: hubInboxSettings.projectId }).returning();
  if (row) return row;
  return (await db.query.hubInboxSettings.findFirst({ where: eq(hubInboxSettings.projectId, projectId) }))!;
}
