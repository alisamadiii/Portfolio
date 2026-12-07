import { NextResponse } from "next/server";
import { z } from "zod";

import { SCRIPT_NAMES } from "@workspace/posthog/events";
import { capture } from "@workspace/posthog/server";
import { overLimit } from "@workspace/trpc/lib/ai-chat/limits";

import {
  corsHeaders,
  findContactClientByProjectId,
  hostOf,
  isAllowedOrigin,
  parseProjectIdParam,
} from "@/lib/agency-public";
import { visitorIdOk } from "@/lib/widget-public";

// POST /api/scripts/seen { key, script, vid, path } — one ping per browser
// session from each embed script (chat-widget.js, leads.js, contact.js).
// Analytics only (PostHog `script_loaded`), nothing stored. Posted as
// text/plain JSON so it's a simple CORS request, no preflight.

const bodySchema = z.object({
  key: z.string().max(40),
  script: z.enum(SCRIPT_NAMES),
  vid: z.string().max(64),
  path: z.string().max(300).optional(),
});

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);
  const raw = await req.text().catch(() => "");
  const parsed = bodySchema.safeParse(
    (() => {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })()
  );
  if (!parsed.success || !visitorIdOk(parsed.data.vid)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400, headers });
  }
  const projectId = parseProjectIdParam(parsed.data.key);
  const client = projectId ? await findContactClientByProjectId(projectId) : null;
  if (!projectId || !client) return NextResponse.json({ error: "Unknown site" }, { status: 404, headers });
  if (!isAllowedOrigin(origin, client)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  }
  if (await overLimit("script-seen", projectId, 600, 60_000)) return NextResponse.json({ ok: true }, { headers });

  capture({
    distinctId: parsed.data.vid,
    event: "script_loaded",
    properties: {
      project_id: projectId,
      script: parsed.data.script,
      host: hostOf(origin),
      path: (parsed.data.path ?? "/").split("?")[0]!.slice(0, 300) || "/",
    },
    anonymous: true,
  });
  return NextResponse.json({ ok: true }, { headers });
}
