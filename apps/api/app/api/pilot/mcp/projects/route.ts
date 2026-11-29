import { listMcpProjectsDetailed } from "@workspace/trpc/lib/cms/mcp-projects";

import { authenticateMcpHub, mcpJson } from "../auth";

// Up to a GitHub-installation lookup per project for the commit author.
export const maxDuration = 30;

/**
 * content-pilot → hub: the websites a connected user may edit through the
 * MCP connector (pilot's `list_projects` / `open_preview`, and the snapshot
 * taken at consent). Body is ignored. `projects` is pilot's
 * `grantProjectSchema`; `excluded` names visible websites left out and why,
 * so the AI can tell the user instead of "no websites".
 */
export async function POST(request: Request) {
  const auth = await authenticateMcpHub(request);
  if ("response" in auth) return auth.response;
  try {
    const { projects, excluded } = await listMcpProjectsDetailed(auth.user);
    console.log(
      `[mcp] projects user=${auth.user.id} role=${auth.user.role ?? "user"} listed=${projects.length} excluded=${
        excluded.map((p) => `${p.name}:${p.reason}`).join(",") || "-"
      }`
    );
    return mcpJson(200, { projects, excluded });
  } catch (error) {
    console.error("[mcp] projects failed", error);
    return mcpJson(500, { error: "Could not load your websites. Try again in a moment.", code: "error" });
  }
}
