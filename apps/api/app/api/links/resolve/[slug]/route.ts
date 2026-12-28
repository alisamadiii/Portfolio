import { NextResponse } from "next/server";

import { resolveShortLink } from "@workspace/trpc/lib/short-links/server";

// Public resolver for the short links (alisamadii.com/<slug>). The agency
// site's on-demand [slug] route calls this server-to-server, forwarding the
// visitor's user agent, referrer and country, then sends the 307 on its own
// domain. Logs the hit as unconfirmed: the target page confirms a real open
// via /api/links/open (?sl=<click id>), which counts it and pings Discord.
// Returns { url } or 404 { url: null }.

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const h = req.headers;
  const url = await resolveShortLink(slug.toLowerCase(), {
    ua: h.get("x-visitor-user-agent") ?? h.get("user-agent"),
    method: h.get("x-visitor-method") ?? "GET",
    referrer: h.get("x-visitor-referer"),
    country: h.get("x-visitor-country") ?? h.get("cf-ipcountry"),
  }).catch((err) => {
    console.error("[short-links] resolve failed", err);
    return null;
  });
  return NextResponse.json({ url }, { status: url ? 200 : 404, headers });
}
