import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject } from "@workspace/drizzle/schema";
import { verifyScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { hostOf, isOriginAllowed } from "@workspace/trpc/lib/agency/origins";
import { ensureChatSettings, type ChatSettingsRow } from "@workspace/trpc/lib/ai-chat/settings";
import { CHAT_SANDBOX_SCOPE } from "@workspace/trpc/lib/ai-chat/shared";
import { planAllowsApp } from "@workspace/trpc/lib/apps";
import { getEntitlement } from "@workspace/trpc/lib/payment/entitlements";
import type { Entitlement } from "@workspace/trpc/lib/payment/plans";

import { corsHeaders, isAllowedOrigin, parseProjectIdParam } from "@/lib/agency-public";

// ─── Shared plumbing for /api/widget/* ───────────────────────────
// Every widget route resolves the project id from the snippet (data-key, the
// same id the forms snippet uses) or a hub sandbox token to a project +
// settings, then checks the plan, the Origin and whether the chat is on.

export const WIDGET_METHODS = "GET, POST, OPTIONS";

export type WidgetSite = {
  settings: ChatSettingsRow;
  project: { id: string; name: string | null; websiteUrl: string | null; origins: string[] | null; logoKey: string | null };
  sandbox: boolean;
  /** The project's plan (limits live here); null for the hub Test chat, which is never capped. */
  entitlement: Entitlement | null;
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
 * Resolve the request to a site. `key` = the project id from the snippet
 * (origin-checked), `token` = hub sandbox token (draft settings, dry-run
 * tools). Returns a Response when the request must be refused.
 */
export async function resolveWidgetSite(
  req: Request,
  input: { key?: string | null; token?: string | null }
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
    const projectId = parseProjectIdParam(input.key?.trim() ?? "");
    if (!projectId) return refuse(404, "Unknown site");
    settings = await ensureChatSettings(projectId);
  }

  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, settings.projectId),
    columns: { id: true, name: true, websiteUrl: true, origins: true, logoKey: true },
  });
  if (!project) return refuse(404, "Unknown site");

  let entitlement: Entitlement | null = null;
  if (!sandbox) {
    // No admin bypass on a public route: the plan alone decides.
    entitlement = await getEntitlement(project.id);
    if (!planAllowsApp("inbox", entitlement)) return refuse(403, "Chat is not included in this website's plan");
    const origin = req.headers.get("origin");
    const extra = isOriginAllowed(settings.allowedDomains, hostOf(origin));
    if (!extra && !isAllowedOrigin(origin, project)) return refuse(403, "Origin not allowed");
  }
  return { settings, project, sandbox, entitlement };
}

export const visitorIdOk = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);

export const uuidOk = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
