import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import {
  AGENCY_LEAD_STATUS_VALUES,
  agencyClient,
  agencyLead,
  hubChatConversation,
  hubChatMessage,
  hubChatUnanswered,
  hubContactEvent,
  hubInboxSettings,
  hubProject,
  type AgencyLeadStatus,
  type ContactEventData,
  type ContactEventType,
} from "@workspace/drizzle/schema";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { CHANNEL_LABELS, classifyLead } from "../lib/agency/lead-channel";
import { applyLeadUpdate, STAGE_LABELS } from "../lib/agency/lead-update";
import { hostOf } from "../lib/agency/origins";
import { conversationById, messagesFor } from "../lib/ai-chat/conversations";
import { handBack, replyAsHuman, takeOver } from "../lib/ai-chat/human";
import { ensureChatSettings } from "../lib/ai-chat/settings";
import { sanitizeText } from "../lib/ai-chat/shared";
import { sanitizeParts, type Part } from "../lib/ai-chat/types";
import { roleAtLeast } from "../lib/authz-shared";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import { resolveProjectRole } from "../lib/cms/project-access";
import { summarizeContact, type TimelineLine } from "../lib/inbox/ai";
import { addEvent, createContact, linkConversation, matchContact, matchedBy, touch, type LeadRow } from "../lib/inbox/contacts";
import { chatNeedsReply, leadNeedsReply, needsReplyFor } from "../lib/inbox/needs-reply";
import { NOT_CONTACTED_WINDOWS, ensureInboxSettings } from "../lib/inbox/settings";
import { requireApp } from "../lib/payment/entitlements";
import { ensureAgencyClient } from "./agency";

// Inbox: Leads + AI chat in one place, one contact per person. Contacts are
// agency_lead rows; chats link through hub_chat_conversation.lead_id; forms,
// notes, calls and stage changes are hub_contact_event rows. "Needs reply" is
// computed at read time (lib/inbox/needs-reply.ts). Specs:
// client-hub-design/inbox-handoff/.

const inboxProcedure = authenticatedProcedure
  .input(z.object({ projectId: z.string().uuid() }))
  .use(async ({ next, ctx, input }) => {
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, input.projectId),
      columns: { id: true, githubConnectedUserId: true, name: true, websiteUrl: true, origins: true, phone: true },
    });
    if (!project) throw new TRPCError({ code: "NOT_FOUND" });
    const role = await resolveProjectRole(ctx.session.user, { projectId: project.id, githubConnectedUserId: project.githubConnectedUserId });
    if (!role) throw new TRPCError({ code: "FORBIDDEN", message: "No access to this project." });
    await requireApp(ctx.session.user, input.projectId, "inbox");
    // Google Ads reporting needs the agency row; the Inbox itself does not.
    const client = (await db.query.agencyClient.findFirst({ where: eq(agencyClient.projectId, input.projectId) })) ?? null;
    return next({ ctx: { ...ctx, user: ctx.session.user, role, projectId: input.projectId, project, client } });
  });

// Replying, logging a call, changing a stage: anyone who can edit content.
const writeProcedure = inboxProcedure.use(async ({ next, ctx }) => {
  if (!roleAtLeast(ctx.role, "content-editor")) throw new TRPCError({ code: "FORBIDDEN", message: "You have view-only access." });
  return next({ ctx });
});

// Settings: full access, owner or admin.
const adminProcedure = inboxProcedure.use(async ({ next, ctx }) => {
  if (ctx.role !== "full-access" && !(await isProjectOwnerOrAdmin(ctx.session.user, ctx.projectId))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only full-access members can change Inbox settings." });
  }
  return next({ ctx });
});

const FILTERS = ["needs_reply", "new", "booked", "all", "spam"] as const;
export type InboxFilter = (typeof FILTERS)[number];
const STAGES = ["new", "contacted", "qualified", "won", "lost"] as const satisfies readonly AgencyLeadStatus[];

export type InboxSource = "chat" | "form" | "manual" | "wix" | "booking";
export type InboxStatus = "needs_reply" | "new" | "answered" | "contacted" | "booked" | "won" | "lost" | "spam";

const keySchema = z.string().regex(/^(lead-\d+|chat-[0-9a-f-]{36})$/);
const parseKey = (key: string): { kind: "lead"; id: number } | { kind: "chat"; id: string } =>
  key.startsWith("lead-") ? { kind: "lead", id: Number(key.slice(5)) } : { kind: "chat", id: key.slice(5) };

const actorOf = (user: { id: string; name?: string | null }) => ({ id: user.id, name: user.name ?? null });
const lastActivity = sql<Date>`coalesce(${agencyLead.lastActivityAt}, ${agencyLead.createdAt})`;
const channelOf = (lead: LeadRow) => lead.channel ?? classifyLead({ ...lead, siteHost: hostOf(lead.pageUrl) });
const statusOfLead = (status: AgencyLeadStatus): InboxStatus =>
  status === "qualified" ? "booked" : (status as InboxStatus);

const leadPreview = (lead: LeadRow) => {
  if (lead.message) return lead.message;
  const first = Object.values(lead.fields ?? {}).find(Boolean);
  if (first) return first;
  return lead.source === "manual" ? "Added by hand" : lead.formName ? `${lead.formName} submission` : "Form submission";
};

const leadFor = async (projectId: string, id: number) => {
  const lead = await db.query.agencyLead.findFirst({ where: and(eq(agencyLead.id, id), eq(agencyLead.projectId, projectId)) });
  if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Contact not found." });
  return lead;
};

/** Last visible message per conversation, one query. */
async function lastMessages(conversationIds: string[]) {
  if (!conversationIds.length) return new Map<string, string>();
  const rows = await db.execute<{ conversation_id: string; text: string }>(sql`
    select distinct on (conversation_id) conversation_id, text
    from ${hubChatMessage}
    where conversation_id in (${sql.join(conversationIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and role in ('visitor','assistant','human') and text <> ''
    order by conversation_id, seq desc
  `);
  return new Map(rows.rows.map((r) => [r.conversation_id, r.text]));
}

/** Everything in a contact's or visitor's timeline, as plain lines for the summary. */
const toLines = (items: TimelineItem[]): TimelineLine[] =>
  items.flatMap((it): TimelineLine[] => {
    const at = new Date(it.at);
    switch (it.type) {
      case "message":
        return it.text ? [{ who: it.role === "visitor" ? "Visitor" : it.role === "assistant" ? "Assistant" : it.role === "human" ? `Team (${it.name ?? "you"})` : "System", text: it.text, at }] : [];
      case "form":
        return [{ who: "Website form", text: [it.message, ...Object.entries(it.fields ?? {}).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join("; ") || it.formName || "submitted a form", at }];
      case "event":
        return [{ who: it.actorName ? `Team (${it.actorName})` : "System", text: eventText(it), at }];
      default:
        return [];
    }
  });

export type TimelineItem =
  | { type: "chat_start"; id: string; conversationId: string; page: string | null; at: string; status: "ai" | "human" | "closed" }
  | { type: "message"; id: string; conversationId: string; role: "visitor" | "assistant" | "human" | "system"; name: string | null; text: string; parts: Part[]; at: string }
  | { type: "form"; id: string; formName: string | null; page: string | null; fields: Record<string, string> | null; name: string | null; email: string | null; phone: string | null; message: string | null; at: string; first: boolean }
  | { type: "event"; id: string; kind: ContactEventType; data: ContactEventData; actorName: string | null; conversationId: string | null; at: string };

export const eventText = (e: { kind: ContactEventType; data: ContactEventData; actorName: string | null }): string => {
  const by = e.actorName ? ` by ${e.actorName}` : "";
  switch (e.kind) {
    case "stage":
      return `Stage changed to ${STAGE_LABELS[(e.data.to ?? "new") as AgencyLeadStatus] ?? e.data.to}${by}`;
    case "value":
      return `Job value set to $${((e.data.valueCents ?? 0) / 100).toLocaleString("en-US")}${by}`;
    case "note":
      return `Note${by}: ${e.data.text ?? ""}`;
    case "call":
      return `Called${by}`;
    case "text":
      return `Texted${by}`;
    case "replied":
      return `Marked replied${by}`;
    case "spam":
      return `Marked as spam${by}`;
    case "not_spam":
      return `Marked not spam${by}`;
    case "chat_linked":
      return e.data.how === "manual" ? `Chat added to this contact${by}` : `Merged by ${e.data.how === "phone" ? "phone number" : "email"}`;
    case "chat_need":
      return `Saved to contact: ${e.data.need ?? ""}`;
    case "form":
      return `Website form${e.data.formName ? ` · ${e.data.formName}` : ""}`;
    case "loyalty_joined":
      return "Joined the loyalty card";
  }
};

async function timelineForLead(lead: LeadRow) {
  const conversations = await db.query.hubChatConversation.findMany({
    where: and(eq(hubChatConversation.leadId, lead.id), eq(hubChatConversation.projectId, lead.projectId), eq(hubChatConversation.sandbox, false)),
    orderBy: [asc(hubChatConversation.createdAt)],
  });
  const events = await db.query.hubContactEvent.findMany({ where: eq(hubContactEvent.leadId, lead.id), orderBy: [asc(hubContactEvent.createdAt)] });
  const items: TimelineItem[] = [];
  if (lead.source === "form" || lead.source === "wix" || lead.source === "booking") {
    items.push({ type: "form", id: `lead-form-${lead.id}`, formName: lead.formName, page: lead.pageUrl, fields: lead.fields, name: lead.name, email: lead.email, phone: lead.phone, message: lead.message, at: lead.createdAt.toISOString(), first: true });
  }
  if (lead.notes?.trim()) {
    items.push({ type: "event", id: `lead-notes-${lead.id}`, kind: "note", data: { text: lead.notes.trim() }, actorName: null, conversationId: null, at: lead.updatedAt.toISOString() });
  }
  for (const c of conversations) items.push(...(await chatItems(c)));
  for (const e of events) {
    if (e.type === "form") {
      items.push({ type: "form", id: `ev-${e.id}`, formName: e.data.formName ?? null, page: e.data.page ?? null, fields: e.data.fields ?? null, name: e.data.name ?? null, email: e.data.email ?? null, phone: e.data.phone ?? null, message: e.data.message ?? null, at: e.createdAt.toISOString(), first: false });
    } else {
      items.push({ type: "event", id: `ev-${e.id}`, kind: e.type, data: e.data, actorName: e.actorName, conversationId: e.conversationId, at: e.createdAt.toISOString() });
    }
  }
  items.sort((a, b) => a.at.localeCompare(b.at) || rank(a) - rank(b));
  return { items, conversations, events };
}

// Same timestamp: a chat's start line comes before its messages, events after messages.
const rank = (it: TimelineItem) => (it.type === "chat_start" ? 0 : it.type === "message" ? 1 : 2);

async function chatItems(c: typeof hubChatConversation.$inferSelect): Promise<TimelineItem[]> {
  const rows = await messagesFor(c.id);
  const out: TimelineItem[] = [{ type: "chat_start", id: `start-${c.id}`, conversationId: c.id, page: c.startPage, at: c.createdAt.toISOString(), status: c.status }];
  for (const m of rows) {
    if (m.role === "tool") continue;
    out.push({ type: "message", id: m.id, conversationId: c.id, role: m.role as "visitor" | "assistant" | "human" | "system", name: m.authorName, text: m.text, parts: sanitizeParts(m.parts), at: m.createdAt.toISOString() });
  }
  return out;
}

const settingsOf = async (projectId: string) => {
  const s = await ensureInboxSettings(projectId);
  return { notContactedMinutes: s.notContactedMinutes, flagHandoffs: s.flagHandoffs, hideSpam: s.hideSpam, emailOnNeedsReply: s.emailOnNeedsReply };
};

/** The team acted on this contact: clear every flag and record how long the person waited. */
async function clearNeedsReply(lead: LeadRow, actor: { id: string; name: string | null } | null, settings: { notContactedMinutes: number; flagHandoffs: boolean }) {
  const now = new Date();
  const open = await db.query.hubChatConversation.findMany({
    where: and(eq(hubChatConversation.leadId, lead.id), sql`${hubChatConversation.needsReplyAt} is not null`, ne(hubChatConversation.status, "closed")),
  });
  for (const c of open) {
    await db.update(hubChatConversation).set({ needsReplyAt: null }).where(eq(hubChatConversation.id, c.id));
    await addEvent({ projectId: lead.projectId, leadId: lead.id, conversationId: c.id, type: "replied", data: { reason: "handoff", waitedMs: now.getTime() - c.needsReplyAt!.getTime() }, actor, at: now });
  }
  if (!open.length && needsReplyFor({ lead }, settings, now) === "not_contacted") {
    await addEvent({ projectId: lead.projectId, leadId: lead.id, type: "replied", data: { reason: "not_contacted", waitedMs: now.getTime() - lead.createdAt.getTime() }, actor, at: now });
  }
  if (!lead.repliedAt) await db.update(agencyLead).set({ repliedAt: now }).where(eq(agencyLead.id, lead.id));
}

const csvCell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const inboxRouter = createTRPCRouter({
  // ─── Inbox tab list ─────────────────────────────────────────
  list: inboxProcedure
    .input(z.object({ filter: z.enum(FILTERS).default("all"), search: z.string().trim().max(100).optional(), limit: z.number().int().min(1).max(200).default(100) }))
    .query(async ({ ctx, input }) => {
      const settings = await settingsOf(ctx.projectId);
      const q = input.search ? `%${input.search}%` : null;
      const needs = leadNeedsReply(settings);
      const leadWhere = and(
        eq(agencyLead.projectId, ctx.projectId),
        input.filter === "spam" ? eq(agencyLead.status, "spam") : ne(agencyLead.status, "spam"),
        input.filter === "needs_reply" ? needs : undefined,
        input.filter === "new" ? eq(agencyLead.status, "new") : undefined,
        input.filter === "booked" ? eq(agencyLead.status, "qualified") : undefined,
        q ? or(ilike(agencyLead.name, q), ilike(agencyLead.phone, q), ilike(agencyLead.email, q), ilike(agencyLead.message, q)) : undefined
      );
      const leads = await db
        .select({ lead: agencyLead, needsReply: sql<boolean>`${needs}`, at: lastActivity })
        .from(agencyLead)
        .where(leadWhere)
        .orderBy(desc(lastActivity))
        .limit(input.limit);
      const leadIds = leads.map((l) => l.lead.id);
      // Each contact's newest chat (for the preview and the "AI is replying" state).
      const latestChats = leadIds.length
        ? await db.execute<{ id: string; lead_id: number; status: string; n: number }>(sql`
            select distinct on (lead_id) id, lead_id, status, count(*) over (partition by lead_id) as n
            from ${hubChatConversation}
            where lead_id in (${sql.join(leadIds.map((id) => sql`${id}`), sql`, `)}) and sandbox = false
            order by lead_id, last_message_at desc
          `)
        : { rows: [] as { id: string; lead_id: number; status: string; n: number }[] };
      const chatByLead = new Map(latestChats.rows.map((r) => [r.lead_id, r]));

      const visitorWhere = and(
        eq(hubChatConversation.projectId, ctx.projectId),
        eq(hubChatConversation.sandbox, false),
        isNull(hubChatConversation.leadId),
        sql`${hubChatConversation.messageCount} > 0`,
        input.filter === "needs_reply" ? chatNeedsReply(settings) : undefined,
        input.filter === "new" ? ne(hubChatConversation.status, "closed") : undefined,
        q ? or(ilike(hubChatConversation.contactName, q), ilike(hubChatConversation.contactPhone, q), ilike(hubChatConversation.contactEmail, q)) : undefined
      );
      // Anonymous chats are new people too: they show under All, Needs reply and New.
      const visitors =
        input.filter === "all" || input.filter === "needs_reply" || input.filter === "new"
          ? await db
              .select({ c: hubChatConversation, needsReply: sql<boolean>`coalesce(${chatNeedsReply(settings)}, false)` })
              .from(hubChatConversation)
              .where(visitorWhere)
              .orderBy(desc(hubChatConversation.lastMessageAt))
              .limit(input.limit)
          : [];

      const previews = await lastMessages([...latestChats.rows.map((r) => r.id), ...visitors.map((v) => v.c.id)]);

      type Item = {
        key: string;
        name: string | null;
        source: InboxSource;
        preview: string;
        at: string;
        status: InboxStatus;
        needsReply: boolean;
        chatStatus: "ai" | "human" | "closed" | null;
        stage: AgencyLeadStatus | null;
        /** Where the contact came from ("Direct", "Organic search"); null for anonymous chats. */
        channelLabel: string | null;
      };
      const items: Item[] = [
        ...leads.map(({ lead, needsReply, at }): Item => {
          const chat = chatByLead.get(lead.id);
          return {
            key: `lead-${lead.id}`,
            name: lead.name,
            source: lead.source as InboxSource,
            preview: (chat && previews.get(chat.id)) || leadPreview(lead),
            at: new Date(at).toISOString(),
            status: needsReply ? "needs_reply" : statusOfLead(lead.status),
            needsReply: Boolean(needsReply),
            chatStatus: (chat?.status as Item["chatStatus"]) ?? null,
            stage: lead.status,
            channelLabel: CHANNEL_LABELS[channelOf(lead)],
          };
        }),
        ...visitors.map(({ c, needsReply }): Item => ({
          key: `chat-${c.id}`,
          name: c.contactName,
          source: "chat",
          preview: previews.get(c.id) ?? "",
          at: c.lastMessageAt.toISOString(),
          status: needsReply ? "needs_reply" : "answered",
          needsReply: Boolean(needsReply),
          chatStatus: c.status,
          stage: null,
          channelLabel: null,
        })),
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, input.limit);

      const [needsLeads] = await db.select({ n: count() }).from(agencyLead).where(and(eq(agencyLead.projectId, ctx.projectId), ne(agencyLead.status, "spam"), needs));
      const [needsChats] = await db
        .select({ n: count() })
        .from(hubChatConversation)
        .where(and(eq(hubChatConversation.projectId, ctx.projectId), isNull(hubChatConversation.leadId), sql`${hubChatConversation.messageCount} > 0`, chatNeedsReply(settings)));
      const [spam] = await db.select({ n: count() }).from(agencyLead).where(and(eq(agencyLead.projectId, ctx.projectId), eq(agencyLead.status, "spam")));
      return {
        counts: { needsReply: (needsLeads?.n ?? 0) + (needsChats?.n ?? 0), spam: spam?.n ?? 0 },
        hideSpam: settings.hideSpam,
        items,
      };
    }),

  // ─── One contact or visitor ─────────────────────────────────
  get: inboxProcedure.input(z.object({ key: keySchema })).query(async ({ ctx, input }) => {
    const settings = await settingsOf(ctx.projectId);
    const k = parseKey(input.key);
    if (k.kind === "lead") {
      const lead = await leadFor(ctx.projectId, k.id);
      const { items, conversations, events } = await timelineForLead(lead);
      const reason = needsReplyFor({ lead, conversations }, settings);
      const linked = events.find((e) => e.type === "chat_linked");
      const lastAt = lead.lastActivityAt ?? lead.createdAt;
      const forms = items.filter((i) => i.type === "form").length;
      return {
        kind: "lead" as const,
        contact: {
          id: lead.id,
          name: lead.name,
          phone: lead.phone,
          email: lead.email,
          status: lead.status,
          valueCents: lead.valueCents,
          currency: lead.currency,
          tags: lead.tags,
          source: lead.source as InboxSource,
          channel: channelOf(lead),
          channelLabel: CHANNEL_LABELS[channelOf(lead)],
          page: lead.pageUrl,
          landingPage: lead.landingPage,
          utm: lead.utm,
          firstTouch: lead.firstTouch,
          formName: lead.formName,
          spamReason: lead.spamReason,
          lostReason: lead.lostReason,
          createdAt: lead.createdAt.toISOString(),
          mergedBy: linked ? (linked.data.how ?? "manual") : null,
          counts: { chats: conversations.length, forms },
        },
        needsReply: reason,
        conversations: conversations.map((c) => ({ id: c.id, status: c.status, humanName: c.humanName, startPage: c.startPage, createdAt: c.createdAt.toISOString(), lastMessageAt: c.lastMessageAt.toISOString() })),
        timeline: items,
        ai: { summary: lead.aiSummary, nextStep: lead.aiNextStep, at: lead.aiSummaryAt?.toISOString() ?? null, missing: !lead.aiSummary, newer: !!lead.aiSummaryAt && lead.aiSummaryAt < lastAt },
      };
    }
    const c = await conversationById(k.id, ctx.projectId);
    if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found." });
    if (c.leadId) {
      // Linked meanwhile: the UI follows the contact.
      return { kind: "redirect" as const, key: `lead-${c.leadId}` };
    }
    const items = await chatItems(c);
    return {
      kind: "chat" as const,
      contact: { name: c.contactName, phone: c.contactPhone, email: c.contactEmail, page: c.startPage, createdAt: c.createdAt.toISOString() },
      needsReply: needsReplyFor({ conversations: [c] }, settings),
      conversations: [{ id: c.id, status: c.status, humanName: c.humanName, startPage: c.startPage, createdAt: c.createdAt.toISOString(), lastMessageAt: c.lastMessageAt.toISOString() }],
      timeline: items,
      ai: { summary: c.aiSummary, nextStep: c.aiNextStep, at: c.aiSummaryAt?.toISOString() ?? null, missing: !c.aiSummary && items.some((i) => i.type === "message"), newer: !!c.aiSummaryAt && c.aiSummaryAt < c.lastMessageAt },
    };
  }),

  /**
   * The AI summary is generated once per person and stored; after that only
   * the Regenerate button (force) spends another call, however often the
   * person is opened or messages arrive.
   */
  summary: inboxProcedure.input(z.object({ key: keySchema, force: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const k = parseKey(input.key);
    const businessName = ctx.project.name?.trim() || hostOf(ctx.project.websiteUrl) || "the business";
    const at = new Date();
    if (k.kind === "lead") {
      const lead = await leadFor(ctx.projectId, k.id);
      if (lead.aiSummary && !input.force) return { summary: lead.aiSummary, nextStep: lead.aiNextStep, at: lead.aiSummaryAt?.toISOString() ?? null };
      const { items } = await timelineForLead(lead);
      const r = await summarizeContact(toLines(items), businessName);
      await db.update(agencyLead).set({ aiSummary: r.summary, aiNextStep: r.nextStep, aiSummaryAt: at }).where(eq(agencyLead.id, lead.id));
      return { summary: r.summary, nextStep: r.nextStep, at: at.toISOString() };
    }
    const c = await conversationById(k.id, ctx.projectId);
    if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND" });
    if (c.aiSummary && !input.force) return { summary: c.aiSummary, nextStep: c.aiNextStep, at: c.aiSummaryAt?.toISOString() ?? null };
    const r = await summarizeContact(toLines(await chatItems(c)), businessName);
    await db.update(hubChatConversation).set({ aiSummary: r.summary, aiNextStep: r.nextStep, aiSummaryAt: at }).where(eq(hubChatConversation.id, c.id));
    return { summary: r.summary, nextStep: r.nextStep, at: at.toISOString() };
  }),

  // ─── Contact edits ──────────────────────────────────────────
  update: writeProcedure
    .input(
      z.object({
        leadId: z.number().int().positive(),
        status: z.enum(AGENCY_LEAD_STATUS_VALUES).optional(),
        valueCents: z.number().int().min(0).nullable().optional(),
        lostReason: z.string().trim().max(500).nullable().optional(),
        name: z.string().trim().max(200).optional(),
        email: z.string().trim().email().max(320).optional().or(z.literal("")),
        phone: z.string().trim().max(50).optional(),
        tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const current = await leadFor(ctx.projectId, input.leadId);
      const lead = await applyLeadUpdate(ctx.client, current, input, actorOf(ctx.user));
      return { id: lead.id, status: lead.status, valueCents: lead.valueCents, tags: lead.tags };
    }),

  addLead: writeProcedure
    .input(
      z.object({
        name: z.string().trim().max(200).optional(),
        email: z.string().trim().email().max(320).optional().or(z.literal("")),
        phone: z.string().trim().max(50).optional(),
        message: z.string().trim().max(5000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.name && !input.email && !input.phone) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a name, phone or email." });
      // The website form endpoint needs the project's agency row; make sure it exists.
      if (!ctx.client) await ensureAgencyClient(ctx.projectId, ctx.project.githubConnectedUserId, ctx.user).catch(() => null);
      const existing = await matchContact(ctx.projectId, { phone: input.phone, email: input.email });
      if (existing) {
        if (input.message) await addEvent({ projectId: ctx.projectId, leadId: existing.id, type: "note", data: { text: input.message }, actor: actorOf(ctx.user) });
        return { key: `lead-${existing.id}`, existing: true };
      }
      const lead = await createContact({ projectId: ctx.projectId, source: "manual", channel: "manual", name: input.name, email: input.email, phone: input.phone, message: input.message });
      return { key: `lead-${lead.id}`, existing: false };
    }),

  /** A "Website visitor" chat becomes (part of) a contact. */
  addAsLead: writeProcedure
    .input(z.object({ conversationId: z.string().uuid(), name: z.string().trim().max(200).optional(), phone: z.string().trim().max(50).optional(), email: z.string().trim().email().max(320).optional().or(z.literal("")) }))
    .mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.conversationId, ctx.projectId);
      if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND" });
      if (c.leadId) return { key: `lead-${c.leadId}`, existing: true };
      const name = input.name ?? c.contactName;
      const phone = input.phone ?? c.contactPhone;
      const email = input.email || c.contactEmail;
      if (!name && !phone && !email) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a name, phone or email first." });
      const existing = await matchContact(ctx.projectId, { phone, email });
      const chat = { ...c, contactName: name ?? null, contactPhone: phone ?? null, contactEmail: email ?? null };
      if (existing) {
        await linkConversation(chat, existing, matchedBy(existing, { phone, email }));
        return { key: `lead-${existing.id}`, existing: true };
      }
      const firstVisitor = (await messagesFor(c.id)).find((m) => m.role === "visitor" && m.text);
      const lead = await createContact({
        projectId: ctx.projectId,
        source: "chat",
        name,
        phone,
        email,
        message: firstVisitor?.text ?? null,
        pageUrl: c.startPage,
        formName: "AI chat",
        channel: classifyLead({ source: "chat", siteHost: hostOf(ctx.project.websiteUrl) }),
        externalId: `chat:${c.id}`,
      });
      await linkConversation(chat, lead, "manual");
      return { key: `lead-${lead.id}`, existing: false };
    }),

  note: writeProcedure.input(z.object({ leadId: z.number().int().positive(), text: z.string().trim().min(1).max(5000) })).mutation(async ({ ctx, input }) => {
    const lead = await leadFor(ctx.projectId, input.leadId);
    await addEvent({ projectId: ctx.projectId, leadId: lead.id, type: "note", data: { text: input.text }, actor: actorOf(ctx.user) });
  }),

  logCall: writeProcedure.input(z.object({ leadId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const lead = await leadFor(ctx.projectId, input.leadId);
    await addEvent({ projectId: ctx.projectId, leadId: lead.id, type: "call", actor: actorOf(ctx.user) });
    await clearNeedsReply(lead, actorOf(ctx.user), await settingsOf(ctx.projectId));
  }),

  logText: writeProcedure.input(z.object({ leadId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const lead = await leadFor(ctx.projectId, input.leadId);
    await addEvent({ projectId: ctx.projectId, leadId: lead.id, type: "text", actor: actorOf(ctx.user) });
    await clearNeedsReply(lead, actorOf(ctx.user), await settingsOf(ctx.projectId));
  }),

  markReplied: writeProcedure.input(z.object({ key: keySchema })).mutation(async ({ ctx, input }) => {
    const k = parseKey(input.key);
    if (k.kind === "lead") {
      const lead = await leadFor(ctx.projectId, k.id);
      await clearNeedsReply(lead, actorOf(ctx.user), await settingsOf(ctx.projectId));
      return;
    }
    const c = await conversationById(k.id, ctx.projectId);
    if (!c) throw new TRPCError({ code: "NOT_FOUND" });
    await db.update(hubChatConversation).set({ needsReplyAt: null }).where(eq(hubChatConversation.id, c.id));
  }),

  // ─── Chat actions (the person's open chat) ─────────────────
  reply: writeProcedure.input(z.object({ conversationId: z.string().uuid(), text: z.string().trim().min(1).max(2000) })).mutation(async ({ ctx, input }) => {
    const c = await conversationById(input.conversationId, ctx.projectId);
    if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND" });
    if (c.status === "closed") throw new TRPCError({ code: "BAD_REQUEST", message: "This chat has ended. Call or text them instead." });
    const actor = actorOf(ctx.user);
    const row = await replyAsHuman(c, actor, sanitizeText(input.text));
    if (c.leadId) {
      const now = new Date();
      if (c.needsReplyAt) await addEvent({ projectId: ctx.projectId, leadId: c.leadId, conversationId: c.id, type: "replied", data: { reason: "handoff", waitedMs: now.getTime() - c.needsReplyAt.getTime() }, actor, at: now });
      await db.update(agencyLead).set({ repliedAt: sql`coalesce(${agencyLead.repliedAt}, now())` }).where(eq(agencyLead.id, c.leadId));
      await touch(c.leadId);
    }
    return { id: row.id };
  }),
  takeOver: writeProcedure.input(z.object({ conversationId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    const c = await conversationById(input.conversationId, ctx.projectId);
    if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND" });
    await takeOver(c, actorOf(ctx.user));
  }),
  handBack: writeProcedure.input(z.object({ conversationId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    const c = await conversationById(input.conversationId, ctx.projectId);
    if (!c) throw new TRPCError({ code: "NOT_FOUND" });
    await handBack(c);
  }),
  deleteChat: writeProcedure.input(z.object({ conversationId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    const c = await conversationById(input.conversationId, ctx.projectId);
    if (!c) throw new TRPCError({ code: "NOT_FOUND" });
    await db.delete(hubChatMessage).where(eq(hubChatMessage.conversationId, c.id));
    await db.delete(hubChatUnanswered).where(eq(hubChatUnanswered.conversationId, c.id));
    await db.delete(hubContactEvent).where(eq(hubContactEvent.conversationId, c.id));
    await db.delete(hubChatConversation).where(eq(hubChatConversation.id, c.id));
  }),

  // ─── Contacts tab ───────────────────────────────────────────
  contacts: inboxProcedure
    .input(z.object({ search: z.string().trim().max(100).optional(), source: z.enum(["all", "chat", "form", "manual"]).default("all"), days: z.number().int().min(1).max(3650).optional(), spam: z.boolean().default(false) }))
    .query(async ({ ctx, input }) => {
      const settings = await settingsOf(ctx.projectId);
      const q = input.search ? `%${input.search}%` : null;
      const needs = leadNeedsReply(settings);
      const rows = await db
        .select({ lead: agencyLead, needsReply: sql<boolean>`${needs}`, at: lastActivity, chats: sql<number>`(select count(*) from hub_chat_conversation c where c.lead_id = agency_lead.id and c.sandbox = false)`.mapWith(Number) })
        .from(agencyLead)
        .where(
          and(
            eq(agencyLead.projectId, ctx.projectId),
            input.spam ? eq(agencyLead.status, "spam") : ne(agencyLead.status, "spam"),
            input.source === "all" ? undefined : input.source === "form" ? sql`${agencyLead.source} in ('form','wix','booking')` : eq(agencyLead.source, input.source),
            input.days ? gte(agencyLead.createdAt, new Date(Date.now() - input.days * 86_400_000)) : undefined,
            q ? or(ilike(agencyLead.name, q), ilike(agencyLead.phone, q), ilike(agencyLead.email, q), ilike(agencyLead.message, q)) : undefined
          )
        )
        .orderBy(desc(lastActivity))
        .limit(500);
      return rows.map(({ lead, needsReply, at, chats }) => ({
        id: lead.id,
        key: `lead-${lead.id}`,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        source: lead.source as InboxSource,
        channel: channelOf(lead),
        status: lead.status,
        valueCents: lead.valueCents,
        currency: lead.currency,
        preview: leadPreview(lead),
        needsReply: Boolean(needsReply),
        notContacted: lead.status === "new" && !lead.repliedAt && !chats,
        tags: lead.tags,
        createdAt: lead.createdAt.toISOString(),
        lastActivityAt: new Date(at).toISOString(),
        spamReason: lead.spamReason,
      }));
    }),

  bulk: writeProcedure.input(z.object({ leadIds: z.array(z.number().int().positive()).min(1).max(200), status: z.enum(AGENCY_LEAD_STATUS_VALUES) })).mutation(async ({ ctx, input }) => {
    const rows = await db.query.agencyLead.findMany({ where: and(eq(agencyLead.projectId, ctx.projectId), inArray(agencyLead.id, input.leadIds)) });
    let changed = 0;
    for (const lead of rows) {
      if (lead.status === input.status) continue;
      if (input.status === "won" && lead.valueCents == null) continue;
      await applyLeadUpdate(ctx.client, lead, { status: input.status }, actorOf(ctx.user));
      changed++;
    }
    return { changed, skipped: rows.length - changed };
  }),

  export: inboxProcedure.query(async ({ ctx }) => {
    const rows = await db.query.agencyLead.findMany({ where: and(eq(agencyLead.projectId, ctx.projectId), ne(agencyLead.status, "spam")), orderBy: [desc(agencyLead.createdAt)] });
    const header = ["Name", "Phone", "Email", "Source", "Stage", "Value", "Tags", "Last activity", "Created"];
    const lines = rows.map((l) =>
      [l.name, l.phone, l.email, l.source, STAGE_LABELS[l.status], l.valueCents == null ? "" : (l.valueCents / 100).toFixed(2), l.tags.join("; "), (l.lastActivityAt ?? l.createdAt).toISOString(), l.createdAt.toISOString()]
        .map(csvCell)
        .join(",")
    );
    return { csv: [header.join(","), ...lines].join("\r\n"), count: rows.length };
  }),

  // ─── Insights tab ───────────────────────────────────────────
  insights: inboxProcedure.input(z.object({ days: z.number().int().min(1).max(365).default(30) })).query(async ({ ctx, input }) => {
    const since = new Date(Date.now() - input.days * 86_400_000);
    const channelExpr = sql<string>`coalesce(${agencyLead.channel}, 'direct')`;
    const inRange = and(eq(agencyLead.projectId, ctx.projectId), ne(agencyLead.status, "spam"), gte(agencyLead.createdAt, since));
    const [leadRows, [won], convRows, [handedRow], [avg], [unanswered]] = await Promise.all([
      db.select({ source: agencyLead.source, channel: channelExpr, status: agencyLead.status, n: count() }).from(agencyLead).where(inRange).groupBy(agencyLead.source, channelExpr, agencyLead.status),
      db
        .select({ n: count(), cents: sql<number>`coalesce(sum(${agencyLead.valueCents}), 0)`.mapWith(Number) })
        .from(agencyLead)
        .where(and(eq(agencyLead.projectId, ctx.projectId), eq(agencyLead.status, "won"), gte(agencyLead.wonAt, since))),
      db
        .select({ n: count() })
        .from(hubChatConversation)
        .where(and(eq(hubChatConversation.projectId, ctx.projectId), eq(hubChatConversation.sandbox, false), sql`${hubChatConversation.messageCount} > 0`, gte(hubChatConversation.createdAt, since))),
      db
        .select({ n: count() })
        .from(hubChatConversation)
        .where(
          and(
            eq(hubChatConversation.projectId, ctx.projectId),
            eq(hubChatConversation.sandbox, false),
            sql`${hubChatConversation.messageCount} > 0`,
            gte(hubChatConversation.createdAt, since),
            or(
              eq(hubChatConversation.outcome, "needs_reply"),
              eq(hubChatConversation.status, "human"),
              sql`${hubChatConversation.needsReplyAt} is not null`,
              sql`exists (select 1 from ${hubChatMessage} m where m.conversation_id = ${hubChatConversation.id} and m.role in ('assistant','system') and m.parts::text like '%"handoff"%')`
            )
          )
        ),
      db
        .select({ ms: sql<number | null>`avg((${hubContactEvent.data}->>'waitedMs')::numeric)`.mapWith((v) => (v == null ? null : Number(v))) })
        .from(hubContactEvent)
        .where(and(eq(hubContactEvent.projectId, ctx.projectId), eq(hubContactEvent.type, "replied"), gte(hubContactEvent.createdAt, since))),
      db.select({ n: count() }).from(hubChatUnanswered).where(and(eq(hubChatUnanswered.projectId, ctx.projectId), isNull(hubChatUnanswered.dismissedAt), isNull(hubChatUnanswered.resolvedFaqId))),
    ]);
    const total = (f: (r: (typeof leadRows)[number]) => boolean) => leadRows.filter(f).reduce((n, r) => n + r.n, 0);
    const leads = total(() => true);
    const conversations = convRows[0]?.n ?? 0;
    const handed = Math.min(handedRow?.n ?? 0, conversations);
    return {
      leads,
      fromChat: total((r) => r.source === "chat"),
      organic: total((r) => r.channel === "organic_search"),
      wonCount: won?.n ?? 0,
      wonCents: won?.cents ?? 0,
      conversations,
      answeredByAi: Math.max(0, conversations - handed),
      handed,
      avgReplyMs: avg?.ms ?? null,
      bySource: {
        chat: total((r) => r.source === "chat"),
        organic: total((r) => r.source !== "chat" && r.channel === "organic_search"),
        ads: total((r) => r.source !== "chat" && (r.channel === "google_ads" || r.channel === "paid_other")),
        forms: total((r) => r.source !== "chat" && r.source !== "manual" && !["organic_search", "google_ads", "paid_other"].includes(r.channel)),
        manual: total((r) => r.source === "manual"),
      },
      funnel: {
        leads,
        contacted: total((r) => r.status === "contacted" || r.status === "qualified" || r.status === "won"),
        booked: total((r) => r.status === "qualified" || r.status === "won"),
        won: total((r) => r.status === "won"),
      },
      unanswered: unanswered?.n ?? 0,
    };
  }),

  // ─── Setup tab ──────────────────────────────────────────────
  settings: createTRPCRouter({
    get: inboxProcedure.query(async ({ ctx }) => {
      const s = await ensureInboxSettings(ctx.projectId);
      const chat = await ensureChatSettings(ctx.projectId);
      return {
        notContactedMinutes: s.notContactedMinutes,
        flagHandoffs: s.flagHandoffs,
        emailOnNeedsReply: s.emailOnNeedsReply,
        hideSpam: s.hideSpam,
        windows: NOT_CONTACTED_WINDOWS,
        chatEnabled: chat.enabled,
        formsConnected: Boolean(ctx.client) && (ctx.project.origins?.length ?? 0) > 0,
        canEdit: ctx.role === "full-access" || (await isProjectOwnerOrAdmin(ctx.session.user, ctx.projectId)),
        businessPhone: ctx.project.phone,
      };
    }),
    save: adminProcedure
      .input(z.object({ notContactedMinutes: z.number().int().min(5).max(10_080), flagHandoffs: z.boolean(), emailOnNeedsReply: z.boolean(), hideSpam: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const s = await ensureInboxSettings(ctx.projectId);
        await db.update(hubInboxSettings).set({ ...input, updatedAt: new Date() }).where(eq(hubInboxSettings.id, s.id));
      }),
  }),

  /** Sidebar badge: contacts and visitor chats waiting for a person. */
  attention: inboxProcedure.query(async ({ ctx }) => {
    const settings = await settingsOf(ctx.projectId);
    const [a] = await db.select({ n: count() }).from(agencyLead).where(and(eq(agencyLead.projectId, ctx.projectId), ne(agencyLead.status, "spam"), leadNeedsReply(settings)));
    const [b] = await db
      .select({ n: count() })
      .from(hubChatConversation)
      .where(and(eq(hubChatConversation.projectId, ctx.projectId), isNull(hubChatConversation.leadId), sql`${hubChatConversation.messageCount} > 0`, chatNeedsReply(settings)));
    return { needsReply: (a?.n ?? 0) + (b?.n ?? 0) };
  }),
});

export { STAGES as INBOX_STAGES };
