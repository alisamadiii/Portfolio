import { businessFacts } from "@workspace/trpc/lib/ai-chat/knowledge";
import { conversationsToday } from "@workspace/trpc/lib/ai-chat/limits";
import { draftDesign, publishedDesign, widgetConfig } from "@workspace/trpc/lib/ai-chat/settings";

import { resolveWidgetSite, widgetJson, widgetOptions } from "@/lib/widget-public";

// GET /api/widget/config?key=<projectId> (or ?token=… from the hub Test chat)
// What chat-widget.js needs to draw the launcher and the panel. Published
// design for real sites, the draft for sandbox sessions. Cached 5 minutes.
// A site over its plan's conversations-per-day cap gets `enabled: false`
// (the launcher hides until UTC midnight); the sandbox is never capped.

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const site = await resolveWidgetSite(req, { key: url.searchParams.get("key"), token: url.searchParams.get("token") });
  if (site instanceof Response) return site;
  const design = site.sandbox ? draftDesign(site.settings) : publishedDesign(site.settings);

  let enabled = site.settings.enabled;
  const limit = site.entitlement?.limits.chatConversationsPerDay ?? null;
  if (!site.sandbox && enabled && limit !== null) {
    enabled = (await conversationsToday(site.project.id)) < limit;
  }
  const facts = await businessFacts(site.project.id, site.settings.bookingUrl);

  const config = widgetConfig(site.settings, design, site.project.name, site.project.logoKey, {
    enabled,
    contact: { phone: facts.phone, email: null },
  });
  return widgetJson(req, config, { cache: site.sandbox ? "no-store" : "public, max-age=300" });
}
