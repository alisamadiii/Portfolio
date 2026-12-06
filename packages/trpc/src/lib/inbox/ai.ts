import "server-only";

import { getChatProvider, isChatAiReady } from "../ai-chat/providers";
import { CHAT_MODELS } from "../ai-chat/types";

// Two small Haiku jobs for the Inbox, both on the same provider abstraction
// as the chat (Claude CLI locally, the API in production) and both
// fail-soft: the Inbox works without them.

// Generous: the form route classifies in the background while chats and summaries may be running.
const TIMEOUT_MS = 40_000;

/** One short completion: the task in `system`, the material as the user turn. Null on any failure. */
export async function completeText(input: { system: string; user: string; maxTokens?: number }): Promise<string | null> {
  if (!isChatAiReady()) return null;
  try {
    const provider = await getChatProvider();
    let text = "";
    let failed = false;
    const stream = provider.stream({
      model: CHAT_MODELS.fast,
      system: [{ text: input.system }],
      messages: [{ role: "user", content: input.user }],
      tools: [],
      maxTokens: input.maxTokens ?? 300,
      maxToolCalls: 0,
      runTool: async () => ({ result: { error: "No tools here." }, isError: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    for await (const ev of stream) {
      if (ev.type === "text_delta") text += ev.text;
      else if (ev.type === "error") failed = true;
    }
    return failed || !text.trim() ? null : text.trim();
  } catch (error) {
    console.error("[inbox-ai] completion failed", error instanceof Error ? error.message : error);
    return null;
  }
}

export type TimelineLine = { who: string; text: string; at: Date };

export const FALLBACK_SUMMARY = "Asked a general question.";

/** 2–3 sentence summary of what the person wants + one next step, from the last ~30 timeline lines. */
export async function summarizeContact(lines: TimelineLine[], businessName: string): Promise<{ summary: string; nextStep: string | null }> {
  const recent = lines.slice(-30);
  if (!recent.length) return { summary: FALLBACK_SUMMARY, nextStep: null };
  const material = recent.map((l) => `[${l.at.toISOString().slice(0, 16).replace("T", " ")}] ${l.who}: ${l.text.replace(/\s+/g, " ").slice(0, 600)}`).join("\n");
  const out = await completeText({
    system: [
      `You write a 2–3 sentence summary of a customer's contact with ${businessName} for the business owner, from the timeline the user turn contains (website chat with an AI assistant, website forms, team notes, calls).`,
      "Say what the person wants, what was already answered or promised, and anything time-sensitive. Use only facts in the timeline; never invent names, prices, dates or outcomes.",
      `If the timeline is too thin to say anything, the summary is exactly: ${FALLBACK_SUMMARY}`,
      "Then one next step for the owner (call back, send a quote, nothing needed), one short sentence.",
      "Output exactly two lines, nothing else:\nSUMMARY: <2–3 sentences>\nNEXT: <one sentence>",
      "No markdown, no em dashes, no preamble.",
    ].join("\n"),
    user: material,
    maxTokens: 260,
  });
  if (!out) return { summary: FALLBACK_SUMMARY, nextStep: null };
  const summary = /SUMMARY:\s*([\s\S]*?)(?:\n\s*NEXT:|$)/i.exec(out)?.[1]?.trim();
  const nextStep = /NEXT:\s*([\s\S]*)$/i.exec(out)?.[1]?.trim();
  return {
    summary: (summary || out.split("\n")[0] || FALLBACK_SUMMARY).replace(/\s*—\s*/g, ", ").slice(0, 600),
    nextStep: nextStep ? nextStep.replace(/\s*—\s*/g, ", ").slice(0, 200) : null,
  };
}

/** Is this website form a sales pitch to the business (SEO, marketing, "grow your business") rather than a customer? */
export async function classifyFormSpam(lead: {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  message?: string | null;
  formName?: string | null;
  fields?: Record<string, string> | null;
}): Promise<{ spam: boolean; reason: string | null }> {
  const body = [
    lead.formName ? `Form: ${lead.formName}` : "",
    lead.name ? `Name: ${lead.name}` : "",
    lead.email ? `Email: ${lead.email}` : "",
    lead.phone ? `Phone: ${lead.phone}` : "",
    lead.message ? `Message: ${lead.message}` : "",
    ...Object.entries(lead.fields ?? {}).map(([k, v]) => `${k}: ${v}`),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 3000);
  if (!body.trim()) return { spam: false, reason: null };
  const out = await completeText({
    system: [
      "You screen website form submissions for a small local business. The user turn is one submission.",
      "SPAM = a pitch TO the business: SEO, web design, marketing, lead generation, link building, 'grow your business', app development, investors, bulk offers, gibberish, or anything that is clearly not a customer asking for the business's own services.",
      "NOT SPAM = a person asking about services, prices, hours, a quote, a booking, a complaint, a job application, or anything a real customer or neighbour would send. When unsure, answer not spam.",
      'Reply with JSON only: {"spam": true|false, "reason": "<at most 12 words>"}',
    ].join("\n"),
    user: body,
    maxTokens: 80,
  });
  if (!out) return { spam: false, reason: null };
  const json = /\{[\s\S]*\}/.exec(out.replace(/```(?:json)?/g, ""))?.[0];
  if (!json) return { spam: false, reason: null };
  try {
    const parsed = JSON.parse(json) as { spam?: unknown; reason?: unknown };
    const spam = parsed.spam === true;
    const reason = typeof parsed.reason === "string" ? parsed.reason.slice(0, 120) : null;
    return { spam, reason: spam ? (reason ?? "Looks like a sales pitch") : null };
  } catch {
    return { spam: false, reason: null };
  }
}
