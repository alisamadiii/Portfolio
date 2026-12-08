import { formConfig, memberCount, publishedDesign } from "@workspace/trpc/lib/loyalty/settings";

import { loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// GET: the published form + card look for loyalty-widget.js. Off (no plan or
// switched off) still answers 200 with enabled: false so the form can say so.

export const OPTIONS = loyaltyOptions;

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  const cap = site.entitlement.limits?.members ?? null;
  const full = cap != null && (await memberCount(site.projectId)) >= cap;
  const config = formConfig(publishedDesign(site.settings), site.project, { enabled: site.open, full });
  return loyaltyJson(req, config, { cache: "public, max-age=60, stale-while-revalidate=300" });
}
