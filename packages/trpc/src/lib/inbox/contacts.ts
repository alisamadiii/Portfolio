import "server-only";

import { and, desc, eq, ne, or, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubChatConversation, hubContactEvent, type AgencyLeadSource, type ContactEventData, type ContactEventType } from "@workspace/drizzle/schema";

// One person = one agency_lead row (the "contact"). Chats link through
// hub_chat_conversation.lead_id; repeat forms, notes, calls and stage changes
// are hub_contact_event rows. Matching is by phone (last 10 digits, US
// default) first, then by lower-cased email, within one project.

export type LeadRow = typeof agencyLead.$inferSelect;

/** The last 10 digits of a phone number, or null when it has fewer than 7. */
export const phoneDigits = (raw: string | null | undefined): string | null => {
  // "ext 3" / "x12" suffixes are not part of the number.
  const digits = (raw ?? "").replace(/\b(?:ext\.?|extension|x)\s*\d+\s*$/i, "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  return digits.slice(-10);
};

export const normalizeEmail = (raw: string | null | undefined): string | null => {
  const v = (raw ?? "").trim().toLowerCase();
  return v.includes("@") ? v : null;
};

const phoneExpr = sql<string>`right(regexp_replace(coalesce(${agencyLead.phone}, ''), '\\D', '', 'g'), 10)`;

/** The project's existing contact for this phone or email (spam excluded, newest first). */
export async function matchContact(
  projectId: string,
  input: { phone?: string | null; email?: string | null },
  opts: { excludeId?: number } = {}
): Promise<LeadRow | null> {
  const digits = phoneDigits(input.phone);
  const email = normalizeEmail(input.email);
  if (!digits && !email) return null;
  const byPhone = digits ? sql`${phoneExpr} = ${digits} and length(${phoneExpr}) >= 7` : undefined;
  const byEmail = email ? sql`lower(${agencyLead.email}) = ${email}` : undefined;
  const rows = await db
    .select()
    .from(agencyLead)
    .where(
      and(
        eq(agencyLead.projectId, projectId),
        ne(agencyLead.status, "spam"),
        opts.excludeId ? ne(agencyLead.id, opts.excludeId) : undefined,
        byPhone && byEmail ? or(byPhone, byEmail) : (byPhone ?? byEmail)
      )
    )
    .orderBy(desc(agencyLead.createdAt))
    .limit(5);
  if (!rows.length) return null;
  // Phone beats email when both match different people.
  if (digits) {
    const p = rows.find((r) => phoneDigits(r.phone) === digits);
    if (p) return p;
  }
  return rows[0]!;
}

/** How a match was found, for the "Merged by phone number" label. */
export const matchedBy = (lead: Pick<LeadRow, "phone" | "email">, input: { phone?: string | null; email?: string | null }): "phone" | "email" => {
  const digits = phoneDigits(input.phone);
  return digits && phoneDigits(lead.phone) === digits ? "phone" : "email";
};

export async function addEvent(input: {
  projectId: string;
  leadId: number;
  conversationId?: string | null;
  type: ContactEventType;
  data?: ContactEventData;
  actor?: { id: string; name: string | null } | null;
  at?: Date;
}) {
  const [row] = await db
    .insert(hubContactEvent)
    .values({
      projectId: input.projectId,
      leadId: input.leadId,
      conversationId: input.conversationId ?? null,
      type: input.type,
      data: input.data ?? {},
      actorUserId: input.actor?.id ?? null,
      actorName: input.actor?.name?.trim() || (input.actor ? "The team" : null),
      ...(input.at ? { createdAt: input.at } : {}),
    })
    .returning();
  await touch(input.leadId, input.at);
  return row!;
}

/** Newest activity on the contact (drives the AI summary staleness and the list order). */
export const touch = (leadId: number, at: Date = new Date()) =>
  db
    .update(agencyLead)
    .set({ lastActivityAt: sql`greatest(coalesce(${agencyLead.lastActivityAt}, ${agencyLead.createdAt}), ${at})` })
    .where(eq(agencyLead.id, leadId));

/** Attach a chat to a contact (idempotent) and fill empty contact fields from the chat. */
export async function linkConversation(
  conversation: { id: string; projectId: string; leadId: number | null; contactName: string | null; contactPhone: string | null; contactEmail: string | null },
  lead: LeadRow,
  how: "phone" | "email" | "manual"
) {
  if (conversation.leadId === lead.id) return;
  await db.update(hubChatConversation).set({ leadId: lead.id }).where(eq(hubChatConversation.id, conversation.id));
  const fill: Partial<LeadRow> = {};
  if (!lead.name && conversation.contactName) fill.name = conversation.contactName;
  if (!lead.phone && conversation.contactPhone) fill.phone = conversation.contactPhone;
  if (!lead.email && conversation.contactEmail) fill.email = conversation.contactEmail;
  if (Object.keys(fill).length) await db.update(agencyLead).set(fill).where(eq(agencyLead.id, lead.id));
  await addEvent({ projectId: conversation.projectId, leadId: lead.id, conversationId: conversation.id, type: "chat_linked", data: { how } });
}

/** Create a contact. `source` decides the badge and the "First came from" line. */
export async function createContact(input: {
  projectId: string;
  source: AgencyLeadSource;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  message?: string | null;
  pageUrl?: string | null;
  channel?: LeadRow["channel"];
  formName?: string | null;
  externalId?: string | null;
}): Promise<LeadRow> {
  const [row] = await db
    .insert(agencyLead)
    .values({
      projectId: input.projectId,
      source: input.source,
      channel: input.channel ?? (input.source === "manual" ? "manual" : undefined),
      name: input.name?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      message: input.message?.trim() || null,
      pageUrl: input.pageUrl ?? null,
      formName: input.formName ?? null,
      externalId: input.externalId ?? null,
      lastActivityAt: new Date(),
    })
    .returning();
  return row!;
}

/** Match-or-create for a chat identity; links the conversation either way. Never for sandbox chats. */
export async function attachConversationIdentity(conversation: {
  id: string;
  projectId: string;
  sandbox: boolean;
  leadId: number | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
}): Promise<number | null> {
  if (conversation.sandbox || conversation.leadId) return conversation.leadId;
  const match = await matchContact(conversation.projectId, { phone: conversation.contactPhone, email: conversation.contactEmail });
  if (!match) return null;
  await linkConversation(conversation, match, matchedBy(match, { phone: conversation.contactPhone, email: conversation.contactEmail }));
  return match.id;
}
