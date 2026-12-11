import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubChatUnanswered } from "@workspace/drizzle/schema";

import { classifyLead } from "../agency/lead-channel";
import { addEvent, linkConversation, matchContact, matchedBy } from "../inbox/contacts";
import { productById, productSpecs, searchProducts, toCard, type CatalogRow } from "./catalog";
import { emailInText, isEmail, normalizePhone, phoneInText, sanitizeText } from "./shared";
import { describeOptions, resolveLine, type CheckoutItemInput } from "./stores/lines";
import { shopifyCheckout, storefrontGql } from "./stores/shopify-storefront";
import { wixCheckoutLink } from "./stores/checkout-link";
import { visitorToken, wixApiUrl, wixCheckout, wixFetch } from "./stores/wix";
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
  create_checkout: z.object({
    items: z
      .array(
        z.object({
          productId: z.string().max(80).optional().describe("The product id from search_products (preferred)"),
          name: z.string().max(120).optional().describe("Exact product name when the id is not at hand"),
          quantity: z.number().int().min(1).max(99).default(1),
          variantId: z.string().max(120).optional().describe("Shopify / Wix Stores variant id (or its title) when the product has variants"),
          priceVariantId: z.string().max(120).optional().describe("Wix Restaurants size id when the item comes in sizes"),
          modifiers: z.array(z.object({ groupId: z.string().max(120), modifierIds: z.array(z.string().max(120)).max(60) })).max(10).optional().describe("Wix Restaurants choices: one modifier id per pick, repeats allowed (a dozen = 12 ids)"),
        })
      )
      .min(1)
      .max(20),
    note: z.string().max(200).optional(),
  }),
  store_api: z.object({
    method: z.enum(["GET", "POST"]),
    path: z.string().max(300).describe("Wix: a wixapis.com path like /ecom/v1/carts/current. Shopify: ignored (always the Storefront GraphQL endpoint)."),
    body: z.unknown().optional().describe("JSON body. Shopify: { query, variables }."),
  }),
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
  search_products: "Search the product catalog. Returns matching products; the widget shows them as cards. Use for any product, car or item question. Leave query empty to list everything (\"what do you sell\", \"how many products\").",
  get_product: "Details of one product by id (from a previous search_products result).",
  create_checkout: "Build the store's checkout link for the items the visitor chose (with their variant / size / modifier picks). Returns the link as a button; read any error back to the visitor.",
  store_api: "Raw call to the connected store's public API, for anything the store skill describes that the other tools can't do. Shopify: Storefront GraphQL. Wix: a wixapis.com path.",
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
  /** The catalog that can take orders (public store config), or null. */
  store: CatalogRow | null;
  websiteUrl: string | null;
};

// One Wix visitor identity per conversation for store_api, so a cart built over several turns stays one cart.
const wixVisitors = new Map<string, { token: string; exp: number }>();
async function wixVisitorFor(conversationId: string, clientId: string) {
  const c = wixVisitors.get(conversationId);
  if (c && c.exp > Date.now()) return c.token;
  const token = await visitorToken(clientId);
  wixVisitors.set(conversationId, { token, exp: Date.now() + 50 * 60 * 1000 });
  if (wixVisitors.size > 5000) for (const [k, v] of wixVisitors) if (v.exp <= Date.now()) wixVisitors.delete(k);
  return token;
}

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
      const { items, total, catalogTotal, catalog } = await searchProducts(ctx.projectId, input);
      if (!items.length) {
        const note = catalog
          ? { note: `Nothing matched "${input.query ?? ""}". The catalog has ${catalogTotal} products: ${catalog.join(", ")}. If the visitor asked what you sell or how many there are, call search_products again with an empty query to show them.` }
          : {};
        return { result: { ...note, matches: 0, products: [] }, parts: [], skill: "Show products" };
      }
      if (items.length === 1) {
        const p = items[0]!;
        const card = toCard(p, ctx.catalogListingUrl);
        return {
          result: { matches: 1, products: [summary(card, p.attrs, p.options)] },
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
        result: { matches: total, products: items.map((p, i) => summary(cards[i]!, p.attrs, p.options)) },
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
    case "create_checkout": {
      const input = parsed.data as z.infer<typeof toolSchemas.create_checkout>;
      const store = ctx.store;
      if (!store?.config) return { result: { error: "No store is connected, so there is no checkout. Offer the product page link or a callback instead." }, isError: true, parts: [] };
      const lines = [];
      for (const item of input.items as CheckoutItemInput[]) {
        let product = item.productId && /^[0-9a-f-]{36}$/i.test(item.productId) ? await productById(ctx.projectId, item.productId) : null;
        if (!product && (item.name || item.productId)) {
          const { items } = await searchProducts(ctx.projectId, { query: item.name ?? item.productId, limit: 5 });
          const exact = items.filter((p) => p.name.toLowerCase() === (item.name ?? item.productId ?? "").toLowerCase());
          product = exact[0] ?? (items.length === 1 ? items[0]! : null);
          if (!product && items.length > 1) return { result: { error: `"${item.name ?? item.productId}" matches several products: ${items.map((p) => `${p.name} (id ${p.id})`).join(", ")}. Pass the productId.` }, isError: true, parts: [] };
        }
        if (!product) return { result: { error: `Couldn't find "${item.name ?? item.productId}" in the catalog. Use search_products first.` }, isError: true, parts: [] };
        if (product.catalogId !== store.id) return { result: { error: `${product.name} isn't in the online store, so it can't be checked out here.` }, isError: true, parts: [] };
        const r = resolveLine({ id: product.id, name: product.name, priceCents: product.priceCents, options: product.options }, item);
        if (!r.ok) return { result: { error: r.error }, isError: true, parts: [] };
        lines.push({ line: r.line, product });
      }
      try {
        const cfg = store.config;
        let out: { url: string; totalCents: number | null; warning: string | null };
        if (cfg.kind === "shopify_storefront") {
          out = await shopifyCheckout(cfg, lines.map((l) => ({ merchandiseId: l.line.variantId ?? l.product.externalId, quantity: l.line.quantity })));
        } else {
          const w = await wixCheckout(
            cfg.clientId,
            cfg.wixKind ?? "stores",
            lines.map((l) => ({ catalogItemId: l.product.externalId, quantity: l.line.quantity, variantId: l.line.variantId, priceVariantId: l.line.priceVariantId, operationId: l.product.options.operationId, menuId: l.product.options.menuId, sectionId: l.product.options.sectionId, modifierGroups: l.line.modifierGroups }))
          );
          // Wix's own hosted URL dies after 5 minutes: the button goes through our click-time redirect instead.
          const url = await wixCheckoutLink({ clientId: cfg.clientId, checkoutId: w.checkoutId, operationId: w.operationId, refreshToken: w.refreshToken, siteUrl: ctx.websiteUrl, listingUrl: ctx.catalogListingUrl });
          out = { url, totalCents: w.totalCents, warning: w.warning };
        }
        const estimate = lines.reduce<number | null>((n, l) => (n == null || l.line.unitCents == null ? null : n + l.line.unitCents * l.line.quantity), 0);
        const total = out.totalCents ?? estimate;
        const label = total != null ? `Checkout · $${(total / 100).toFixed(2)}` : "Checkout";
        return {
          result: { checkoutUrl: out.url, totalCents: total, items: lines.map((l) => ({ name: l.line.name, quantity: l.line.quantity, variantId: l.line.variantId, priceVariantId: l.line.priceVariantId })), ...(out.warning ? { warning: out.warning } : {}) },
          parts: [{ type: "links", items: [{ label, url: out.url }] }, ...(ctx.sandbox ? [{ type: "meta" as const, text: "Test: checkout link (real store, nothing saved here)" }] : [])],
          skill: "Create checkout",
        };
      } catch (error) {
        return { result: { error: `The store couldn't build the checkout: ${error instanceof Error ? error.message : "unknown error"}. Offer the product page or a callback.` }, isError: true, parts: [] };
      }
    }
    case "store_api": {
      const input = parsed.data as z.infer<typeof toolSchemas.store_api>;
      const cfg = ctx.store?.config;
      if (!cfg) return { result: { error: "No store is connected." }, isError: true, parts: [] };
      try {
        let data: unknown;
        if (cfg.kind === "shopify_storefront") {
          const body = (input.body ?? {}) as { query?: unknown; variables?: unknown };
          if (typeof body.query !== "string") return { result: { error: "Shopify store_api needs body.query (GraphQL) and optional body.variables." }, isError: true, parts: [] };
          data = await storefrontGql(cfg, body.query, (body.variables as Record<string, unknown>) ?? {});
        } else {
          const url = wixApiUrl(input.path);
          if (!url) return { result: { error: "Wix store_api needs a path starting with / on wixapis.com." }, isError: true, parts: [] };
          const token = await wixVisitorFor(ctx.conversationId, cfg.clientId);
          data = await wixFetch(url.replace("https://www.wixapis.com", ""), token, { method: input.method, ...(input.method === "POST" ? { body: JSON.stringify(input.body ?? {}) } : {}) });
        }
        const text = JSON.stringify(data);
        return { result: text.length > 4000 ? { truncated: true, data: text.slice(0, 4000) } : data, parts: [] };
      } catch (error) {
        return { result: { error: error instanceof Error ? error.message : "Store API call failed." }, isError: true, parts: [] };
      }
    }
    case "get_product": {
      const input = parsed.data as z.infer<typeof toolSchemas.get_product>;
      const p = /^[0-9a-f-]{36}$/i.test(input.id) ? await productById(ctx.projectId, input.id) : null;
      if (!p) return { result: { error: "No product with that id. Use search_products first." }, isError: true, parts: [] };
      const card = toCard(p, ctx.catalogListingUrl);
      return {
        result: summary(card, p.attrs, p.options),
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

const summary = (card: { id: string; name: string; price: string; details: string; url: string }, attrs: Record<string, unknown>, options?: Parameters<typeof describeOptions>[0]) => ({
  id: card.id,
  name: card.name,
  price: card.price || "price not listed",
  details: card.details,
  url: card.url,
  ...attrs,
  ...(describeOptions(options) ? { choices: describeOptions(options) } : {}),
});
