import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject } from "@workspace/drizzle/schema";
import { verifyScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { hostOf, isOriginAllowed } from "@workspace/trpc/lib/agency/origins";
import { chatSettingsBySiteKey, ensureChatSettings, type ChatSettingsRow } from "@workspace/trpc/lib/ai-chat/settings";
import { CHAT_SANDBOX_SCOPE, SITE_KEY_RE } from "@workspace/trpc/lib/ai-chat/shared";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";

import { corsHeaders, isAllowedOrigin } from "@/lib/agency-public";

// ─── Shared plumbing for /api/widget/* ───────────────────────────
// Every widget route resolves the site key (or a hub sandbox token) to a
// project + settings, checks the plan, the Origin and whether the chat is on.

export const WIDGET_METHODS = "GET, POST, OPTIONS";

export type WidgetSite = {
  settings: ChatSettingsRow;
  project: { id: string; name: string | null; websiteUrl: string | null; origins: string[] | null; logoKey: string | null };
  sandbox: boolean;
};

export const widgetHeaders = (req: Request) => corsHeaders(req.headers.get("origin"), WIDGET_METHODS);

export const widgetJson = (req: Request, body: unknown, init: { status?: number; cache?: string } = {}) =>
  NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { ...widgetHeaders(req), ...(init.cache ? { "Cache-Control": init.cache } : {}) },
  });

export async function widgetOptions(req: Request) {
  return new Response(null, { status: 204, headers: widgetHeaders(req) });
}

/**
 * Resolve the request to a site. `site` = public site key (origin-checked),
 * `token` = hub sandbox token (draft settings, dry-run tools). Returns a
 * Response when the request must be refused.
 */
export async function resolveWidgetSite(
  req: Request,
  input: { site?: string | null; token?: string | null }
): Promise<WidgetSite | Response> {
  const headers = widgetHeaders(req);
  const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers });

  let settings: ChatSettingsRow | undefined;
  let sandbox = false;
  if (input.token) {
    const payload = verifyScopedToken<{ projectId: string }>(input.token, CHAT_SANDBOX_SCOPE, process.env.EDIT_TOKEN_SECRET, { maxTtlSeconds: 3 * 60 * 60 });
    if (!payload) return refuse(401, "Test session expired. Reopen the test chat.");
    settings = await ensureChatSettings(payload.projectId);
    sandbox = true;
  } else {
    const site = input.site?.trim() ?? "";
    if (!SITE_KEY_RE.test(site)) return refuse(404, "Unknown site");
    settings = await chatSettingsBySiteKey(site);
  }
  if (!settings) return refuse(404, "Unknown site");

  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { id: true, name: true, websiteUrl: true, origins: true, logoKey: true },
  });
  if (!project) return refuse(404, "Unknown site");

  if (!sandbox) {
    if (!(await projectsAllowingApp([project.id], "ai-chat")).has(project.id)) return refuse(404, "Unknown site");
    const origin = req.headers.get("origin");
    const extra = isOriginAllowed(settings.allowedDomains, hostOf(origin));
    if (!extra && !isAllowedOrigin(origin, project)) return refuse(403, "Origin not allowed");
  }
  return { settings, project, sandbox };
}

export const visitorIdOk = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);

export const uuidOk = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
