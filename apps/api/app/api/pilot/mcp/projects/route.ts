import { listMcpProjects } from "@workspace/trpc/lib/cms/mcp-projects";

import { authenticateMcpHub, mcpJson } from "../auth";

// Up to a GitHub-installation lookup per project for the commit author.
export const maxDuration = 30;

/**
 * content-pilot → hub: the websites a connected user may edit through the
 * MCP connector (pilot's `list_projects` / `open_preview`, and the snapshot
 * taken at consent). Body is ignored. Shape: pilot's `grantProjectSchema`.
 */
export async function POST(request: Request) {
  const auth = await authenticateMcpHub(request);
  if ("response" in auth) return auth.response;
  try {
    return mcpJson(200, { projects: await listMcpProjects(auth.user) });
  } catch (error) {
    console.error("[mcp] projects failed", error);
    return mcpJson(500, { error: "Could not load your websites. Try again in a moment.", code: "error" });
  }
}
