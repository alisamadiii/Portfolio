import "server-only";

import { and, asc, desc, eq, gt, gte, ne, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubChatConversation,
  hubChatMessage,
  type ChatMessageRole,
} from "@workspace/drizzle/schema";

import { attachConversationIdentity } from "../inbox/contacts";
import { sanitizeParts, type Part } from "./types";

// Conversations + messages: the store both the widget routes and the hub
// read. Messages carry a per-conversation `seq` so the widget's events
// stream can resume from the last one it saw.

export type ConversationRow = typeof hubChatConversation.$inferSelect;
export type MessageRow = typeof hubChatMessage.$inferSelect;

const REUSE_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function startConversation(input: {
  projectId: string;
  visitorId: string;
  startPage: string | null;
  sandbox: boolean;
  /** "New chat" in the widget: close the visitor's open conversation and start another. */
  fresh?: boolean;
  identify?: { name?: string | null; phone?: string | null; email?: string | null } | null;
}): Promise<ConversationRow> {
  const since = new Date(Date.now() - REUSE_WINDOW_MS);
  if (input.fresh) {
    await db
      .update(hubChatConversation)
      .set({ status: "closed" })
      .where(and(eq(hubChatConversation.projectId, input.projectId), eq(hubChatConversation.visitorId, input.visitorId), ne(hubChatConversation.status, "closed")));
  }
  const open = await db.query.hubChatConversation.findFirst({
    where: and(
      eq(hubChatConversation.projectId, input.projectId),
      eq(hubChatConversation.visitorId, input.visitorId),
      eq(hubChatConversation.sandbox, input.sandbox),
      ne(hubChatConversation.status, "closed"),
      gte(hubChatConversation.lastMessageAt, since)
    ),
    orderBy: [desc(hubChatConversation.lastMessageAt)],
  });
  if (open && !input.sandbox) {
    if (input.identify) {
      await applyIdentify(open.id, input.identify);
      const fresh = (await db.query.hubChatConversation.findFirst({ where: eq(hubChatConversation.id, open.id) })) ?? open;
      // A known phone / email makes this chat part of that person's contact.
      await attachConversationIdentity(fresh);
      return (await db.query.hubChatConversation.findFirst({ where: eq(hubChatConversation.id, open.id) })) ?? fresh;
    }
    return open;
  }
  const [row] = await db
    .insert(hubChatConversation)
    .values({
      projectId: input.projectId,
      visitorId: input.visitorId,
      sandbox: input.sandbox,
      startPage: input.startPage,
      contactName: input.identify?.name?.trim() || null,
      contactPhone: input.identify?.phone?.trim() || null,
      contactEmail: input.identify?.email?.trim() || null,
    })
    .returning();
  if (input.identify && !input.sandbox) {
    await attachConversationIdentity(row!);
    return (await db.query.hubChatConversation.findFirst({ where: eq(hubChatConversation.id, row!.id) })) ?? row!;
  }
  return row!;
}

async function applyIdentify(id: string, identify: { name?: string | null; phone?: string | null; email?: string | null }) {
  const set: Partial<ConversationRow> = {};
  if (identify.name?.trim()) set.contactName = identify.name.trim();
  if (identify.phone?.trim()) set.contactPhone = identify.phone.trim();
  if (identify.email?.trim()) set.contactEmail = identify.email.trim();
  if (Object.keys(set).length) await db.update(hubChatConversation).set(set).where(eq(hubChatConversation.id, id));
}

/** The conversation, only when it belongs to this visitor (and project). */
export const conversationForVisitor = (id: string, projectId: string, visitorId: string) =>
  db.query.hubChatConversation.findFirst({
    where: and(eq(hubChatConversation.id, id), eq(hubChatConversation.projectId, projectId), eq(hubChatConversation.visitorId, visitorId)),
  });

export const conversationById = (id: string, projectId: string) =>
  db.query.hubChatConversation.findFirst({
    where: and(eq(hubChatConversation.id, id), eq(hubChatConversation.projectId, projectId)),
  });

export type NewMessage = {
  role: ChatMessageRole;
  text?: string;
  parts?: Part[];
  toolName?: string | null;
  toolInput?: unknown;
  toolOutput?: unknown;
  authorUserId?: string | null;
  authorName?: string | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheReadTokens?: number | null;
};

/** Insert with the next `seq`; bumps the conversation's counters. */
export async function appendMessage(conversation: Pick<ConversationRow, "id" | "projectId">, m: NewMessage): Promise<MessageRow> {
  const [row] = await db
    .insert(hubChatMessage)
    .values({
      conversationId: conversation.id,
      projectId: conversation.projectId,
      seq: sql`(select coalesce(max(${hubChatMessage.seq}), 0) + 1 from ${hubChatMessage} where ${hubChatMessage.conversationId} = ${conversation.id})`,
      role: m.role,
      text: m.text ?? "",
      parts: m.parts ?? [],
      toolName: m.toolName ?? null,
      toolInput: m.toolInput ?? null,
      toolOutput: m.toolOutput ?? null,
      authorUserId: m.authorUserId ?? null,
      authorName: m.authorName ?? null,
      model: m.model ?? null,
      inputTokens: m.inputTokens ?? null,
      outputTokens: m.outputTokens ?? null,
      cacheReadTokens: m.cacheReadTokens ?? null,
    })
    .returning();
  const countable = m.role === "visitor" || m.role === "assistant" || m.role === "human";
  await db
    .update(hubChatConversation)
    .set({
      lastMessageAt: new Date(),
      ...(countable ? { messageCount: sql`${hubChatConversation.messageCount} + 1` } : {}),
      ...(m.inputTokens ? { inputTokens: sql`${hubChatConversation.inputTokens} + ${m.inputTokens}` } : {}),
      ...(m.outputTokens ? { outputTokens: sql`${hubChatConversation.outputTokens} + ${m.outputTokens}` } : {}),
    })
    .where(eq(hubChatConversation.id, conversation.id));
  return row!;
}

export const messagesFor = (conversationId: string, afterSeq = 0) =>
  db.query.hubChatMessage.findMany({
    where: and(eq(hubChatMessage.conversationId, conversationId), gt(hubChatMessage.seq, afterSeq)),
    orderBy: [asc(hubChatMessage.seq)],
  });

/** What the widget may render: visitor / assistant / human / system rows with validated parts. */
export const widgetHistory = async (conversationId: string) =>
  (await messagesFor(conversationId))
    .filter((m) => m.role !== "tool")
    .map((m) => ({
      id: m.id,
      seq: m.seq,
      role: m.role as "visitor" | "assistant" | "human" | "system",
      name: m.authorName ?? undefined,
      text: m.text,
      parts: sanitizeParts(m.parts),
      at: m.createdAt.toISOString(),
    }));
