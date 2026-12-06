import { and, eq, isNull, ne, sql, type SQL } from "drizzle-orm";

import { agencyLead, hubChatConversation } from "@workspace/drizzle/schema";

// "Needs reply", computed at read time (no cron):
//  1. handoff: a non-sandbox, non-closed chat whose needs_reply_at is set
//     (the assistant asked for a person, or the visitor wrote while a person
//     held the chat and nobody answered);
//  2. not_contacted: a form / manual / Wix lead still New, never replied to,
//     older than the project's window.
// Spam never counts. The same rules drive the list filter, the sidebar badge
// and the Insights numbers.

export type NeedsReplySettings = { notContactedMinutes: number; flagHandoffs: boolean };

export const NOT_CONTACTED_SOURCES = ["form", "manual", "wix", "booking"] as const;

/** Chat-side rule as a SQL predicate on hub_chat_conversation. */
export const chatNeedsReply = (settings: NeedsReplySettings): SQL | undefined =>
  settings.flagHandoffs
    ? and(sql`${hubChatConversation.needsReplyAt} is not null`, ne(hubChatConversation.status, "closed"), eq(hubChatConversation.sandbox, false))
    : sql`false`;

/** Form-side rule as a SQL predicate on agency_lead. */
export const leadNotContacted = (settings: NeedsReplySettings): SQL =>
  and(
    sql`${agencyLead.source} in ('form','manual','wix','booking')`,
    eq(agencyLead.status, "new"),
    isNull(agencyLead.repliedAt),
    sql`${agencyLead.createdAt} < now() - make_interval(mins => ${settings.notContactedMinutes}::int)`
  )!;

/** A contact needs a reply: its own form rule, or any linked chat on the chat rule. */
export const leadNeedsReply = (settings: NeedsReplySettings): SQL =>
  sql`(${leadNotContacted(settings)} or exists (select 1 from ${hubChatConversation} where ${hubChatConversation.leadId} = ${agencyLead.id} and ${chatNeedsReply(settings)}))`;

/** Pure version of the two rules for unit tests and for rows already in memory. */
export const needsReplyFor = (
  input: {
    lead?: { source: string; status: string; repliedAt: Date | null; createdAt: Date } | null;
    conversations?: { needsReplyAt: Date | null; status: string; sandbox: boolean }[];
  },
  settings: NeedsReplySettings,
  now = new Date()
): "handoff" | "not_contacted" | null => {
  if (input.lead?.status === "spam") return null;
  if (settings.flagHandoffs && (input.conversations ?? []).some((c) => c.needsReplyAt && c.status !== "closed" && !c.sandbox)) return "handoff";
  const l = input.lead;
  if (
    l &&
    (NOT_CONTACTED_SOURCES as readonly string[]).includes(l.source) &&
    l.status === "new" &&
    !l.repliedAt &&
    now.getTime() - l.createdAt.getTime() > settings.notContactedMinutes * 60_000
  )
    return "not_contacted";
  return null;
};
