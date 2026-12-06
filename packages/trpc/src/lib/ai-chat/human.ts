import "server-only";

import { and, eq, lt } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatConversation } from "@workspace/drizzle/schema";

import { appendMessage, type ConversationRow } from "./conversations";
import { HUMAN_AUTO_RETURN_MS } from "./shared";

// Human takeover: the owner's first reply (or "Take over chat") pauses the
// AI; "Hand back" or 30 minutes of owner silence resumes it. Each switch is
// a system row with a handoff part, which the widget shows as a centered line.

export async function takeOver(conversation: ConversationRow, user: { id: string; name: string | null }) {
  if (conversation.status === "human" && conversation.humanUserId === user.id) return conversation;
  const name = user.name?.trim() || "The team";
  const now = new Date();
  await db
    .update(hubChatConversation)
    .set({ status: "human", humanUserId: user.id, humanName: name, humanSince: now, outcome: conversation.outcome === "lead" ? "lead" : conversation.outcome, needsReplyAt: null })
    .where(eq(hubChatConversation.id, conversation.id));
  await appendMessage(conversation, { role: "system", text: `${name} joined`, parts: [{ type: "handoff", event: "joined", name }], authorUserId: user.id, authorName: name });
  return { ...conversation, status: "human" as const, humanUserId: user.id, humanName: name, humanSince: now };
}

export async function replyAsHuman(conversation: ConversationRow, user: { id: string; name: string | null }, text: string) {
  const current = await takeOver(conversation, user);
  const row = await appendMessage(conversation, {
    role: "human",
    text,
    authorUserId: user.id,
    authorName: current.humanName ?? user.name ?? "The team",
  });
  // A reply always clears "needs reply", even when the same person already held the chat.
  await db.update(hubChatConversation).set({ humanSince: new Date(), needsReplyAt: null, outcome: conversation.outcome === "needs_reply" ? "answered" : conversation.outcome }).where(eq(hubChatConversation.id, conversation.id));
  return row;
}

export async function handBack(conversation: ConversationRow) {
  if (conversation.status !== "human") return;
  await db
    .update(hubChatConversation)
    .set({ status: "ai", humanUserId: null, humanName: null, humanSince: null })
    .where(eq(hubChatConversation.id, conversation.id));
  await appendMessage(conversation, { role: "system", text: "Back to the assistant", parts: [{ type: "handoff", event: "left" }] });
}

/** Hand stale human chats back to the AI (owner silent for 30 min). Returns how many. */
export async function autoReturnStale(projectId?: string) {
  const cutoff = new Date(Date.now() - HUMAN_AUTO_RETURN_MS);
  const stale = await db.query.hubChatConversation.findMany({
    where: and(
      eq(hubChatConversation.status, "human"),
      lt(hubChatConversation.humanSince, cutoff),
      projectId ? eq(hubChatConversation.projectId, projectId) : undefined
    ),
  });
  for (const c of stale) await handBack(c);
  return stale.length;
}

export async function closeConversation(conversation: ConversationRow) {
  await db.update(hubChatConversation).set({ status: "closed", needsReplyAt: null }).where(eq(hubChatConversation.id, conversation.id));
}
