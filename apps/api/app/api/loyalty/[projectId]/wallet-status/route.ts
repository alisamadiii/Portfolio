import { NextResponse } from "next/server";

import { memberById } from "@workspace/trpc/lib/loyalty/members";
import { readMemberToken } from "@workspace/trpc/lib/loyalty/token";

import { clientIp, isRateLimited } from "@/lib/agency-public";
import { loyaltyHeaders, loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// GET ?t=<member token>: is the card in Apple Wallet yet? The browser gets no
// event when someone taps Add; only Apple's device registration (the pass web
// service) tells us. The form polls this every 2 s for up to 20 s after the tap.

export const OPTIONS = loyaltyOptions;

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  const payload = readMemberToken(new URL(req.url).searchParams.get("t") ?? "");
  if (!payload) return loyaltyJson(req, { error: "Unknown card" }, { status: 404 });
  if (await isRateLimited(`loyalty-wallet:${payload.memberId}:${clientIp(req)}`, 120)) {
    return loyaltyJson(req, { error: "Too many tries." }, { status: 429 });
  }
  const member = await memberById(site.projectId, payload.memberId);
  if (!member) return loyaltyJson(req, { error: "Unknown card" }, { status: 404 });
  return NextResponse.json({ walletStatus: member.walletStatus, stamps: member.stamps }, { headers: { ...loyaltyHeaders(req), "Cache-Control": "no-store" } });
}
