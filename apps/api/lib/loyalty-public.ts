import { NextResponse } from "next/server";

import { hostOf, isOriginAllowed } from "@workspace/trpc/lib/agency/origins";
import { loyaltyOpen } from "@workspace/trpc/lib/loyalty/members";
import { loyaltyProject, type LoyaltyProject } from "@workspace/trpc/lib/loyalty/settings";
import { urls } from "@workspace/ui/lib/company";

import { corsHeaders, isAllowedOrigin, parseProjectIdParam } from "@/lib/agency-public";

// ─── Shared plumbing for /api/loyalty/[projectId]/* ──────────────
// Behind public/loyalty-widget.js: the form on the client's website and the
// hosted sign-up page on the hub (/<project slug>). Same rules as the chat
// widget: the project's own domains, its extra allowed domains, or the hub.

export const LOYALTY_METHODS = "GET, POST, OPTIONS";

export const loyaltyHeaders = (req: Request) => corsHeaders(req.headers.get("origin"), LOYALTY_METHODS);

export const loyaltyJson = (req: Request, body: unknown, init: { status?: number; cache?: string } = {}) =>
  NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { ...loyaltyHeaders(req), ...(init.cache ? { "Cache-Control": init.cache } : {}) },
  });

export const loyaltyOptions = (req: Request) => new Response(null, { status: 204, headers: loyaltyHeaders(req) });

const HUB_HOST = hostOf(urls.cms);

export type LoyaltySite = Awaited<ReturnType<typeof loyaltyOpen>> & { project: LoyaltyProject; projectId: string; viaHub: boolean };

/** The project behind the request, or a Response refusing it (unknown project or foreign origin). */
export async function resolveLoyaltySite(req: Request, rawProjectId: string): Promise<LoyaltySite | Response> {
  const projectId = parseProjectIdParam(rawProjectId);
  if (!projectId) return loyaltyJson(req, { error: "Unknown business" }, { status: 404 });
  const project = await loyaltyProject(projectId);
  if (!project) return loyaltyJson(req, { error: "Unknown business" }, { status: 404 });
  const state = await loyaltyOpen(projectId);
  const origin = req.headers.get("origin");
  const host = hostOf(origin);
  const viaHub = Boolean(host && host === HUB_HOST);
  if (!viaHub && !isOriginAllowed(state.settings.allowedDomains, host) && !isAllowedOrigin(origin, project)) {
    return loyaltyJson(req, { error: "This website can't show the form yet. Add it under Loyalty › Share." }, { status: 403 });
  }
  return { ...state, project, projectId, viaHub };
}
