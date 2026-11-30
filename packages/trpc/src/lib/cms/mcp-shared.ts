import { TRPCError } from "@trpc/server";

import { toTRPCError } from "./errors";

/**
 * DB-free pieces of the content-pilot MCP connector contract (see pilot's
 * README → "Hub contract"). Pilot is the OAuth server; the hub supplies
 * identity (consent page → `mcp-grant` assertion) and two server-to-server
 * endpoints (projects, publish) authenticated with an `mcp-hub` token.
 */

/** Lifetime of the grant assertion the consent page hands back to pilot. */
export const MCP_GRANT_TTL_SECONDS = 300;
/** Pilot signs `mcp-hub` tokens for 60 s; anything longer is suspicious. */
export const MCP_HUB_TOKEN_MAX_TTL_SECONDS = 300;

/** A project as pilot's `open_preview` needs it (its `grantProjectSchema`). */
export type McpProject = {
  id: string;
  name: string;
  owner: string;
  repo: string;
  source: "github" | "upload";
  /** Never set: pilot would run the session ON this branch instead of an ephemeral preview/<id>. */
  branch?: string;
  commitAuthorName?: string;
  commitAuthorEmail?: string;
  websiteUrl?: string;
  canPublish: boolean;
};

/**
 * A visible project the connector will NOT expose, and why. Shown on the
 * consent page and relayed by pilot to the AI so "0 websites" always comes
 * with a reason the user can act on.
 *  - role: the user is view-only on it (needs content-editor or better)
 *  - plan: the workspace is on the Free tier (no AI chat or MCP, admins too)
 */
export type McpExclusionReason = "role" | "plan";
export type McpExcludedProject = {
  id: string;
  name: string;
  reason: McpExclusionReason;
  /** The plan label the project is on (e.g. "Free"), for the message. */
  plan: string;
};
export type McpProjectList = {
  projects: McpProject[];
  excluded: McpExcludedProject[];
};

/** Why a visible project is left out of the connector list, or null when it is listed. */
export const mcpExclusionReason = (input: {
  isAdmin: boolean;
  canEdit: boolean;
  hasAiChat: boolean;
}): McpExclusionReason | null => {
  if (!input.isAdmin && !input.canEdit) return "role";
  // The tier is enforced by content-pilot for everyone, admins included.
  if (!input.hasAiChat) return "plan";
  return null;
};

/** One human sentence per excluded project; the same text on the hub and in the AI. */
export const mcpExclusionText = (project: McpExcludedProject): string =>
  project.reason === "plan"
    ? `${project.name}: it's on the ${project.plan} plan, which doesn't include AI editing. Upgrade the website to Basic or Pro in the Client Hub to enable it.`
    : `${project.name}: you have view-only access. Ask the website's owner for content-editor access.`;

/** When an account is linked to no website at all. */
export const mcpNoProjectsText = (email: string | null | undefined): string =>
  `This Client Hub account${email ? ` (${email})` : ""} isn't linked to any website. Sign in with the email that owns the website, or ask its owner to invite you as a collaborator.`;

const trimSlashes = (value: string) => value.replace(/\/+$/, "");

/** Pilot's OAuth callback for a given pilot origin, or null when unconfigured. */
export const mcpCallbackUrl = (
  pilotUrl: string | undefined | null
): string | null => {
  if (!pilotUrl) return null;
  try {
    const url = new URL(pilotUrl);
    return `${trimSlashes(url.origin + url.pathname)}/mcp/oauth/callback`;
  } catch {
    return null;
  }
};

/**
 * The only address the consent page may send the browser (and the grant) to:
 * exactly `${pilotUrl}/mcp/oauth/callback`, no query, no fragment. Anything
 * else would make the page an open redirect that leaks a signed identity.
 */
export const isValidMcpReturnTo = (
  returnTo: string | undefined | null,
  pilotUrl: string | undefined | null
): boolean => {
  const expected = mcpCallbackUrl(pilotUrl);
  if (!expected || !returnTo) return false;
  try {
    const url = new URL(returnTo);
    if (url.search || url.hash) return false;
    return trimSlashes(url.origin + url.pathname) === expected;
  } catch {
    return false;
  }
};

export type McpPublishErrorCode =
  "needs_netlify" | "merge_conflict" | "busy" | "forbidden" | "error";

/** The error text `publishPreviewSession` emits on a 409 merge_conflict from pilot. */
const MERGE_CONFLICT_PREFIX = "The live site changed while you were editing";
const NEEDS_NETLIFY_PREFIX = "Connect Netlify";

/**
 * Maps whatever the publish path throws (TRPCError, pilot HttpError, plain
 * Error) onto the `{ error, code }` body pilot's MCP `publish` tool expects.
 */
const TRPC_CODES = new Set<string>([
  "PRECONDITION_FAILED",
  "CONFLICT",
  "FORBIDDEN",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "PAYMENT_REQUIRED",
  "BAD_REQUEST",
]);

/** A TRPCError, or anything shaped like one (`{ code, message }`). */
const trpcLike = (error: unknown): { code: string; message: string } | null => {
  if (error instanceof TRPCError)
    return { code: error.code, message: error.message };
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (typeof code === "string" && TRPC_CODES.has(code)) {
      return { code, message: typeof message === "string" ? message : "" };
    }
  }
  return null;
};

export const publishErrorToHttp = (
  error: unknown
): { status: number; body: { error: string; code: McpPublishErrorCode } } => {
  const trpc = trpcLike(error) ?? toTRPCError(error);
  const message = trpc.message || "Publishing failed.";
  switch (trpc.code) {
    case "PRECONDITION_FAILED":
      return message.startsWith(NEEDS_NETLIFY_PREFIX)
        ? { status: 409, body: { error: message, code: "needs_netlify" } }
        : { status: 412, body: { error: message, code: "error" } };
    case "CONFLICT":
      return message.startsWith(MERGE_CONFLICT_PREFIX)
        ? { status: 409, body: { error: message, code: "merge_conflict" } }
        : { status: 409, body: { error: message, code: "busy" } };
    case "FORBIDDEN":
    case "UNAUTHORIZED":
      return { status: 403, body: { error: message, code: "forbidden" } };
    case "NOT_FOUND":
      return { status: 404, body: { error: message, code: "forbidden" } };
    case "PAYMENT_REQUIRED":
      return { status: 402, body: { error: message, code: "forbidden" } };
    case "BAD_REQUEST":
      return { status: 400, body: { error: message, code: "error" } };
    default:
      return {
        status: 500,
        body: {
          error: "Publishing failed on the Client Hub. Try again in a moment.",
          code: "error",
        },
      };
  }
};
