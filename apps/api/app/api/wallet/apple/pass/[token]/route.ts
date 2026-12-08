import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyMember } from "@workspace/drizzle/schema";
import { isAppleWalletConfigured } from "@workspace/trpc/lib/loyalty/apple-pass";
import { readMemberToken } from "@workspace/trpc/lib/loyalty/token";

import { passResponse } from "@/lib/apple-wallet";

// GET: "Add to Apple Wallet". The member's signed link (from the card page or
// the widget) downloads the .pkpass; Safari hands it to Wallet. No app.

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!isAppleWalletConfigured()) return new Response("Apple Wallet isn't set up yet.", { status: 503 });
  const payload = readMemberToken((await params).token);
  if (!payload) return new Response("This card link isn't valid.", { status: 404 });
  const member = await db.query.hubLoyaltyMember.findFirst({ where: eq(hubLoyaltyMember.id, payload.memberId) });
  if (!member) return new Response("This card doesn't exist anymore.", { status: 404 });
  try {
    return await passResponse(member);
  } catch (error) {
    console.error("[loyalty] Apple pass build failed", error);
    return new Response("Couldn't make the card. Try again in a moment.", { status: 500 });
  }
}
