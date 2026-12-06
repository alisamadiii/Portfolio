import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { agencyRateLimit, hubChatMessage } from "@workspace/drizzle/schema";

// Abuse limits for the public widget: per-visitor and per-site message
// windows (shared Postgres counter, like the lead forms) and a daily token
// budget per project. Pure math in `windowKey`, tested.

export const VISITOR_PER_MINUTE = 20;
export const SITE_PER_MINUTE = 300;
export const CONVERSATIONS_PER_VISITOR_PER_HOUR = 10;

export const windowKey = (scope: string, id: string, windowMs: number, now = Date.now()) =>
  `chat:${scope}:${id}:${Math.floor(now / windowMs)}`;

/** Fixed window counter. True when `max` is exceeded. */
export async function overLimit(scope: string, id: string, max: number, windowMs: number): Promise<boolean> {
  const key = windowKey(scope, id, windowMs);
  const windowStart = new Date(Date.now() - windowMs);
  const [row] = await db
    .insert(agencyRateLimit)
    .values({ key, count: 1 })
    .onConflictDoUpdate({
      target: agencyRateLimit.key,
      set: {
        count: sql`case when ${agencyRateLimit.windowStart} < ${windowStart} then 1 else ${agencyRateLimit.count} + 1 end`,
        windowStart: sql`case when ${agencyRateLimit.windowStart} < ${windowStart} then now() else ${agencyRateLimit.windowStart} end`,
      },
    })
    .returning({ count: agencyRateLimit.count });
  return (row?.count ?? 0) > max;
}

/** Tokens the project spent since midnight UTC. */
export async function tokensToday(projectId: string): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({
      n: sql<number>`coalesce(sum(coalesce(${hubChatMessage.inputTokens},0) + coalesce(${hubChatMessage.outputTokens},0)),0)::int`,
    })
    .from(hubChatMessage)
    .where(and(eq(hubChatMessage.projectId, projectId), gte(hubChatMessage.createdAt, start), eq(hubChatMessage.role, "assistant")));
  return row?.n ?? 0;
}
