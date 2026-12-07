import { draftDesign, publishedDesign, widgetConfig } from "@workspace/trpc/lib/ai-chat/settings";

import { resolveWidgetSite, widgetJson, widgetOptions } from "@/lib/widget-public";

// GET /api/widget/config?key=<projectId> (or ?token=… from the hub Test chat)
// What widget.js needs to draw the launcher and the panel. Published design
// for real sites, the draft for sandbox sessions. Cached 5 minutes.

export async function OPTIONS(req: Request) {
  return widgetOptions(req);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const site = await resolveWidgetSite(req, { key: url.searchParams.get("key"), token: url.searchParams.get("token") });
  if (site instanceof Response) return site;
  const design = site.sandbox ? draftDesign(site.settings) : publishedDesign(site.settings);
  const config = widgetConfig(site.settings, design, site.project.name, site.project.logoKey);
  return widgetJson(req, config, { cache: site.sandbox ? "no-store" : "public, max-age=300" });
}
