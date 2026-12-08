import { reviewUrlFor } from "@workspace/trpc/lib/loyalty/members";
import { formConfig, memberCount, publishedDesign } from "@workspace/trpc/lib/loyalty/settings";

import { loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// GET: the published form + card look for loyalty-widget.js. Switched off
// still answers 200 with enabled: false so the form can say so; at the member
// cap (5 on the free tier) full: true.

export const OPTIONS = loyaltyOptions;

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  const cap = site.entitlement.limits.members;
  const full = cap != null && (await memberCount(site.projectId)) >= cap;
  const config = formConfig(publishedDesign(site.settings), site.project, { enabled: site.open, full, reviewUrl: reviewUrlFor(site.project) });
  return loyaltyJson(req, config, { cache: "public, max-age=60, stale-while-revalidate=300" });
}
