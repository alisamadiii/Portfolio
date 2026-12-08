import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject } from "@workspace/drizzle/schema";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";
import { loadWidgetPayload } from "@workspace/trpc/lib/review-widget";

import { corsHeaders, isAllowedOrigin, parseProjectIdParam } from "@/lib/agency-public";

// ─── Google reviews website widget ──────────────────────────────
// Public endpoint behind public/reviews-widget.js: the layout, color and
// theme the client picked in Google → Website widget, the listing summary
// and the reviews the website shows (same rules as the plain feed, see
// lib/review-widget). Only the project's own domains may read it. No
// reviews (not connected, nothing shown) = reviews: [] and the widget
// renders nothing. Cached one minute, so a Save in the hub shows up on the
// site right after.

const METHODS = "GET, OPTIONS";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 200, headers: corsHeaders(req.headers.get("origin"), METHODS) });
}

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdParam } = await params;
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin, METHODS);
  const notFound = () => NextResponse.json({ error: "Unknown project" }, { status: 404, headers });

  const projectId = parseProjectIdParam(projectIdParam);
  if (projectId === null) return notFound();
  const [project] = await db
    .select({ origins: hubProject.origins, websiteUrl: hubProject.websiteUrl })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!project) return notFound();
  if (!(await projectsAllowingApp([projectId], "google-reviews")).has(projectId)) return notFound();
  if (!isAllowedOrigin(origin, project)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  }

  const { autoShow: _autoShow, ...payload } = await loadWidgetPayload(projectId);
  return NextResponse.json(payload, { headers: { ...headers, "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
}
