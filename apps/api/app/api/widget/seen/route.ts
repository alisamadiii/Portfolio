import { sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/pool";
import { hubChatSeen } from "@workspace/drizzle/schema";
import { overLimit } from "@workspace/trpc/lib/ai-chat/limits";
import { hostOf } from "@workspace/trpc/lib/agency/origins";

import { resolveWidgetSite, widgetJson, widgetOptions } from "@/lib/widget-public";

// POST /api/widget/seen { site, path } — one ping per page view, feeds the
// Install tab's "Installed on … · last seen N minutes ago on N pages".

const bodySchema = z.object({ site: z.string().max(40), path: z.string().max(300) });

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return widgetJson(req, { error: "Bad request" }, { status: 400 });
  const site = await resolveWidgetSite(req, { site: parsed.data.site });
  if (site instanceof Response) return site;
  const host = hostOf(req.headers.get("origin")) ?? hostOf(site.project.websiteUrl) ?? "unknown";
  if (await overLimit("seen", site.project.id, 600, 60_000)) return widgetJson(req, { ok: true });
  const path = parsed.data.path.split("?")[0]!.slice(0, 300) || "/";
  await db
    .insert(hubChatSeen)
    .values({ projectId: site.project.id, host, path })
    .onConflictDoUpdate({ target: [hubChatSeen.projectId, hubChatSeen.host, hubChatSeen.path], set: { lastSeenAt: sql`now()` } });
  return widgetJson(req, { ok: true });
}
