import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyMember } from "@workspace/drizzle/schema";
import { googleSaveLink, isGoogleWalletConfigured, upsertGoogleClass } from "@workspace/trpc/lib/loyalty/google-wallet";
import { reviewUrlFor } from "@workspace/trpc/lib/loyalty/members";
import { ensureLoyaltySettings, loyaltyProject, publishedDesign } from "@workspace/trpc/lib/loyalty/settings";
import { readMemberToken } from "@workspace/trpc/lib/loyalty/token";
import { urls } from "@workspace/ui/lib/company";

// GET: "Save to Google Wallet". Makes sure the project's class exists, then
// sends the customer to Google's save screen with the member's object in a
// signed JWT (Google creates it on first save).

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!isGoogleWalletConfigured()) return new Response("Google Wallet isn't set up yet.", { status: 503 });
  const payload = readMemberToken((await params).token);
  if (!payload) return new Response("This card link isn't valid.", { status: 404 });
  const member = await db.query.hubLoyaltyMember.findFirst({ where: eq(hubLoyaltyMember.id, payload.memberId) });
  if (!member) return new Response("This card doesn't exist anymore.", { status: 404 });
  const [settings, project] = await Promise.all([ensureLoyaltySettings(member.projectId), loyaltyProject(member.projectId)]);
  if (!project) return new Response("This card doesn't exist anymore.", { status: 404 });
  try {
    const design = publishedDesign(settings);
    await upsertGoogleClass(design, project, reviewUrlFor(project));
    const origins = [urls.cms, project.websiteUrl].filter((u): u is string => !!u).map((u) => new URL(u).origin);
    return NextResponse.redirect(await googleSaveLink(member, design, member.projectId, origins), 302);
  } catch (error) {
    console.error("[loyalty] Google save link failed", error);
    return new Response("Couldn't open Google Wallet. Try again in a moment.", { status: 500 });
  }
}
