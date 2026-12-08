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

export const REPLY_VIA = ["hub", "email", "auto"] as const;
export type ReplyVia = (typeof REPLY_VIA)[number];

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
  /** A project connected its Google Business Profile (Google page, Connect step 2). */
  google_connected: { project_id: string };
  /**
   * A reply went live on Google. via: hub = Post on the Google page, email =
   * the no-login approve page, auto = Auto mode after the wait. edited = the
   * client changed the AI's wording before it posted.
   */
  review_reply_posted: { project_id: string; via: ReplyVia; rating: number; edited: boolean };
  /** A hub user opened Stripe Checkout for a Loyalty plan. */
  loyalty_checkout_started: { project_id: string; tier: "basic" | "pro" | "business" };
  /** A hub user published the Loyalty card / sign-up form design. */
  loyalty_form_published: { project_id: string };
  /** A customer joined a project's loyalty card (embed or hosted page). */
  loyalty_member_joined: { project_id: string; via: "embed" | "page" };
  /** Staff added a stamp (scanner, or the hub Members tab). */
  loyalty_stamp_added: { project_id: string; via?: "scanner" | "hub" };
  /** Staff gave a customer their reward (scanner, or the hub Members tab). */
  loyalty_reward_redeemed: { project_id: string; via?: "scanner" | "hub" };
  /** A customer's iPhone registered the pass (Apple pass web service): the card is in Wallet. */
  loyalty_wallet_added: { project_id: string };
  /** A hub user sent a Wallet message (lock-screen notification) to every card in Wallet. */
  loyalty_message_sent: { project_id: string; recipients: number };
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

/** Sent from the api server (site visitors anonymous; Google events as the hub user). */
export type ServerEventName =
  | "script_loaded"
  | "chat_started"
  | "form_submitted"
  | "google_connected"
  | "review_reply_posted"
  | "loyalty_checkout_started"
  | "loyalty_form_published"
  | "loyalty_member_joined"
  | "loyalty_stamp_added"
  | "loyalty_reward_redeemed"
  | "loyalty_wallet_added"
  | "loyalty_message_sent";
/** Sent from the hub browser (signed-in users). */
export type HubEventName = "editor_message_sent";
