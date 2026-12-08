import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyMember } from "@workspace/drizzle/schema";
import { applePassTypeId, buildApplePass, isAppleWalletConfigured } from "@workspace/trpc/lib/loyalty/apple-pass";
import { reviewUrlFor, type MemberRow } from "@workspace/trpc/lib/loyalty/members";
import { latestMessageAt } from "@workspace/trpc/lib/loyalty/messages";
import { ensureLoyaltySettings, loyaltyEntitlement, loyaltyProject, publishedDesign } from "@workspace/trpc/lib/loyalty/settings";

// ─── Apple Wallet pass web service plumbing ─────────────────────
// Wallet talks to /api/wallet/apple/v1/* with "Authorization: ApplePass
// <authenticationToken>" (the member's appleAuthToken baked into the pass).

/** The member a Wallet request is about, or a 401 Response. */
export async function authorizedMember(req: Request, passType: string, serial: string): Promise<MemberRow | Response> {
  if (!isAppleWalletConfigured() || passType !== applePassTypeId()) return new Response(null, { status: 401 });
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("ApplePass ") ? auth.slice("ApplePass ".length).trim() : "";
  if (!token) return new Response(null, { status: 401 });
  const member = await db.query.hubLoyaltyMember.findFirst({ where: eq(hubLoyaltyMember.serial, serial) });
  if (!member || member.appleAuthToken !== token) return new Response(null, { status: 401 });
  return member;
}

/** When the member's pass last changed: their stamps, or the card design. */
export async function passUpdatedAt(member: MemberRow): Promise<Date> {
  const settings = await ensureLoyaltySettings(member.projectId);
  const published = settings.publishedAt?.getTime() ?? 0;
  const message = (await latestMessageAt(member.projectId))?.getTime() ?? 0;
  return new Date(Math.max(member.updatedAt.getTime(), published, message));
}

/** The signed .pkpass for a member as a download response. */
export async function passResponse(member: MemberRow): Promise<Response> {
  const [settings, project, entitlement] = await Promise.all([
    ensureLoyaltySettings(member.projectId),
    loyaltyProject(member.projectId),
    loyaltyEntitlement(member.projectId),
  ]);
  if (!project) return new Response(null, { status: 404 });
  const buffer = await buildApplePass({
    member,
    design: publishedDesign(settings),
    project,
    limits: entitlement.limits,
    reviewUrl: reviewUrlFor(project),
    latestMessage: settings.latestMessage,
  });
  const updated = await passUpdatedAt(member);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": `attachment; filename="card.pkpass"`,
      "Last-Modified": updated.toUTCString(),
      "Cache-Control": "no-store",
    },
  });
}
