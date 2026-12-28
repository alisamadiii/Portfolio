import { z } from "zod";

import { confirmShortLinkOpen } from "@workspace/trpc/lib/short-links/server";

// Beacon from an agency-site page opened through a short link (?sl=<click id>,
// src/lib/short-link-open.ts): the script only runs when a browser shows the page,
// so this is the real "the client opened it" signal. Body = the click id, as
// text/plain (navigator.sendBeacon, no CORS preflight). Single use; always 204,
// so it says nothing about which ids exist.

const clickId = z.string().uuid();

const headers = { "Cache-Control": "no-store" };

export async function POST(req: Request) {
  const id = clickId.safeParse((await req.text().catch(() => "")).trim());
  if (id.success) {
    await confirmShortLinkOpen(id.data).catch((err) => console.error("[short-links] confirm failed", err));
  }
  return new Response(null, { status: 204, headers });
}
