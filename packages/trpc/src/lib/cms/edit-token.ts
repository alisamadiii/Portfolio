import { createHmac, timingSafeEqual } from "crypto";

/**
 * Short-lived, repo-scoped edit-session token for the canvas editor.
 *
 * The hub mints one at editor-open (authenticated, repo-access-checked) and puts
 * it in the iframe URL; the cms-bridge overlay sends it to the content-pilot
 * intake as a Bearer. content-pilot verifies it with the SAME EDIT_TOKEN_SECRET
 * and the SAME algorithm below. This keeps the long-lived content-pilot API key
 * on the server — it never reaches the browser bundle.
 *
 * Format (JWT-ish, no external dep): `base64url(payload).base64url(hmacSHA256)`.
 * content-pilot has an independent copy of this verify logic (separate repo).
 */

// 30 minutes — long enough for an edit session, short enough that a leaked
// token is near-worthless (and it is scoped to a single repo).
const DEFAULT_TTL_SECONDS = 30 * 60;

/**
 * Payload keys, exactly: `projectId`, `exp`, optional `limits`. content-pilot
 * `src/lib/edit-token.ts` validates the same shape; change both files (and
 * both test files) together.
 */
export interface EditTokenPayload {
  // GitHub repository id — the only identity claim; content-pilot resolves the
  // owner/repo slug from it server-side, so a rename never invalidates tokens.
  projectId: string;
  /** Expiry, unix seconds. */
  exp: number;
  /**
   * The plan's AI-edit caps, enforced by content-pilot on every chat message.
   * Omitted = unlimited (admins, or a tier without edit limits).
   */
  limits?: EditTokenLimits;
}

export interface EditTokenLimits {
  editsPerDay: number | null;
  editsPerMonth: number | null;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export function signEditToken(
  data: Omit<EditTokenPayload, "exp">,
  secret: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): string {
  const payload: EditTokenPayload = {
    ...data,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

// 15 minutes — the upload starts right after minting; the 409-on-existing-dir
// in content-pilot makes the token effectively single-use anyway.
const IMPORT_TTL_SECONDS = 15 * 60;

/**
 * One-time project-import token (browser → content-pilot zip upload). Same
 * secret and format as the edit token, but the `scope: 'import'` claim keeps
 * the two strictly separate: content-pilot's verifyEditToken rejects any
 * payload carrying a `scope`, and its verifyImportToken requires this one.
 *
 * `scope: "replace"` authorizes one source replace on an existing upload
 * project (POST /api/v1/imports/:projectId); the pilot checks the scope per
 * route, so an import token can't replace and vice versa.
 */
export function signImportToken(
  data: { projectId: string; scope?: "import" | "replace" },
  secret: string,
  ttlSeconds: number = IMPORT_TTL_SECONDS
): string {
  const payload = {
    projectId: data.projectId,
    scope: data.scope ?? "import",
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

// ─── Scoped tokens (MCP connector) ──────────────────────────────
// content-pilot's MCP connector uses the same envelope with other `scope`
// claims: pilot → api calls carry `{ scope: "mcp-hub", sub, exp }`, and the
// consent page hands pilot a `{ scope: "mcp-grant", sub, nonce, exp }`
// assertion. Pilot's verifier (src/lib/hmac-token.ts) is byte-compatible.

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** `base64url(JSON payload).base64url(hmacSHA256)` with `exp = now + ttl`. */
export function signScopedToken(
  payload: Record<string, unknown> & { scope: string },
  secret: string,
  ttlSeconds: number
): string {
  const body = b64url(
    Buffer.from(JSON.stringify({ ...payload, exp: nowSeconds() + ttlSeconds }))
  );
  const sig = b64url(createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

/**
 * Verifies a scoped token: signature (constant-time), `scope` claim, and a
 * live `exp` (at most `maxTtlSeconds` ahead when given, which bounds replay
 * of a leaked token). Returns the payload or null; never throws.
 */
export function verifyScopedToken<T extends Record<string, unknown>>(
  value: string | null | undefined,
  scope: string,
  secret: string | undefined,
  options: { maxTtlSeconds?: number } = {}
): (T & { scope: string; exp: number }) | null {
  if (!secret || !value) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts as [string, string];
  const expected = createHmac("sha256", secret).update(body).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return null;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (record.scope !== scope) return null;
  const exp = record.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
  const now = nowSeconds();
  if (exp <= now) return null;
  if (options.maxTtlSeconds !== undefined && exp - now > options.maxTtlSeconds) return null;
  return record as T & { scope: string; exp: number };
}
