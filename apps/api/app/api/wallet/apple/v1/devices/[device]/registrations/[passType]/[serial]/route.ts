import { and, eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyDevice } from "@workspace/drizzle/schema";

import { authorizedMember } from "@/lib/apple-wallet";

// Apple pass web service: a device added (POST) or removed (DELETE) a pass.
// The push token is what apple-push.ts sends "this pass changed" to.

type Params = { params: Promise<{ device: string; passType: string; serial: string }> };

export async function POST(req: Request, { params }: Params) {
  const { device, passType, serial } = await params;
  const member = await authorizedMember(req, passType, serial);
  if (member instanceof Response) return member;
  const body = (await req.json().catch(() => null)) as { pushToken?: unknown } | null;
  const pushToken = typeof body?.pushToken === "string" ? body.pushToken.slice(0, 200) : null;
  if (!pushToken) return new Response(null, { status: 400 });
  const [created] = await db
    .insert(hubLoyaltyDevice)
    .values({ deviceId: device.slice(0, 200), pushToken, serial })
    .onConflictDoUpdate({ target: [hubLoyaltyDevice.deviceId, hubLoyaltyDevice.serial], set: { pushToken } })
    .returning({ createdAt: hubLoyaltyDevice.createdAt });
  // 201 = new registration, 200 = already registered.
  const fresh = created && Date.now() - created.createdAt.getTime() < 5_000;
  return new Response(null, { status: fresh ? 201 : 200 });
}

export async function DELETE(req: Request, { params }: Params) {
  const { device, passType, serial } = await params;
  const member = await authorizedMember(req, passType, serial);
  if (member instanceof Response) return member;
  await db.delete(hubLoyaltyDevice).where(and(eq(hubLoyaltyDevice.deviceId, device), eq(hubLoyaltyDevice.serial, serial)));
  return new Response(null, { status: 200 });
}
