import "server-only";

import { createElement } from "react";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatConversation, hubProject } from "@workspace/drizzle/schema";
import { email } from "@workspace/email";
import ChatHandoffEmail from "@workspace/email/emails/chat-handoff";
import { urls } from "@workspace/ui/lib/company";

import { projectNotifyEmail } from "../project-owner";
import { publicObjectUrl } from "../r2";
import { hostOf } from "../agency/origins";
import { messagesFor, type ConversationRow } from "./conversations";

// Owner notifications: email only (the platform sends no SMS). One email per
// needs_reply transition. Sandbox chats and CHAT_EMAIL_DRY_RUN=1 never send.

export const emailDryRun = () => process.env.CHAT_EMAIL_DRY_RUN === "1";

export async function notifyHandoff(conversation: ConversationRow, reason: string): Promise<"sent" | "skipped" | "failed"> {
  if (conversation.sandbox || conversation.notifiedAt) return "skipped";
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, conversation.projectId),
    columns: { name: true, websiteUrl: true, logoKey: true },
  });
  const to = await projectNotifyEmail(conversation.projectId);
  const recent = (await messagesFor(conversation.id)).filter((m) => m.role === "visitor" || m.role === "assistant").slice(-6);
  const transcript = recent.map((m) => [m.role === "visitor" ? "Visitor" : "Assistant", m.text || "(buttons)"] as [string, string]);
  const conversationUrl = `${urls.cms}/p/${conversation.projectId}/inbox?c=${conversation.leadId ? `lead-${conversation.leadId}` : `chat-${conversation.id}`}`;
  const siteName = hostOf(project?.websiteUrl) ?? project?.name ?? "your website";
  if (emailDryRun()) {
    console.info(`[ai-chat] dry run: would email ${to ?? "(no address)"} about handoff in ${conversation.id}`);
    await db.update(hubChatConversation).set({ notifiedAt: new Date() }).where(eq(hubChatConversation.id, conversation.id));
    return "skipped";
  }
  if (!to) return "skipped";
  const result = await email.send({
    from: "AI chat <noreply@alisamadii.com>",
    to,
    subject: `${conversation.contactName ?? "A visitor"} is waiting in your website chat`,
    react: createElement(ChatHandoffEmail, {
      siteName,
      visitorName: conversation.contactName,
      reason,
      transcript,
      conversationUrl,
      logoUrl: publicObjectUrl(project?.logoKey),
    }),
  });
  if ("error" in result && result.error) return "failed";
  await db.update(hubChatConversation).set({ notifiedAt: new Date() }).where(eq(hubChatConversation.id, conversation.id));
  return "sent";
}
