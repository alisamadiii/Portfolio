import { z } from "zod";

import { memberById, verifyLoginCode } from "@workspace/trpc/lib/loyalty/members";
import { applePassUrl, cardUrl, readMemberToken } from "@workspace/trpc/lib/loyalty/token";

import { clientIp, isRateLimited } from "@/lib/agency-public";
import { loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// POST: the emailed code → the member's card link.

export const OPTIONS = loyaltyOptions;

const bodySchema = z.object({ email: z.string().trim().email().max(200), code: z.string().trim().regex(/^\d{6}$/) });

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  if (await isRateLimited(`loyalty-verify:${site.projectId}:${clientIp(req)}`, 10)) {
    return loyaltyJson(req, { error: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return loyaltyJson(req, { error: "Enter the 6-digit code from the email." }, { status: 400 });
  const token = await verifyLoginCode(site.projectId, parsed.data.email, parsed.data.code);
  if (!token) return loyaltyJson(req, { error: "That code didn't work. Check it or ask for a new one." }, { status: 400 });
  const memberId = readMemberToken(token)!.memberId;
  const member = await memberById(site.projectId, memberId);
  return loyaltyJson(req, {
    name: member?.name ?? "",
    stamps: member?.stamps ?? 0,
    walletStatus: member?.walletStatus ?? "not_added",
    cardUrl: cardUrl(memberId, site.project.slug),
    passUrl: applePassUrl(memberId),
    token,
  });
}
