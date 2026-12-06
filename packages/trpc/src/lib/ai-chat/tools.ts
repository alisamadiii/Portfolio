import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubChatUnanswered } from "@workspace/drizzle/schema";

import { classifyLead } from "../agency/lead-channel";
import { addEvent, linkConversation, matchContact, matchedBy } from "../inbox/contacts";
import { productById, productSpecs, searchProducts, toCard } from "./catalog";
import { emailInText, isEmail, normalizePhone, phoneInText, sanitizeText } from "./shared";
import type { ChatTool, Part } from "./types";

// The tools the model may call. Every input is validated here (zod), every
// URL checked against the allowlist, every write skipped in sandbox mode.
// Handlers return what the model reads back plus the parts the widget shows.

export const toolSchemas = {
  show_choices: z.object({
    options: z.array(z.string().min(1).max(60)).min(1).max(4).describe("Short tappable answers, max 4"),
  }),
  show_links: z.object({
    items: z
      .array(z.object({ label: z.string().min(1).max(60), url: z.string().min(1).max(500) }))
      .min(1)
      .max(4)
      .describe("Page links from <pages> or <business_info>; never invented URLs"),
  }),
  show_contact: z.object({
    phone: z.string().max(40).optional().describe("The business's phone number, exactly as written in <business_info> or <knowledge>"),
    email: z.string().max(200).optional().describe("The business's email address, exactly as written in <business_info> or <knowledge>"),
  }),
  search_products: z.object({
    query: z.string().max(200).optional().describe("Free text: what the visitor is looking for"),
    filters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe("Attribute filters, e.g. {make:'Honda', body:'SUV'}"),
    minPriceCents: z.number().int().nonnegative().optional(),
    maxPriceCents: z.number().int().nonnegative().optional(),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  get_product: z.object({ id: z.string().min(1).max(80).describe("A product id returned by search_products") }),
  save_lead: z.object({
    name: z.string().max(120).optional(),
    phone: z.string().max(40).optional(),
    email: z.string().max(200).optional(),
    need: z.string().min(1).max(1000).describe("What they need, in their words"),
    reason: z.enum(["quote", "callback", "unknown", "product_alert", "other"]),
  }),
  handoff: z.object({ reason: z.string().min(1).max(300) }),
  report_unknown: z.object({ question: z.string().min(1).max(500) }),
} as const;

export type ToolName = keyof typeof toolSchemas;

const descriptions: Record<ToolName, string> = {
  show_choices: "Show up to 4 tappable answer buttons under your reply. Use when a short list helps the visitor answer.",
  show_links: "Show up to 4 link buttons to pages of the business's website (URLs from <pages> / <business_info> only).",
  show_contact: "Show tap-to-call and tap-to-email buttons for the business's own phone and email (values from <business_info> / <knowledge> only). Use when the visitor wants to call, text or email the business.",
  search_products: "Search the product catalog. Returns matching products; the widget shows them as cards. Use for any product, car or item question.",
  get_product: "Details of one product by id (from a previous search_products result).",
  save_lead: "Save the visitor's contact details and what they need so the team follows up. Collect name and phone first.",
  handoff: "Let the team know a person should take over this chat. Use when asked for a human, when upset, or when unsure twice.",
  report_unknown: "Record a question the knowledge couldn't answer, so the owner can add the answer later.",
};

export const toolDefinitions = (names: Set<string>): ChatTool[] =>
  (Object.keys(toolSchemas) as ToolName[])
    .filter((n) => names.has(n))
    .map((name) => ({
      name,
      description: descriptions[name],
      input_schema: z.toJSONSchema(toolSchemas[name], { target: "draft-7" }) as Record<string, unknown>,
    }));

export const toolZodShapes = () =>
  Object.fromEntries((Object.keys(toolSchemas) as ToolName[]).map((n) => [n, toolSchemas[n].shape])) as unknown as Record<
    ToolName,
    z.ZodRawShape
  >;

export type ToolContext = {
  projectId: string;
  conversationId: string;
  sandbox: boolean;
  startPage: string | null;
  websiteHost: string | null;
  bookingUrl: string | null;
  pageUrls: Set<string>;
  catalogListingUrl: string | null;
  hasCatalog: boolean;
  contact: { name: string | null; phone: string | null; email: string | null };
  leadId: number | null;
  businessName: string;
  /** The assembled <business_info> + <knowledge> text: contact buttons may only show what is in here. */
  knowledgeText: string;
};

export type ToolOutcome = {
  /** What the model reads back. */
  result: unknown;
  isError?: boolean;
  parts: Part[];
  outcome?: "lead" | "needs_reply";
  contact?: Partial<ToolContext["contact"]>;
  leadId?: number;
  /** save_lead made a new contact this turn (not an update or a match). */
  leadCreated?: boolean;
  handoff?: boolean;
  unknownQuestion?: string;
  skill?: string;
};

const normalizeHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/** A link the assistant may send: a learned page, the booking page, or any page on the website's host. */
export const linkAllowed = (url: string, ctx: Pick<ToolContext, "pageUrls" | "bookingUrl" | "websiteHost">): string | null => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const clean = u.toString();
  if (ctx.pageUrls.has(clean) || ctx.pageUrls.has(clean.replace(/\/$/, ""))) return clean;
  if (ctx.bookingUrl && clean.replace(/\/$/, "") === ctx.bookingUrl.replace(/\/$/, "")) return clean;
  if (ctx.websiteHost && normalizeHost(u.hostname) === normalizeHost(ctx.websiteHost)) return clean;
  return null;
};

export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  if (!(name in toolSchemas)) return { result: { error: `Unknown tool ${name}` }, isError: true, parts: [] };
  const schema = toolSchemas[name as ToolName];
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      result: { error: "Invalid input: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
      isError: true,
      parts: [],
    };
  }
  switch (name as ToolName) {
    case "show_choices": {
      const options = (parsed.data as z.infer<typeof toolSchemas.show_choices>).options.map((o) => sanitizeText(o, 60));
      return { result: { shown: options }, parts: [{ type: "choices", options }] };
    }
    case "show_links": {
      const input = parsed.data as z.infer<typeof toolSchemas.show_links>;
      const items: { label: string; url: string }[] = [];
      const rejected: string[] = [];
      for (const it of input.items) {
        const ok = linkAllowed(it.url.trim(), ctx);
        if (ok) items.push({ label: sanitizeText(it.label, 60), url: ok });
        else rejected.push(it.url);
      }
      if (!items.length) {
        return {
          result: { error: `None of those URLs are pages of this website. Only use URLs listed in <pages> or <business_info>. Rejected: ${rejected.join(", ")}` },
          isError: true,
          parts: [],
        };
      }
      return { result: { shown: items, rejected }, parts: [{ type: "links", items }], skill: ctx.bookingUrl && items.some((i) => i.url.replace(/\/$/, "") === ctx.bookingUrl!.replace(/\/$/, "")) ? "Send to booking page" : undefined };
    }
    case "show_contact": {
      const input = parsed.data as z.infer<typeof toolSchemas.show_contact>;
      const phoneRaw = sanitizeText(input.phone ?? "", 40);
      const emailRaw = sanitizeText(input.email ?? "", 200);
      const phone = phoneRaw && normalizePhone(phoneRaw) && phoneInText(ctx.knowledgeText, phoneRaw) ? phoneRaw : null;
      const email = emailRaw && isEmail(emailRaw) && emailInText(ctx.knowledgeText, emailRaw) ? emailRaw : null;
      if (!phone && !email) {
        return {
          result: { error: "That phone / email is not in <business_info> or <knowledge>. Only show contact details written there; otherwise say you don't have them." },
          isError: true,
          parts: [],
        };
      }
      return { result: { shown: { phone, email } }, parts: [{ type: "contact", ...(phone ? { phone } : {}), ...(email ? { email } : {}) }] };
    }
    case "search_products": {
      if (!ctx.hasCatalog) return { result: { error: "No product catalog is connected. Answer from knowledge instead." }, isError: true, parts: [] };
      const input = parsed.data as z.infer<typeof toolSchemas.search_products>;
      const { items, total } = await searchProducts(ctx.projectId, input);
      if (!items.length) return { result: { matches: 0, products: [] }, parts: [], skill: "Show products" };
      if (items.length === 1) {
        const p = items[0]!;
        const card = toCard(p, ctx.catalogListingUrl);
        return {
          result: { matches: 1, products: [summary(card, p.attrs)] },
          parts: [
            {
              type: "product",
              item: card,
              images: card.image ? [card.image] : [],
              specs: productSpecs(p),
              buttons: [...(card.url ? [{ label: "View", url: card.url }] : []), { label: "Ask a question", say: `Tell me more about ${p.name}` }],
            },
          ],
          skill: "Show products",
        };
      }
      const cards = items.map((p) => toCard(p, ctx.catalogListingUrl));
      return {
        result: { matches: total, products: items.map((p, i) => summary(cards[i]!, p.attrs)) },
        parts: [
          {
            type: "products",
            label: input.query ? sanitizeText(input.query, 40) : "Products",
            total,
            moreUrl: ctx.catalogListingUrl ?? undefined,
            items: cards,
          },
        ],
        skill: "Show products",
      };
    }
    case "get_product": {
      const input = parsed.data as z.infer<typeof toolSchemas.get_product>;
      const p = /^[0-9a-f-]{36}$/i.test(input.id) ? await productById(ctx.projectId, input.id) : null;
      if (!p) return { result: { error: "No product with that id. Use search_products first." }, isError: true, parts: [] };
      const card = toCard(p, ctx.catalogListingUrl);
      return {
        result: summary(card, p.attrs),
        parts: [
          {
            type: "product",
            item: card,
            images: card.image ? [card.image] : [],
            specs: productSpecs(p),
            buttons: card.url ? [{ label: "View", url: card.url }] : [],
          },
        ],
        skill: "Show products",
      };
    }
    case "save_lead": {
      const input = parsed.data as z.infer<typeof toolSchemas.save_lead>;
      const name = sanitizeText(input.name ?? ctx.contact.name ?? "", 120) || null;
      const phoneRaw = input.phone ?? ctx.contact.phone ?? "";
      const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
      const emailRaw = (input.email ?? ctx.contact.email ?? "").trim();
      const email = emailRaw && isEmail(emailRaw) ? emailRaw : null;
      if (phoneRaw && !phone) return { result: { error: "That phone number doesn't look valid. Ask the visitor to repeat it." }, isError: true, parts: [] };
      if (!phone && !email) return { result: { error: "Need a phone number (or email) before saving. Ask for it." }, isError: true, parts: [] };
      const need = sanitizeText(input.need, 1000);
      const contact = { name, phone, email };
      if (ctx.sandbox) {
        return { result: { saved: true, sandbox: true, contact }, parts: [{ type: "meta", text: "Saved to your Inbox (test, not stored)" }], outcome: "lead", contact, skill: "Capture leads" };
      }
      const message = `${need}${input.reason !== "other" ? ` (${input.reason.replace("_", " ")})` : ""}`;
      const chat = { id: ctx.conversationId, projectId: ctx.projectId, leadId: ctx.leadId, contactName: name, contactPhone: phone, contactEmail: email };
      let leadId = ctx.leadId;
      let created = false;
      if (!leadId) {
        // The same person may already be a contact (a form, an earlier chat).
        const match = await matchContact(ctx.projectId, { phone, email });
        if (match) {
          leadId = match.id;
          await linkConversation(chat, match, matchedBy(match, { phone, email }));
        }
      }
      if (leadId) {
        // Never overwrite what a form or the owner recorded; only fill gaps.
        await db
          .update(agencyLead)
          .set({
            name: sql`coalesce(${agencyLead.name}, ${name})`,
            phone: sql`coalesce(${agencyLead.phone}, ${phone})`,
            email: sql`coalesce(${agencyLead.email}, ${email})`,
            message: sql`coalesce(${agencyLead.message}, ${message})`,
          })
          .where(eq(agencyLead.id, leadId));
        await addEvent({ projectId: ctx.projectId, leadId, conversationId: ctx.conversationId, type: "chat_need", data: { need, why: input.reason } });
      } else {
        const externalId = `chat:${ctx.conversationId}`;
        const [row] = await db
          .insert(agencyLead)
          .values({
            projectId: ctx.projectId,
            name,
            phone,
            email,
            message,
            formName: "AI chat",
            source: "chat",
            pageUrl: ctx.startPage,
            channel: classifyLead({ source: "chat", siteHost: ctx.websiteHost }),
            externalId,
            lastActivityAt: new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: agencyLead.id });
        if (row) {
          leadId = row.id;
          created = true;
        } else {
          // Already saved by an earlier turn whose link was lost: reuse that row.
          const existing = await db.query.agencyLead.findFirst({ where: and(eq(agencyLead.projectId, ctx.projectId), eq(agencyLead.externalId, externalId)), columns: { id: true } });
          leadId = existing?.id ?? null;
        }
      }
      return {
        result: { saved: true, contact },
        parts: [{ type: "meta", text: "Saved to your Inbox" }],
        outcome: "lead",
        contact,
        leadId: leadId ?? undefined,
        leadCreated: created,
        skill: "Capture leads",
      };
    }
    case "handoff": {
      const input = parsed.data as z.infer<typeof toolSchemas.handoff>;
      return {
        result: { notified: true, reason: sanitizeText(input.reason, 300) },
        parts: [{ type: "handoff", event: "requested" }],
        outcome: "needs_reply",
        handoff: true,
        skill: "Hand off to a person",
      };
    }
    case "report_unknown": {
      const input = parsed.data as z.infer<typeof toolSchemas.report_unknown>;
      const question = sanitizeText(input.question, 500);
      if (!ctx.sandbox) {
        await db.insert(hubChatUnanswered).values({ projectId: ctx.projectId, conversationId: ctx.conversationId, question });
      }
      return { result: { recorded: true }, parts: [], unknownQuestion: question };
    }
  }
}

const summary = (card: { id: string; name: string; price: string; details: string; url: string }, attrs: Record<string, unknown>) => ({
  id: card.id,
  name: card.name,
  price: card.price || "price not listed",
  details: card.details,
  url: card.url,
  ...attrs,
});
