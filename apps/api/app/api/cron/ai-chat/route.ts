import { NextResponse, type NextRequest } from "next/server";
import { and, eq, lt } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubChatCatalog,
  hubChatConversation,
  hubChatKnowledgeSource,
  hubChatMessage,
  hubChatUnanswered,
  hubProject,
} from "@workspace/drizzle/schema";
import { syncFeedCatalog, syncShopifyCatalog } from "@workspace/trpc/lib/ai-chat/catalog";
import { autoReturnStale } from "@workspace/trpc/lib/ai-chat/human";
import { learnWebsite } from "@workspace/trpc/lib/ai-chat/knowledge";
import { RETENTION_DAYS } from "@workspace/trpc/lib/ai-chat/shared";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";

export const maxDuration = 300;

/**
 * AI chat tick (Coolify scheduled task on the api service, hourly):
 *   node -e "require('http').get({host:'localhost',port:3000,path:'/api/cron/ai-chat',headers:{authorization:'Bearer '+process.env.INTERNAL_API_SECRET}})"
 * - hands stale human chats back to the AI (30 min of owner silence)
 * - re-syncs feed and Shopify catalogs
 * - re-learns websites once a week (sources older than 7 days)
 * - deletes conversations past retention (12 months)
 * `?projectId=…` limits catalog + website work to one project.
 */
export async function GET(request: NextRequest) {
  if (!process.env.INTERNAL_API_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.INTERNAL_API_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const only = request.nextUrl.searchParams.get("projectId");
  const returned = await autoReturnStale(only ?? undefined);

  const catalogs = await db.query.hubChatCatalog.findMany({
    where: only ? eq(hubChatCatalog.projectId, only) : undefined,
  });
  const allowed = await projectsAllowingApp([...new Set(catalogs.map((c) => c.projectId))], "ai-chat");
  const synced: string[] = [];
  const failed: string[] = [];
  for (const c of catalogs) {
    if (!allowed.has(c.projectId) || c.provider === "manual") continue;
    try {
      if (c.provider === "feed") await syncFeedCatalog(c);
      else await syncShopifyCatalog(c);
      synced.push(c.id);
    } catch {
      failed.push(c.id);
    }
  }

  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const stale = await db
    .select({ projectId: hubChatKnowledgeSource.projectId, websiteUrl: hubProject.websiteUrl })
    .from(hubChatKnowledgeSource)
    .innerJoin(hubProject, eq(hubProject.id, hubChatKnowledgeSource.projectId))
    .where(and(eq(hubChatKnowledgeSource.type, "website"), lt(hubChatKnowledgeSource.updatedAt, weekAgo), only ? eq(hubChatKnowledgeSource.projectId, only) : undefined))
    .limit(5);
  const relearnAllowed = await projectsAllowingApp(stale.map((s) => s.projectId), "ai-chat");
  const relearned: string[] = [];
  for (const s of stale) {
    if (!relearnAllowed.has(s.projectId)) continue;
    await learnWebsite(s.projectId, s.websiteUrl);
    relearned.push(s.projectId);
  }

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000);
  const old = await db.query.hubChatConversation.findMany({ where: lt(hubChatConversation.lastMessageAt, cutoff), columns: { id: true }, limit: 500 });
  for (const c of old) {
    await db.delete(hubChatMessage).where(eq(hubChatMessage.conversationId, c.id));
    await db.delete(hubChatUnanswered).where(eq(hubChatUnanswered.conversationId, c.id));
    await db.delete(hubChatConversation).where(eq(hubChatConversation.id, c.id));
  }

  return NextResponse.json({ returned, synced: synced.length, failed, relearned, deleted: old.length });
}
