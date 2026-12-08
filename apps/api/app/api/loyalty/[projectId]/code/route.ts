import { z } from "zod";

import { sendLoginCode } from "@workspace/trpc/lib/loyalty/members";

import { clientIp, isRateLimited } from "@/lib/agency-public";
import { loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// POST: "Already have a card?" emails a 6-digit code to a member. Always
// answers ok, member or not, so the form can't be used to test emails.

export const OPTIONS = loyaltyOptions;

const bodySchema = z.object({ email: z.string().trim().email().max(200) });

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  if (await isRateLimited(`loyalty-code:${site.projectId}:${clientIp(req)}`, 5)) {
    return loyaltyJson(req, { error: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return loyaltyJson(req, { error: "Check your email." }, { status: 400 });
  await sendLoginCode(site.projectId, parsed.data.email);
  return loyaltyJson(req, { ok: true });
}
