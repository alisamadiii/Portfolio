import { NextResponse } from "next/server";

import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { user as userTable } from "@workspace/drizzle/schema";
import { verifyScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { MCP_HUB_TOKEN_MAX_TTL_SECONDS } from "@workspace/trpc/lib/cms/mcp-shared";

/**
 * Server-to-server auth for content-pilot's MCP connector calls. Pilot signs
 * `Authorization: Bearer <base64url(payload).base64url(hmac)>` with the shared
 * EDIT_TOKEN_SECRET, payload `{ scope: "mcp-hub", sub: <hub user id>, exp }`
 * (60 s). The user is loaded fresh on every call, so a banned or deleted
 * account loses connector access immediately.
 */
export type McpHubUser = {
  id: string;
  email: string;
  name: string | null;
  role: string | null;
};

export const mcpJson = (status: number, body: unknown) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function authenticateMcpHub(
  request: Request
): Promise<{ user: McpHubUser } | { response: Response }> {
  const secret = process.env.EDIT_TOKEN_SECRET;
  if (!secret) {
    return { response: mcpJson(503, { error: "EDIT_TOKEN_SECRET is not configured.", code: "error" }) };
  }
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  const payload = verifyScopedToken<{ sub?: unknown }>(match?.[1]?.trim(), "mcp-hub", secret, {
    maxTtlSeconds: MCP_HUB_TOKEN_MAX_TTL_SECONDS,
  });
  const unauthorized = () =>
    ({ response: mcpJson(401, { error: "Unauthorized.", code: "forbidden" }) }) as const;
  if (!payload || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 200) {
    return unauthorized();
  }
  const row = await db.query.user.findFirst({
    where: eq(userTable.id, payload.sub),
    columns: { id: true, email: true, name: true, role: true, banned: true, banExpires: true },
  });
  if (!row) return unauthorized();
  if (row.banned && (!row.banExpires || row.banExpires > new Date())) return unauthorized();
  return { user: { id: row.id, email: row.email, name: row.name ?? null, role: row.role ?? null } };
}
