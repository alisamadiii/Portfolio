import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyDevice, hubLoyaltyMember, hubLoyaltySettings } from "@workspace/drizzle/schema";
import { applePassTypeId } from "@workspace/trpc/lib/loyalty/apple-pass";
import { latestMessageTimes } from "@workspace/trpc/lib/loyalty/messages";

// Apple pass web service: after a push, Wallet asks which of this device's
// passes changed since its last tag. Tag = newest change in epoch ms (a
// member's stamps, the card's last Publish, or the newest Wallet message).

export async function GET(req: Request, { params }: { params: Promise<{ device: string; passType: string }> }) {
  const { device, passType } = await params;
  if (passType !== applePassTypeId()) return new Response(null, { status: 404 });
  const since = Number(new URL(req.url).searchParams.get("passesUpdatedSince") ?? "0") || 0;
  const rows = await db
    .select({
      serial: hubLoyaltyMember.serial,
      projectId: hubLoyaltyMember.projectId,
      memberUpdated: hubLoyaltyMember.updatedAt,
      published: hubLoyaltySettings.publishedAt,
    })
    .from(hubLoyaltyDevice)
    .innerJoin(hubLoyaltyMember, eq(hubLoyaltyMember.serial, hubLoyaltyDevice.serial))
    .leftJoin(hubLoyaltySettings, eq(hubLoyaltySettings.projectId, hubLoyaltyMember.projectId))
    .where(eq(hubLoyaltyDevice.deviceId, device));
  if (!rows.length) return new Response(null, { status: 404 });
  const messages = await latestMessageTimes([...new Set(rows.map((r) => r.projectId))]);
  const withTime = rows.map((r) => ({
    serial: r.serial,
    at: Math.max(r.memberUpdated.getTime(), r.published?.getTime() ?? 0, messages.get(r.projectId) ?? 0),
  }));
  const changed = withTime.filter((r) => r.at > since);
  if (!changed.length) return new Response(null, { status: 204 });
  return NextResponse.json({ serialNumbers: changed.map((r) => r.serial), lastUpdated: String(Math.max(...withTime.map((r) => r.at))) });
}
