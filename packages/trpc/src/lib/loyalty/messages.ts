import "server-only";

import { and, count, desc, eq, gt, inArray, max } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyMember, hubLoyaltyMessage, hubLoyaltySettings } from "@workspace/drizzle/schema";

import { pushProjectPasses } from "./members";
import { ensureLoyaltySettings } from "./settings";

// Wallet messages (Messages tab, Pro and up): the text goes on the back of
// every pass with changeMessage "%@", so when each iPhone fetches the
// refreshed pass, Wallet shows the new text as a lock-screen notification.
// No email, no SMS. One per project per day, so it never turns into spam.

export const MESSAGE_GAP_MS = 24 * 60 * 60 * 1000;

/** Cards in Wallet right now (Apple registered a device for them). */
export async function walletCount(projectId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(hubLoyaltyMember)
    .where(and(eq(hubLoyaltyMember.projectId, projectId), eq(hubLoyaltyMember.walletStatus, "added")));
  return row?.n ?? 0;
}

export const listMessages = (projectId: string) =>
  db.select().from(hubLoyaltyMessage).where(eq(hubLoyaltyMessage.projectId, projectId)).orderBy(desc(hubLoyaltyMessage.sentAt)).limit(50);

/** When the next message may go out, or null if it can now. */
export async function nextMessageAt(projectId: string, now = new Date()): Promise<Date | null> {
  const [last] = await db
    .select({ at: hubLoyaltyMessage.sentAt })
    .from(hubLoyaltyMessage)
    .where(and(eq(hubLoyaltyMessage.projectId, projectId), gt(hubLoyaltyMessage.sentAt, new Date(now.getTime() - MESSAGE_GAP_MS))))
    .orderBy(desc(hubLoyaltyMessage.sentAt))
    .limit(1);
  return last ? new Date(last.at.getTime() + MESSAGE_GAP_MS) : null;
}

export type SendResult = { ok: true; recipients: number } | { ok: false; message: string };

/** `testing`: agency admins skip the daily limit so they can try it on their own iPhone. */
export async function sendMessage(projectId: string, body: string, userId: string, testing = false): Promise<SendResult> {
  const text = body.trim();
  if (!text) return { ok: false, message: "Write a message first." };
  const next = testing ? null : await nextMessageAt(projectId);
  if (next) return { ok: false, message: "One message a day. Try again tomorrow." };
  const recipients = await walletCount(projectId);
  await ensureLoyaltySettings(projectId);
  await db.insert(hubLoyaltyMessage).values({ projectId, body: text, sentBy: userId, recipients });
  await db.update(hubLoyaltySettings).set({ latestMessage: text }).where(eq(hubLoyaltySettings.projectId, projectId));
  void pushProjectPasses(projectId).catch((e) => console.error("[loyalty] message push failed", e));
  return { ok: true, recipients };
}

/** Newest message per project (the pass web service's "changed since" check). */
export async function latestMessageTimes(projectIds: string[]): Promise<Map<string, number>> {
  if (!projectIds.length) return new Map();
  const rows = await db
    .select({ projectId: hubLoyaltyMessage.projectId, at: max(hubLoyaltyMessage.sentAt) })
    .from(hubLoyaltyMessage)
    .where(inArray(hubLoyaltyMessage.projectId, projectIds))
    .groupBy(hubLoyaltyMessage.projectId);
  return new Map(rows.map((r) => [r.projectId, r.at ? new Date(r.at).getTime() : 0]));
}

export const latestMessageAt = async (projectId: string) => {
  const t = (await latestMessageTimes([projectId])).get(projectId);
  return t ? new Date(t) : null;
};
