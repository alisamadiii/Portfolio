import { conversationForVisitor, messagesFor } from "@workspace/trpc/lib/ai-chat/conversations";
import { sseResponse } from "@workspace/trpc/lib/ai-chat/sse";
import { sanitizeParts } from "@workspace/trpc/lib/ai-chat/types";

import { resolveWidgetSite, uuidOk, visitorIdOk, widgetHeaders, widgetJson, widgetOptions } from "@/lib/widget-public";

// GET /api/widget/conversations/:id/events?site=…&vid=…&after=<seq>
// SSE of what the widget didn't send itself: human replies and takeover
// system lines. Polls the table every 2 s and closes after ~50 s; the widget
// reconnects with the last seq it saw.

export const maxDuration = 60;
const POLL_MS = 2000;
const LIFETIME_MS = 50_000;

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const vid = url.searchParams.get("vid");
  let after = Number(url.searchParams.get("after") ?? 0) || 0;
  if (!uuidOk(id) || !visitorIdOk(vid)) return widgetJson(req, { error: "Bad request" }, { status: 400 });
  const site = await resolveWidgetSite(req, { site: url.searchParams.get("site"), token: url.searchParams.get("token") });
  if (site instanceof Response) return site;
  const conversation = await conversationForVisitor(id, site.project.id, vid);
  if (!conversation) return widgetJson(req, { error: "Not found" }, { status: 404 });

  return sseResponse(async (send, signal) => {
    const started = Date.now();
    while (!signal.aborted && Date.now() - started < LIFETIME_MS) {
      const rows = await messagesFor(conversation.id, after);
      for (const m of rows) {
        after = Math.max(after, m.seq);
        if (m.role === "human") {
          send({ type: "message", id: m.id, seq: m.seq, role: "human", name: m.authorName ?? "The team", text: m.text, parts: [] }, m.seq);
        } else if (m.role === "system") {
          const part = sanitizeParts(m.parts).find((p) => p.type === "handoff");
          if (part && part.type === "handoff" && part.event === "joined") send({ type: "handoff.joined", seq: m.seq, name: part.name ?? m.authorName ?? "The team" }, m.seq);
          if (part && part.type === "handoff" && part.event === "left") send({ type: "handoff.left", seq: m.seq }, m.seq);
        }
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    send({ type: "ping" });
  }, widgetHeaders(req));
}
