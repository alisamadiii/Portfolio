import { z } from "zod";

import { conversationForVisitor } from "@workspace/trpc/lib/ai-chat/conversations";
import { runTurn } from "@workspace/trpc/lib/ai-chat/engine";
import { SITE_PER_MINUTE, VISITOR_PER_MINUTE, chatLimitReached, conversationsToday, overLimit } from "@workspace/trpc/lib/ai-chat/limits";
import { isChatAiReady } from "@workspace/trpc/lib/ai-chat/providers";
import { MAX_MESSAGE_CHARS, sanitizeText } from "@workspace/trpc/lib/ai-chat/shared";
import { capture } from "@workspace/posthog/server";
import { sseResponse } from "@workspace/trpc/lib/ai-chat/sse";
import { notify } from "@workspace/trpc/lib/notifications/notify";
import { notificationTemplates } from "@workspace/trpc/lib/notifications/templates";
import { usageLevel } from "@workspace/trpc/lib/payment/plans";

import { resolveWidgetSite, uuidOk, visitorIdOk, widgetHeaders, widgetJson, widgetOptions } from "@/lib/widget-public";

// POST /api/widget/conversations/:id/messages { key|token, visitorId, text }
// → SSE: typing · text.delta · part · meta · done | error

export const maxDuration = 60;

const bodySchema = z.object({
  key: z.string().max(40).optional(),
  token: z.string().max(2000).optional(),
  visitorId: z.string().max(64),
  text: z.string().max(MAX_MESSAGE_CHARS * 2),
});

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!uuidOk(id) || !parsed.success || !visitorIdOk(parsed.data.visitorId)) return widgetJson(req, { error: "Bad request" }, { status: 400 });
  if (parsed.data.text.length > MAX_MESSAGE_CHARS) {
    return widgetJson(req, { error: `Messages can be up to ${MAX_MESSAGE_CHARS} characters.`, code: "too_long" }, { status: 413 });
  }
  const text = sanitizeText(parsed.data.text);
  if (!text) return widgetJson(req, { error: "Say something first." }, { status: 400 });

  const site = await resolveWidgetSite(req, { key: parsed.data.key, token: parsed.data.token });
  if (site instanceof Response) return site;
  if (!site.settings.enabled && !site.sandbox) return widgetJson(req, { error: "Chat is paused" }, { status: 404 });
  if (!isChatAiReady()) return widgetJson(req, { error: "The assistant is offline right now.", code: "unavailable" }, { status: 503 });

  if (!site.sandbox) {
    if (await overLimit("visitor", `${site.project.id}:${parsed.data.visitorId}`, VISITOR_PER_MINUTE, 60_000)) {
      return widgetJson(req, { error: "Slow down a little. Try again in a minute.", code: "rate_limited" }, { status: 429 });
    }
    if (await overLimit("site", site.project.id, SITE_PER_MINUTE, 60_000)) {
      return widgetJson(req, { error: "The assistant is busy. Try again in a minute.", code: "rate_limited" }, { status: 429 });
    }
  }

  const conversation = await conversationForVisitor(id, site.project.id, parsed.data.visitorId);
  if (!conversation || conversation.sandbox !== site.sandbox) return widgetJson(req, { error: "Not found" }, { status: 404 });

  // The plan's conversations-per-day cap applies to the FIRST message of a
  // new conversation only; open chats keep working, the Test chat never counts.
  const limit = site.entitlement?.limits.chatConversationsPerDay ?? null;
  if (limit !== null && !site.sandbox && conversation.messageCount === 0) {
    const used = await conversationsToday(site.project.id);
    const day = new Date().toISOString().slice(0, 10);
    if (chatLimitReached({ sandbox: site.sandbox, messageCount: conversation.messageCount, used, limit })) {
      void notify({ projectId: site.project.id }, notificationTemplates["usage.chat_cap"].build({ projectId: site.project.id, limit, day }));
      return widgetJson(req, { error: "We're away right now. Call or email us and we'll get back to you.", code: "limit_reached" }, { status: 402 });
    }
    // This conversation is the (used + 1)th today: crossing 80% warns once a day.
    if (usageLevel(used + 1, limit) === "warn") {
      void notify(
        { projectId: site.project.id },
        notificationTemplates["usage.chat_warning"].build({ projectId: site.project.id, used: used + 1, limit, day })
      );
    }
  }

  // A chat counts as started on its first visitor message (same rule as the daily cap).
  if (!site.sandbox && conversation.messageCount === 0) {
    capture({
      distinctId: parsed.data.visitorId,
      event: "chat_started",
      properties: { project_id: site.project.id, script: "chat-widget" },
      anonymous: true,
    });
  }

  return sseResponse(async (send, signal) => {
    await runTurn({ conversation, text, emit: send, signal });
  }, widgetHeaders(req));
}
