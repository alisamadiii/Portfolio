import { z } from "zod";

import { conversationForVisitor } from "@workspace/trpc/lib/ai-chat/conversations";
import { runTurn } from "@workspace/trpc/lib/ai-chat/engine";
import { SITE_PER_MINUTE, VISITOR_PER_MINUTE, overLimit } from "@workspace/trpc/lib/ai-chat/limits";
import { isChatAiReady } from "@workspace/trpc/lib/ai-chat/providers";
import { MAX_MESSAGE_CHARS, sanitizeText } from "@workspace/trpc/lib/ai-chat/shared";
import { sseResponse } from "@workspace/trpc/lib/ai-chat/sse";

import { resolveWidgetSite, uuidOk, visitorIdOk, widgetHeaders, widgetJson, widgetOptions } from "@/lib/widget-public";

// POST /api/widget/conversations/:id/messages { site|token, visitorId, text }
// → SSE: typing · text.delta · part · meta · done | error

export const maxDuration = 60;

const bodySchema = z.object({
  site: z.string().max(40).optional(),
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

  const site = await resolveWidgetSite(req, { site: parsed.data.site, token: parsed.data.token });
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

  return sseResponse(async (send, signal) => {
    await runTurn({ conversation, text, emit: send, signal });
  }, widgetHeaders(req));
}
