import z from "zod";

import { publishErrorToHttp } from "@workspace/trpc/lib/cms/mcp-shared";
import { publishSessionAs } from "@workspace/trpc/lib/cms/publish-session";

import { authenticateMcpHub, mcpJson } from "../auth";

// Pilot squash + push (+ org repo / Vercel setup for a leftover upload).
export const maxDuration = 120;

const bodySchema = z.object({
  projectId: z.string().uuid(),
  sessionId: z.string().min(1).max(200),
});

/**
 * content-pilot → hub: the MCP `publish` tool. Runs exactly what the canvas
 * Publish button runs (`publishSession`) as the connected user, so the
 * squash, push, close and branch cleanup live in one place; the site's host
 * deploys from GitHub. Errors come back as `{ error, code }` for pilot to relay.
 */
export async function POST(request: Request) {
  const auth = await authenticateMcpHub(request);
  if ("response" in auth) return auth.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return mcpJson(400, { error: "projectId and sessionId are required.", code: "error" });
  }
  try {
    return mcpJson(200, await publishSessionAs({ user: auth.user, ...parsed.data }));
  } catch (error) {
    const { status, body } = publishErrorToHttp(error);
    if (status >= 500) console.error("[mcp] publish failed", error);
    return mcpJson(status, body);
  }
}
