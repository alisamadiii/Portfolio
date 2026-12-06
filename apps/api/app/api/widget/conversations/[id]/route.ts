import { conversationForVisitor, widgetHistory } from "@workspace/trpc/lib/ai-chat/conversations";

import { resolveWidgetSite, uuidOk, visitorIdOk, widgetJson, widgetOptions } from "@/lib/widget-public";

// GET /api/widget/conversations/:id?site=…&vid=… → the visitor's own history with parts.

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const vid = url.searchParams.get("vid");
  if (!uuidOk(id) || !visitorIdOk(vid)) return widgetJson(req, { error: "Bad request" }, { status: 400 });
  const site = await resolveWidgetSite(req, { site: url.searchParams.get("site"), token: url.searchParams.get("token") });
  if (site instanceof Response) return site;
  const conversation = await conversationForVisitor(id, site.project.id, vid);
  if (!conversation) return widgetJson(req, { error: "Not found" }, { status: 404 });
  return widgetJson(req, {
    conversationId: conversation.id,
    status: conversation.status,
    humanName: conversation.humanName,
    messages: await widgetHistory(conversation.id),
  });
}
