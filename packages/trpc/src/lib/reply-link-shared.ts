import { createHmac, timingSafeEqual } from "crypto";

// Signed "approve this reply" link for the review emails: the owner opens
// /r/<token> on the hub without logging in, checks the AI reply and posts it.
// Format like cms/edit-token: base64url(payload).base64url(HMAC-SHA256).
// Opening the link posts nothing (email scanners open every link); the page's
// button does. Single use comes from the reply's state, not the token.

/** Links stay valid two weeks. */
export const REPLY_LINK_TTL_SECONDS = 14 * 24 * 60 * 60;
// A purpose prefix so a token signed for something else with the same secret never verifies here.
const PURPOSE = "review-reply:";

export type ReplyLinkPayload = { replyId: string; projectId: string; exp: number };

const sign = (body: string, secret: string) => createHmac("sha256", PURPOSE + secret).update(body).digest();

export function signReplyLink(
  data: Omit<ReplyLinkPayload, "exp">,
  secret: string,
  ttlSeconds = REPLY_LINK_TTL_SECONDS,
  now = Date.now()
): string {
  const payload: ReplyLinkPayload = { ...data, exp: Math.floor(now / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

/** The payload, "expired" (signature fine, too old) or null (tampered / malformed). */
export function verifyReplyLink(token: string, secret: string, now = Date.now()): ReplyLinkPayload | "expired" | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: ReplyLinkPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof payload?.replyId !== "string" || typeof payload.projectId !== "string" || typeof payload.exp !== "number") {
    return null;
  }
  return payload.exp * 1000 < now ? "expired" : payload;
}
