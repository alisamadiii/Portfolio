import { z } from "zod";

import { startConversation, widgetHistory } from "@workspace/trpc/lib/ai-chat/conversations";
import { CONVERSATIONS_PER_VISITOR_PER_HOUR, overLimit } from "@workspace/trpc/lib/ai-chat/limits";
import { sanitizeText } from "@workspace/trpc/lib/ai-chat/shared";

import { resolveWidgetSite, visitorIdOk, widgetJson, widgetOptions } from "@/lib/widget-public";

// POST /api/widget/conversations { site | token, visitorId, page, identify? }
// → { conversationId, messages } (reuses the visitor's open chat from the last 24 h).

const bodySchema = z.object({
  site: z.string().max(40).optional(),
  token: z.string().max(2000).optional(),
  visitorId: z.string().max(64),
  page: z.string().max(500).nullish(),
  /** The visitor chose "new chat": close their open conversation instead of resuming it. */
  fresh: z.boolean().optional(),
  identify: z
    .object({ name: z.string().max(120).nullish(), phone: z.string().max(40).nullish(), email: z.string().max(200).nullish() })
    .nullish(),
});

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !visitorIdOk(parsed.data.visitorId)) return widgetJson(req, { error: "Bad request" }, { status: 400 });
  const site = await resolveWidgetSite(req, { site: parsed.data.site, token: parsed.data.token });
  if (site instanceof Response) return site;
  if (!site.settings.enabled && !site.sandbox) return widgetJson(req, { error: "Chat is paused" }, { status: 404 });
  if (!site.sandbox && (await overLimit("conv", `${site.project.id}:${parsed.data.visitorId}`, CONVERSATIONS_PER_VISITOR_PER_HOUR, 60 * 60 * 1000))) {
    return widgetJson(req, { error: "Too many chats. Try again later." }, { status: 429 });
  }
  const conversation = await startConversation({
    projectId: site.project.id,
    visitorId: parsed.data.visitorId,
    startPage: parsed.data.page ? sanitizeText(parsed.data.page, 500) : null,
    sandbox: site.sandbox,
    fresh: parsed.data.fresh === true,
    identify: parsed.data.identify
      ? {
          name: parsed.data.identify.name ? sanitizeText(parsed.data.identify.name, 120) : null,
          phone: parsed.data.identify.phone ? sanitizeText(parsed.data.identify.phone, 40) : null,
          email: parsed.data.identify.email ? sanitizeText(parsed.data.identify.email, 200) : null,
        }
      : null,
  });
  const messages = conversation.messageCount ? await widgetHistory(conversation.id) : [];
  return widgetJson(req, { conversationId: conversation.id, status: conversation.status, humanName: conversation.humanName, messages });
}
