// The one catalog of PostHog events: every name and its exact properties.
// capture() (server) and track() (hub) only accept names from here, so a typo
// or a stray property is a type error. The PostHog "Usage" dashboard reads
// these names; rename one only together with its insights.
//
// Every event carries project_id so any chart can be filtered to one client
// project. Account-level MCP events (no single project) also carry
// project_ids: every project the connection can reach.
//
// mcp_* events are sent by content-pilot (separate repo), mirrored there as
// `McpUsageEvents` in src/mcp/http.ts; keep both in sync.

export const SCRIPT_NAMES = ["chat-widget", "leads", "contact"] as const;
export type ScriptName = (typeof SCRIPT_NAMES)[number];

export interface PostHogEvents {
  /** An embed script loaded on a client site (once per browser session). */
  script_loaded: { project_id: string; script: ScriptName; host: string | null; path: string };
  /** A site visitor sent the first message of a chat-widget conversation. */
  chat_started: { project_id: string; script: "chat-widget" };
  /** A leads.js / contact.js form went through (spam excluded). */
  form_submitted: { project_id: string; script: Exclude<ScriptName, "chat-widget"> };
  /** A hub user sent a message in the editor AI chat. */
  editor_message_sent: { project_id: string; surface: "hub" };
  /** A hub user clicked the Javably tile on Home, which opens javably.com in a new tab. */
  javably_promo_clicked: { project_id: string; surface: "home" | "sidebar" };
  /** An MCP host (Claude / ChatGPT / Gemini) initialized a connection. content-pilot. */
  mcp_connected: { surface: "mcp"; client: string; project_id: null; project_ids: string[] };
  /** An MCP tool call. project_id from its projectId / sessionId arg; null for account-level tools (list_projects). content-pilot. */
  mcp_tool_called: {
    surface: "mcp";
    client: string;
    tool: string;
    project_id: string | null;
    project_ids: string[];
    ok: boolean;
  };
}

export type PostHogEventName = keyof PostHogEvents;

/** Sent from the api server (site visitors anonymous). */
export type ServerEventName =
  | "script_loaded"
  | "chat_started"
  | "form_submitted";
/** Sent from the hub browser (signed-in users). */
export type HubEventName = "editor_message_sent" | "javably_promo_clicked";
