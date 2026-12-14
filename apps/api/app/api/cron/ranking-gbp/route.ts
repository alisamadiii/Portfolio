import { NextResponse, type NextRequest } from "next/server";

import { canUse } from "@workspace/trpc/lib/payment/plans";
import { getEntitlements } from "@workspace/trpc/lib/payment/entitlements";
import { mapLimit } from "@workspace/trpc/lib/places";
import { connectedGbpProjects, syncGbp } from "@workspace/trpc/lib/ranking/server";

export const maxDuration = 300;

/**
 * Nightly Google Business Profile sync for Ranking: re-reads every connected
 * location whose project still has Ranking (Business or Managed plan), so the
 * 13 Google steps stay current without anyone opening the page. Triggered by
 * a Coolify scheduled task on the api service:
 *   curl -fsS -H "Authorization: Bearer $INTERNAL_API_SECRET" http://localhost:3000/api/cron/ranking-gbp
 * `?projectId=…` limits the run to one project (manual testing).
 */
export async function GET(request: NextRequest) {
  if (
    !process.env.INTERNAL_API_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.INTERNAL_API_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const only = request.nextUrl.searchParams.get("projectId");
  const connected = (await connectedGbpProjects()).filter((id) => !only || id === only);
  const allowed = (await getEntitlements(connected)).filter((e) => canUse(e, "local-seo")).map((e) => e.projectId);
  const results = await mapLimit(allowed, 3, async (projectId) => ({ projectId, ok: !!(await syncGbp(projectId)) }));
  return NextResponse.json({ synced: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).map((r) => r.projectId) });
}
