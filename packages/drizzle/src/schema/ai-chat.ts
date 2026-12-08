import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// AI chat app (hub "AI chat" + the chat-widget.js on client websites). One
// settings row per project; knowledge, catalog, skills, conversations and
// messages hang off project_id. Specs: client-hub-design/ai-chat-handoff/.
// Enums are text columns typed with $type (drizzle-kit mishandles pgEnum).

export const CHAT_THEMES = ["light", "dark", "auto"] as const;
export type ChatTheme = (typeof CHAT_THEMES)[number];
export const CHAT_POSITIONS = ["right", "left"] as const;
export type ChatPosition = (typeof CHAT_POSITIONS)[number];
export const CHAT_LAUNCHER_STYLES = ["round", "label"] as const;
export type ChatLauncherStyle = (typeof CHAT_LAUNCHER_STYLES)[number];
export const CHAT_TONES = ["friendly", "professional", "direct"] as const;
export type ChatTone = (typeof CHAT_TONES)[number];
export const CHAT_LANGUAGES = ["auto", "en"] as const;
export type ChatLanguages = (typeof CHAT_LANGUAGES)[number];
export const CHAT_MODEL_MODES = ["auto", "fast", "smart"] as const;
export type ChatModelMode = (typeof CHAT_MODEL_MODES)[number];

/** The design + behavior fields the Design tab edits; stored published on the row and unpublished in `draft`. */
export type ChatDesign = {
  accent: string;
  theme: ChatTheme;
  position: ChatPosition;
  launcherStyle: ChatLauncherStyle;
  launcherLabel: string;
  assistantName: string;
  logoKey: string | null;
  welcome: string;
  suggestions: string[];
  autoOpenAfterSec: number | null;
  askContactFirst: boolean;
  sound: boolean;
  poweredBy: boolean;
};

export const hubChatSettings = pgTable(
  "hub_chat_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    // Published design (what the widget shows).
    accent: text("accent").notNull().default("#2563EB"),
    theme: text("theme").$type<ChatTheme>().notNull().default("auto"),
    position: text("position").$type<ChatPosition>().notNull().default("right"),
    launcherStyle: text("launcher_style").$type<ChatLauncherStyle>().notNull().default("round"),
    launcherLabel: text("launcher_label").notNull().default("Questions? Ask us"),
    assistantName: text("assistant_name").notNull().default(""),
    logoKey: text("logo_key"),
    welcome: text("welcome").notNull().default(""),
    suggestions: jsonb("suggestions").$type<string[]>().notNull().default([]),
    autoOpenAfterSec: integer("auto_open_after_sec"),
    askContactFirst: boolean("ask_contact_first").notNull().default(false),
    sound: boolean("sound").notNull().default(true),
    poweredBy: boolean("powered_by").notNull().default(true),
    // Unpublished Design-tab edits; null = nothing pending.
    draft: jsonb("draft").$type<Partial<ChatDesign>>(),
    publishedAt: timestamp("published_at"),
    // How the assistant talks (Knowledge tab, live immediately).
    tone: text("tone").$type<ChatTone>().notNull().default("friendly"),
    instructions: text("instructions").notNull().default(""),
    languages: text("languages").$type<ChatLanguages>().notNull().default("auto"),
    modelMode: text("model_mode").$type<ChatModelMode>().notNull().default("auto"),
    // The client's own booking page; the "Send to booking page" skill links here.
    bookingUrl: text("booking_url"),
    // Extra hosts the widget may run on (besides hub_project.origins + website).
    allowedDomains: jsonb("allowed_domains").$type<string[]>().notNull().default([]),
    dailyTokenBudget: integer("daily_token_budget").notNull().default(2_000_000),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProject: uniqueIndex("uq_hub_chat_settings_project").on(t.projectId),
  })
);

export const CHAT_SOURCE_TYPES = ["business_info", "website", "file"] as const;
export type ChatSourceType = (typeof CHAT_SOURCE_TYPES)[number];
export const CHAT_SOURCE_STATUSES = ["ready", "learning", "error"] as const;
export type ChatSourceStatus = (typeof CHAT_SOURCE_STATUSES)[number];
export type ChatSourceMeta = {
  pages?: number;
  fileName?: string;
  key?: string;
  bytes?: number;
  contentType?: string;
  error?: string;
  skipped?: number;
};

export const hubChatKnowledgeSource = pgTable(
  "hub_chat_knowledge_source",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    type: text("type").$type<ChatSourceType>().notNull(),
    status: text("status").$type<ChatSourceStatus>().notNull().default("ready"),
    meta: jsonb("meta").$type<ChatSourceMeta>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProject: index("hub_chat_knowledge_source_project_idx").on(t.projectId, t.type),
  })
);

export const hubChatKnowledgeChunk = pgTable(
  "hub_chat_knowledge_chunk",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id").notNull(),
    projectId: uuid("project_id").notNull(),
    title: text("title").notNull().default(""),
    // Page URL for website chunks, file name for file chunks.
    url: text("url"),
    text: text("text").notNull(),
    tokens: integer("tokens").notNull().default(0),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxSource: index("hub_chat_knowledge_chunk_source_idx").on(t.sourceId, t.sort),
    idxProject: index("hub_chat_knowledge_chunk_project_idx").on(t.projectId),
  })
);

export const hubChatFaq = pgTable(
  "hub_chat_faq",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProject: index("hub_chat_faq_project_idx").on(t.projectId, t.sort),
  })
);

export const hubChatUnanswered = pgTable(
  "hub_chat_unanswered",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id"),
    question: text("question").notNull(),
    resolvedFaqId: uuid("resolved_faq_id"),
    dismissedAt: timestamp("dismissed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProject: index("hub_chat_unanswered_project_idx").on(t.projectId, t.createdAt.desc()),
  })
);

export const CHAT_CATALOG_PROVIDERS = ["shopify", "wix", "feed", "manual"] as const;
export type ChatCatalogProvider = (typeof CHAT_CATALOG_PROVIDERS)[number];
export const CHAT_CATALOG_STATUSES = ["ready", "syncing", "error", "empty"] as const;
export type ChatCatalogStatus = (typeof CHAT_CATALOG_STATUSES)[number];
/** Feed column → our column. `filters` = attrs keys the visitor may filter by. */
export type ChatFieldMap = {
  id?: string;
  name?: string;
  price?: string;
  currency?: string;
  image?: string;
  url?: string;
  details?: string;
  available?: string;
  filters?: string[];
};

/** How a store is reached with a PUBLIC value only (no OAuth): a Shopify Storefront token or a Wix Headless client id. */
export type ChatCatalogConfig =
  | { kind: "shopify_storefront"; domain: string; storefrontToken: string }
  | { kind: "wix"; clientId: string; wixKind?: "stores" | "restaurants" };

/** What a product can be ordered as: variants (Shopify, Wix Stores) or Wix Restaurants price variants + modifier groups. */
export type ChatProductOptions = {
  variants?: { id: string; title: string; priceCents: number | null; available: boolean; selectedOptions?: Record<string, string> }[];
  options?: { name: string; values: string[] }[];
  operationId?: string;
  menuId?: string;
  sectionId?: string;
  priceVariants?: { id: string; name: string; priceCents: number | null }[];
  modifierGroups?: { id: string; name: string; min: number; max: number; modifiers: { id: string; name: string; surchargeCents: number }[] }[];
};

export const hubChatCatalog = pgTable(
  "hub_chat_catalog",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    provider: text("provider").$type<ChatCatalogProvider>().notNull(),
    feedUrl: text("feed_url"),
    fieldMap: jsonb("field_map").$type<ChatFieldMap>().notNull().default({}),
    // Where "See all" sends people (the shop / inventory page).
    listingUrl: text("listing_url"),
    // Public store access (Storefront token / Wix client id); null for feed and manual.
    config: jsonb("config").$type<ChatCatalogConfig | null>(),
    // The store skill: markdown the assistant reads about how buying works on this site.
    instructions: text("instructions").notNull().default(""),
    // Host the checkout links open on (shown in the prompt).
    storeHost: text("store_host"),
    status: text("status").$type<ChatCatalogStatus>().notNull().default("empty"),
    error: text("error"),
    productCount: integer("product_count").notNull().default(0),
    lastSyncedAt: timestamp("last_synced_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProjectProvider: uniqueIndex("uq_hub_chat_catalog_project_provider").on(t.projectId, t.provider),
  })
);

export const hubChatProduct = pgTable(
  "hub_chat_product",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogId: uuid("catalog_id").notNull(),
    projectId: uuid("project_id").notNull(),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    priceCents: integer("price_cents"),
    currency: text("currency").notNull().default("USD"),
    imageUrl: text("image_url"),
    url: text("url"),
    details: text("details").notNull().default(""),
    attrs: jsonb("attrs").$type<Record<string, string | number | boolean>>().notNull().default({}),
    available: boolean("available").notNull().default(true),
    options: jsonb("options").$type<ChatProductOptions>().notNull().default({}),
    // Postgres full text over name + details + attrs values.
    search: text("search").notNull().default(""),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqCatalogExternal: uniqueIndex("uq_hub_chat_product_catalog_external").on(t.catalogId, t.externalId),
    idxProject: index("hub_chat_product_project_idx").on(t.projectId, t.available),
    idxSearch: index("hub_chat_product_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${t.search})`
    ),
  })
);

export const CHAT_SKILL_TYPES = [
  "answer",
  "products",
  "leads",
  "handoff",
  "booking_link",
  "custom",
] as const;
export type ChatSkillType = (typeof CHAT_SKILL_TYPES)[number];
export const CHAT_STEP_TYPES = ["when", "ask", "do", "show", "say"] as const;
export type ChatStepType = (typeof CHAT_STEP_TYPES)[number];
export type ChatScriptStep = {
  type: ChatStepType;
  text: string;
  note?: string;
  tool?: string;
  part?: string;
  required?: string[];
  optionsFrom?: string;
};
export type ChatSkillSettings = {
  perCarousel?: number;
  cardDetails?: string;
  openInNewTab?: boolean;
  productButtons?: string[];
};

export const hubChatSkill = pgTable(
  "hub_chat_skill",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    type: text("type").$type<ChatSkillType>().notNull(),
    enabled: boolean("enabled").notNull().default(true),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    script: jsonb("script").$type<ChatScriptStep[]>().notNull().default([]),
    settings: jsonb("settings").$type<ChatSkillSettings>().notNull().default({}),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProject: index("hub_chat_skill_project_idx").on(t.projectId, t.sort),
  })
);

export const CHAT_CONVERSATION_STATUSES = ["ai", "human", "closed"] as const;
export type ChatConversationStatus = (typeof CHAT_CONVERSATION_STATUSES)[number];
export const CHAT_OUTCOMES = ["answered", "lead", "needs_reply"] as const;
export type ChatOutcome = (typeof CHAT_OUTCOMES)[number];

export const hubChatConversation = pgTable(
  "hub_chat_conversation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    visitorId: text("visitor_id").notNull(),
    // Hub "Test chat" / eval runs: dry-run tools, hidden from the Conversations tab.
    sandbox: boolean("sandbox").notNull().default(false),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    status: text("status").$type<ChatConversationStatus>().notNull().default("ai"),
    outcome: text("outcome").$type<ChatOutcome>(),
    startPage: text("start_page"),
    modelUsed: text("model_used"),
    // Once a skill with actions starts, the rest of the chat stays on the smart model.
    smart: boolean("smart").notNull().default(false),
    invalidToolCalls: smallint("invalid_tool_calls").notNull().default(0),
    skillsUsed: jsonb("skills_used").$type<string[]>().notNull().default([]),
    leadId: integer("lead_id"),
    messageCount: integer("message_count").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    // Human takeover: who and since when; needsReplyAt = when the AI asked for a person.
    humanUserId: text("human_user_id"),
    humanName: text("human_name"),
    humanSince: timestamp("human_since"),
    needsReplyAt: timestamp("needs_reply_at"),
    notifiedAt: timestamp("notified_at"),
    // Inbox AI summary for chats that are not (yet) a contact; generated once, regenerated on request.
    aiSummary: text("ai_summary"),
    aiNextStep: text("ai_next_step"),
    aiSummaryAt: timestamp("ai_summary_at"),
    lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProjectLast: index("hub_chat_conversation_project_last_idx").on(
      t.projectId,
      t.sandbox,
      t.lastMessageAt.desc()
    ),
    idxVisitor: index("hub_chat_conversation_visitor_idx").on(t.projectId, t.visitorId),
    // conversationsToday(): the plan's conversations-per-day cap.
    idxProjectCreated: index("hub_chat_conversation_project_created_idx").on(
      t.projectId,
      t.sandbox,
      t.createdAt
    ),
  })
);

export const CHAT_MESSAGE_ROLES = ["visitor", "assistant", "human", "system", "tool"] as const;
export type ChatMessageRole = (typeof CHAT_MESSAGE_ROLES)[number];

export const hubChatMessage = pgTable(
  "hub_chat_message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull(),
    projectId: uuid("project_id").notNull(),
    // Monotonic within a conversation; the widget's events stream resumes from it.
    seq: integer("seq").notNull().default(0),
    role: text("role").$type<ChatMessageRole>().notNull(),
    text: text("text").notNull().default(""),
    parts: jsonb("parts").$type<unknown[]>().notNull().default([]),
    toolName: text("tool_name"),
    toolInput: jsonb("tool_input"),
    toolOutput: jsonb("tool_output"),
    authorUserId: text("author_user_id"),
    authorName: text("author_name"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    cacheReadTokens: integer("cache_read_tokens"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxConversation: index("hub_chat_message_conversation_idx").on(t.conversationId, t.seq),
    idxProjectCreated: index("hub_chat_message_project_created_idx").on(t.projectId, t.createdAt),
  })
);

/** Widget pings per page view: the Install tab's "Installed on … · last seen". */
export const hubChatSeen = pgTable(
  "hub_chat_seen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    host: text("host").notNull(),
    path: text("path").notNull(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProjectHostPath: uniqueIndex("uq_hub_chat_seen_project_host_path").on(t.projectId, t.host, t.path),
  })
);

// ─── Inbox (Leads + AI chat, one contact per person) ─────────────
// Specs: client-hub-design/inbox-handoff/. The contact is the agency_lead
// row; chats link via hub_chat_conversation.lead_id; everything else a
// person did (repeat forms, notes, calls, stage changes) is an event here.

export const CONTACT_EVENT_TYPES = [
  "form",
  "stage",
  "value",
  "note",
  "call",
  "text",
  "replied",
  "spam",
  "not_spam",
  "chat_linked",
  "chat_need",
  // Loyalty app: joined the stamp card (lib/loyalty/members.ts).
  "loyalty_joined",
] as const;
export type ContactEventType = (typeof CONTACT_EVENT_TYPES)[number];

export type ContactEventData = {
  // form: a repeat submission by a known contact
  formName?: string | null;
  page?: string | null;
  fields?: Record<string, string> | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  message?: string | null;
  channel?: string | null;
  // stage
  from?: string;
  to?: string;
  // value
  valueCents?: number | null;
  // note
  text?: string;
  // replied: how long the person waited, and why they were flagged
  reason?: "handoff" | "not_contacted";
  waitedMs?: number;
  // chat_linked
  how?: "phone" | "email" | "manual";
  // chat_need: what the assistant saved the lead for
  need?: string;
  why?: string;
};

export const hubContactEvent = pgTable(
  "hub_contact_event",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    // agency_lead.id, no FK (same as hub_chat_conversation.lead_id).
    leadId: integer("lead_id").notNull(),
    conversationId: uuid("conversation_id"),
    type: text("type").$type<ContactEventType>().notNull(),
    // null = the assistant or the system; otherwise the team member.
    actorUserId: text("actor_user_id"),
    actorName: text("actor_name"),
    data: jsonb("data").$type<ContactEventData>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxLead: index("hub_contact_event_lead_idx").on(t.leadId, t.createdAt),
    idxProject: index("hub_contact_event_project_idx").on(t.projectId, t.createdAt),
  })
);

/** Per-project Inbox settings (Setup tab); created on first read. */
export const hubInboxSettings = pgTable(
  "hub_inbox_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // A form / manual lead nobody contacted within this window needs a reply.
    notContactedMinutes: integer("not_contacted_minutes").notNull().default(120),
    // Chats the assistant handed off count as "needs reply".
    flagHandoffs: boolean("flag_handoffs").notNull().default(true),
    emailOnNeedsReply: boolean("email_on_needs_reply").notNull().default(true),
    hideSpam: boolean("hide_spam").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProject: uniqueIndex("uq_hub_inbox_settings_project").on(t.projectId),
  })
);
