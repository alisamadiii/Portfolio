import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatConversation, hubProject } from "@workspace/drizzle/schema";

import { notifyNewLead } from "../agency/lead-notify";
import { hostOf } from "../agency/origins";
import { touch } from "../inbox/contacts";
import { ensureInboxSettings } from "../inbox/settings";
import { catalogsFor } from "./catalog";
import { appendMessage, messagesFor, type ConversationRow } from "./conversations";
import { handBack } from "./human";
import { assembleKnowledge } from "./knowledge";
import { tokensToday } from "./limits";
import { notifyHandoff } from "./notify";
import { notify } from "../notifications/notify";
import { notificationTemplates } from "../notifications/templates";
import { buildSystemBlocks } from "./prompt";
import { getChatProvider } from "./providers";
import { pickModel, startsAction } from "./routing";
import { draftDesign, ensureChatSettings, publishedDesign } from "./settings";
import { HISTORY_TURNS, HUMAN_AUTO_RETURN_MS, MAX_TOOL_CALLS, assistantDisplayName, endsSentence, higherOutcome, joinSegments, mergePart, sanitizeText, trimToSentence } from "./shared";
import { enabledSkills, playbooksFor, toolsForSkills } from "./skills";
import { runTool, type ToolContext } from "./tools";
import type { ChatStreamEvent, Part, ProviderMessage } from "./types";

// One visitor message → one assistant turn. Loads everything the model may
// know, streams the reply, runs tool calls server-side, stores every row and
// updates the conversation's outcome. Used by the widget route (SSE), the hub
// Test chat (sandbox) and the eval harness.

// Replies are 1 to 3 sentences, but a list (team members, services) needs room;
// a reply that still hits the cap is cut at its last full sentence.
const MAX_OUTPUT_TOKENS = 900;
const TURN_TIMEOUT_MS = 55_000;

// One reply at a time per conversation. In-memory is enough: the api runs as
// one Coolify service; a second instance would only let a double-send through.
const active = new Set<string>();

export type TurnResult =
  | { ok: true; messageId: string; text: string; parts: Part[]; model: string | null; toolCalls: { name: string; input: unknown; result: unknown; isError?: boolean }[] }
  | { ok: false; code: "busy" | "unavailable" | "human" | "too_long"; message: string };

export async function runTurn(input: {
  conversation: ConversationRow;
  text: string;
  emit: (e: ChatStreamEvent) => void;
  signal?: AbortSignal;
}): Promise<TurnResult> {
  const { emit } = input;
  let conversation = input.conversation;
  const text = sanitizeText(input.text);
  if (!text) return { ok: false, code: "too_long", message: "Say something first." };

  if (active.has(conversation.id)) {
    emit({ type: "error", code: "busy", message: "Still replying to your last message." });
    return { ok: false, code: "busy", message: "Still replying." };
  }
  active.add(conversation.id);
  try {
    // 30 minutes of owner silence hands the chat back to the AI.
    if (conversation.status === "human" && conversation.humanSince && Date.now() - conversation.humanSince.getTime() > HUMAN_AUTO_RETURN_MS) {
      await handBack(conversation);
      conversation = { ...conversation, status: "ai", humanUserId: null, humanName: null, humanSince: null };
    }

    const visitorRow = await appendMessage(conversation, { role: "visitor", text });

    if (conversation.status === "human") {
      // A person is in the chat: store only, the hub shows it. Until they
      // answer, the chat needs a reply (spec rule 1b).
      if (!conversation.sandbox) {
        await db
          .update(hubChatConversation)
          .set({ needsReplyAt: sql`coalesce(${hubChatConversation.needsReplyAt}, now())` })
          .where(eq(hubChatConversation.id, conversation.id));
        if (conversation.leadId) await touch(conversation.leadId);
      }
      emit({ type: "done", messageId: visitorRow.id, text: "", parts: [] });
      return { ok: false, code: "human", message: "A team member is replying." };
    }

    const settings = await ensureChatSettings(conversation.projectId);
    const spent = await tokensToday(conversation.projectId);
    if (!conversation.sandbox && spent > settings.dailyTokenBudget) {
      emit({ type: "error", code: "unavailable", message: "The assistant is taking a break. Please try again later or call us." });
      return { ok: false, code: "unavailable", message: "Daily budget reached." };
    }

    emit({ type: "typing" });

    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, conversation.projectId),
      columns: { name: true, websiteUrl: true },
    });
    const design = conversation.sandbox ? draftDesign(settings) : publishedDesign(settings);
    const knowledge = await assembleKnowledge(conversation.projectId, settings.bookingUrl);
    const skills = await enabledSkills(conversation.projectId);
    const catalogs = (await catalogsFor(conversation.projectId)).filter((c) => c.productCount > 0 && c.status === "ready");
    const hasCatalog = catalogs.length > 0;
    const store = catalogs.find((c) => c.config) ?? null;
    const toolNames = toolsForSkills(skills);
    if (!hasCatalog) {
      toolNames.delete("search_products");
      toolNames.delete("get_product");
    }
    if (!store) {
      toolNames.delete("create_checkout");
      toolNames.delete("store_api");
    }
    const { toolDefinitions } = await import("./tools");
    const tools = toolDefinitions(toolNames);
    const businessName = project?.name?.trim() || hostOf(project?.websiteUrl) || "the business";
    const now = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "short" }).format(new Date()) + " (US Eastern)";
    const system = buildSystemBlocks({
      businessName,
      assistantName: assistantDisplayName(design, project?.name ?? null),
      tone: settings.tone,
      languages: settings.languages,
      instructions: settings.instructions,
      knowledge: knowledge.text,
      playbooks: playbooksFor(skills),
      hasCatalog,
      store: store ? { platform: store.config!.kind === "shopify_storefront" ? "Shopify" : store.config!.wixKind === "restaurants" ? "Wix Restaurants" : "Wix Stores", host: store.storeHost, instructions: store.instructions } : null,
      bookingUrl: settings.bookingUrl,
      websiteHost: hostOf(project?.websiteUrl),
      now,
    });

    const messages = toProviderMessages(await messagesFor(conversation.id), text);
    const model = pickModel({ modelMode: settings.modelMode, smart: conversation.smart, invalidToolCalls: conversation.invalidToolCalls });

    const toolCtx: ToolContext = {
      projectId: conversation.projectId,
      conversationId: conversation.id,
      sandbox: conversation.sandbox,
      startPage: conversation.startPage,
      websiteHost: hostOf(project?.websiteUrl),
      bookingUrl: settings.bookingUrl,
      pageUrls: new Set(knowledge.pageUrls.map((p) => p.url)),
      catalogListingUrl: catalogs.find((c) => c.listingUrl)?.listingUrl ?? null,
      hasCatalog,
      contact: { name: conversation.contactName, phone: conversation.contactPhone, email: conversation.contactEmail },
      leadId: conversation.leadId,
      businessName,
      knowledgeText: knowledge.text,
      store,
      websiteUrl: project?.websiteUrl ?? null,
    };

    const state = {
      // Text arrives in segments split by tool calls (answer, show_links, a
      // trailer). All of them are the reply: joinSegments keeps them in order
      // and only drops a segment that restates an earlier one.
      segments: [] as string[],
      text: "",
      parts: [] as Part[],
      outcome: conversation.outcome,
      contact: { ...toolCtx.contact },
      leadId: conversation.leadId,
      leadCreated: false,
      smart: conversation.smart,
      invalid: conversation.invalidToolCalls,
      skills: new Set(conversation.skillsUsed),
      handoffReason: null as string | null,
      usage: { model: null as string | null, input: 0, output: 0, cacheRead: 0 },
      toolCalls: [] as { name: string; input: unknown; result: unknown; isError?: boolean }[],
      error: null as string | null,
      stopReason: null as string | null,
      toolCount: 0,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TURN_TIMEOUT_MS);
    input.signal?.addEventListener("abort", () => controller.abort(), { once: true });

    const provider = await getChatProvider();
    try {
      const stream = provider.stream({
        model,
        system,
        messages,
        tools,
        maxTokens: MAX_OUTPUT_TOKENS,
        maxToolCalls: MAX_TOOL_CALLS,
        signal: controller.signal,
        runTool: async (name, rawInput) => {
          state.toolCount++;
          if (state.text.trim()) {
            state.segments.push(state.text);
            state.text = "";
          }
          if (state.toolCount > MAX_TOOL_CALLS) return { result: { error: "Tool limit reached for this reply. Answer the visitor now." }, isError: true };
          if (startsAction(name, rawInput)) state.smart = true;
          const out = await runTool(name, rawInput, { ...toolCtx, contact: state.contact, leadId: state.leadId });
          if (out.isError) state.invalid++;
          state.toolCalls.push({ name, input: rawInput, result: out.result, isError: out.isError });
          await appendMessage(conversation, { role: "tool", toolName: name, toolInput: rawInput, toolOutput: out.result, text: out.skill ?? "" });
          for (const part of out.parts) {
            const merged = mergePart(state.parts, part);
            state.parts = merged.parts;
            if (merged.added) emit({ type: "part", part });
          }
          if (out.outcome) state.outcome = higherOutcome(state.outcome, out.outcome);
          if (out.contact) state.contact = { ...state.contact, ...out.contact };
          if (out.leadId) state.leadId = out.leadId;
          if (out.leadCreated) state.leadCreated = true;
          if (out.skill) state.skills.add(out.skill);
          if (out.handoff) state.handoffReason = String((rawInput as { reason?: string })?.reason ?? "asked for a person");
          return { result: out.result, isError: out.isError };
        },
      });
      for await (const ev of stream) {
        if (ev.type === "text_delta") {
          state.text += ev.text;
          // Text written after a tool call, once an answer already streamed, is
          // held back: the model sometimes restates its answer there. The final
          // `done` carries joinSegments(...), which keeps a genuinely new
          // sentence and drops a repeat; the widget reveals whatever is new.
          if (!state.segments.length) emit({ type: "text.delta", text: ev.text });
        } else if (ev.type === "usage") {
          state.usage.model ??= ev.model;
          state.usage.input += ev.inputTokens;
          state.usage.output += ev.outputTokens;
          state.usage.cacheRead += ev.cacheRead ?? 0;
        } else if (ev.type === "done") {
          state.stopReason = ev.stopReason;
        } else if (ev.type === "error") {
          state.error = ev.message;
          state.text = "";
          state.segments = [];
        }
      }
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      clearTimeout(timer);
    }

    let replyText = sanitizeText(joinSegments([...state.segments, state.text]).replace(/\s*—\s*/g, ", "), 4000);
    // Ran out of output tokens: end on a full sentence instead of mid-word.
    if (state.stopReason === "max_tokens") replyText = trimToSentence(replyText);
    if (state.error) {
      // The stream died (provider error, timeout): never show a half sentence as the answer.
      console.error(`[ai-chat] turn failed for ${conversation.id}: ${state.error}`);
      const kept = trimToSentence(replyText);
      const apology = "Sorry, I got cut off there. Could you ask that again?";
      replyText = kept && endsSentence(kept) ? `${kept} ${apology}` : state.parts.length && !replyText ? "" : apology;
    } else if (!replyText && !state.parts.length) {
      replyText = "Sorry, I didn't catch that. Could you say it another way?";
    }

    const assistantRow = await appendMessage(conversation, {
      role: "assistant",
      text: replyText,
      parts: state.parts,
      model: state.usage.model ?? model,
      inputTokens: state.usage.input,
      outputTokens: state.usage.output,
      cacheReadTokens: state.usage.cacheRead,
    });

    const outcome = state.outcome ?? (state.error ? null : "answered");
    await db
      .update(hubChatConversation)
      .set({
        outcome,
        contactName: state.contact.name,
        contactPhone: state.contact.phone,
        contactEmail: state.contact.email,
        leadId: state.leadId,
        smart: state.smart,
        invalidToolCalls: state.invalid,
        skillsUsed: [...state.skills],
        modelUsed: state.usage.model ?? model,
        ...(state.handoffReason ? { needsReplyAt: new Date() } : {}),
      })
      .where(eq(hubChatConversation.id, conversation.id));

    if (state.handoffReason) {
      const fresh = await db.query.hubChatConversation.findFirst({ where: eq(hubChatConversation.id, conversation.id) });
      const inbox = conversation.sandbox ? null : await ensureInboxSettings(conversation.projectId);
      if (fresh && (inbox?.emailOnNeedsReply ?? true)) void notifyHandoff(fresh, state.handoffReason).catch((e) => console.error("[ai-chat] notify failed", e));
      if (!conversation.sandbox) {
        void notify(
          { projectId: conversation.projectId },
          notificationTemplates["chat.handoff"].build({
            who: fresh?.contactName ?? null,
            reason: state.handoffReason,
            leadId: conversation.leadId ?? null,
            conversationId: conversation.id,
          })
        );
      }
    }
    // A contact created in this turn (not an update, not a match to an existing one) emails the business.
    if (!conversation.sandbox && state.leadId && state.leadCreated) {
      void notifyNewLead(state.leadId, { conversationId: conversation.id });
      void notify(
        { projectId: conversation.projectId },
        notificationTemplates["lead.chat"].build({ who: conversation.contactName ?? null, leadId: state.leadId, conversationId: conversation.id })
      );
    }
    // Any visitor turn on a linked chat is activity on the contact (list order, summary staleness).
    if (!conversation.sandbox && state.leadId) await touch(state.leadId);

    emit({ type: "done", messageId: assistantRow.id, text: replyText, parts: state.parts });
    return { ok: true, messageId: assistantRow.id, text: replyText, parts: state.parts, model: state.usage.model ?? model, toolCalls: state.toolCalls };
  } finally {
    active.delete(conversation.id);
  }
}

const PRODUCT_TOOLS = new Set(["search_products", "get_product", "create_checkout"]);

/**
 * A tool row as the model sees it later. Product tools keep ids, names, prices
 * and choices (up to 1 200 chars) so "ok, checkout" turns later can still
 * name the product; everything else is a 300-char glimpse.
 */
export const toolNote = (toolName: string | null, output: unknown): string => {
  if (toolName && PRODUCT_TOOLS.has(toolName) && output && typeof output === "object") {
    const o = output as { products?: { id?: string; name?: string; price?: string; choices?: string }[]; id?: string; name?: string; price?: string; choices?: string; checkoutUrl?: string; totalCents?: number | null; items?: { name: string; quantity: number }[]; error?: string };
    const one = (p: { id?: string; name?: string; price?: string; choices?: string }) => `${p.name} (id ${p.id}${p.price ? `, ${p.price}` : ""}${p.choices ? `; ${p.choices}` : ""})`;
    let text: string;
    if (o.error) text = `error: ${o.error}`;
    else if (o.checkoutUrl) text = `checkout link sent for ${(o.items ?? []).map((i) => `${i.quantity}× ${i.name}`).join(", ")}${o.totalCents != null ? `, total $${(o.totalCents / 100).toFixed(2)}` : ""}`;
    else if (o.products) text = `${o.products.length} products: ${o.products.map(one).join(" · ")}`;
    else if (o.id) text = one(o);
    else text = JSON.stringify(output);
    return `[used ${toolName} → ${text.length > 1200 ? text.slice(0, 1197) + "…" : text}]`;
  }
  return `[used ${toolName}: ${JSON.stringify(output ?? {}).slice(0, 300)}]`;
};

/** Stored rows → provider messages. Tool rows become a short note on the assistant turn. */
export const toProviderMessages = (
  rows: { role: string; text: string; toolName: string | null; toolOutput: unknown; authorName: string | null }[],
  currentText: string
): ProviderMessage[] => {
  const out: ProviderMessage[] = [];
  const push = (role: "user" | "assistant", text: string) => {
    const last = out.at(-1);
    if (last && last.role === role && typeof last.content === "string") last.content += `\n${text}`;
    else out.push({ role, content: text });
  };
  // Drop the visitor row we just stored (it is the current message).
  const history = rows.slice(0, -1).slice(-HISTORY_TURNS * 3);
  for (const r of history) {
    if (r.role === "visitor") push("user", r.text);
    else if (r.role === "assistant") push("assistant", r.text || "(showed buttons)");
    else if (r.role === "human") push("assistant", `[${r.authorName ?? "Team member"} replied in person]: ${r.text}`);
    else if (r.role === "tool") {
      push("assistant", toolNote(r.toolName, r.toolOutput));
    }
  }
  if (!out.length || out.at(-1)!.role !== "assistant") {
    // The API needs alternation starting with user; a leading assistant turn is fine, but two users in a row are not.
  }
  push("user", currentText);
  // Anthropic requires the first message to be from the user.
  while (out.length && out[0]!.role === "assistant") out.shift();
  return out;
};
