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

const trimSlashes = (value: string) => value.replace(/\/+$/, "");

/** Pilot's OAuth callback for a given pilot origin, or null when unconfigured. */
export const mcpCallbackUrl = (pilotUrl: string | undefined | null): string | null => {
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
  | "needs_netlify"
  | "merge_conflict"
  | "busy"
  | "forbidden"
  | "error";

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
  if (error instanceof TRPCError) return { code: error.code, message: error.message };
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
        body: { error: "Publishing failed on the Client Hub. Try again in a moment.", code: "error" },
      };
  }
};
