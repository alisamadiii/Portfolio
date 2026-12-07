import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { agencyRateLimit, hubChatConversation, hubChatMessage } from "@workspace/drizzle/schema";

// Abuse limits for the public widget: per-visitor and per-site message
// windows (shared Postgres counter, like the lead forms), a daily token
// budget per project, and the plan's conversations-per-day cap. Pure math in
// `windowKey`, the UTC window helpers and `chatLimitReached`, tested.

// ─── UTC windows (every daily/monthly limit resets at UTC midnight) ───

export const utcDayStart = (now = new Date()): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export const nextUtcDayStart = (now = new Date()): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));

export const utcMonthStart = (now = new Date()): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

export const nextUtcMonthStart = (now = new Date()): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

/**
 * Whether the plan's conversations-per-day cap blocks this message. Only the
 * FIRST visitor message of a conversation is ever blocked: an open chat keeps
 * working, the hub Test chat (sandbox) never counts, null = unlimited.
 */
export const chatLimitReached = (input: {
  sandbox: boolean;
  messageCount: number;
  used: number;
  limit: number | null;
}): boolean => {
  if (input.sandbox || input.messageCount > 0 || input.limit === null) return false;
  return input.used >= input.limit;
};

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

/**
 * Real conversations started since midnight UTC: non-sandbox rows with at
 * least one visitor message (a row is created when the widget opens, so empty
 * rows don't count). This is what the plan's chatConversationsPerDay caps.
 */
export async function conversationsToday(projectId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(hubChatConversation)
    .where(
      and(
        eq(hubChatConversation.projectId, projectId),
        eq(hubChatConversation.sandbox, false),
        sql`${hubChatConversation.messageCount} > 0`,
        gte(hubChatConversation.createdAt, utcDayStart())
      )
    );
  return row?.n ?? 0;
}

/** Tokens the project spent since midnight UTC. */
export async function tokensToday(projectId: string): Promise<number> {
  const start = utcDayStart();
  const [row] = await db
    .select({
      n: sql<number>`coalesce(sum(coalesce(${hubChatMessage.inputTokens},0) + coalesce(${hubChatMessage.outputTokens},0)),0)::int`,
    })
    .from(hubChatMessage)
    .where(and(eq(hubChatMessage.projectId, projectId), gte(hubChatMessage.createdAt, start), eq(hubChatMessage.role, "assistant")));
  return row?.n ?? 0;
}
