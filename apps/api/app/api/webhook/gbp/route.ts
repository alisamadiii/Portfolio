import { after, NextResponse, type NextRequest } from "next/server";

import { and, eq, isNotNull } from "drizzle-orm";
import { createRemoteJWKSet, jwtVerify } from "jose";

import { db } from "@workspace/drizzle/pool";
import { hubReviewAi } from "@workspace/drizzle/schema";
import { syncGbpProject } from "@workspace/trpc/lib/google-sync";
import { projectsAllowingApp } from "@workspace/trpc/lib/payment/entitlements";
import { parseGbpNotification } from "@workspace/trpc/lib/reviews-ai-shared";

export const maxDuration = 60;

/**
 * Google Business Profile notifications (NEW_REVIEW / UPDATED_REVIEW) pushed
 * by our Pub/Sub subscription, so a new review lands on the Google page (and
 * gets its AI draft) within seconds instead of at the next 10-minute cron.
 * Each Google account is pointed at the topic when it connects
 * (setGbpNotifications). Deletions never arrive here; the sync catches them.
 *
 * Security: Pub/Sub signs every push with a Google OIDC token. We check the
 * signature (Google's keys), the audience (GBP_PUBSUB_AUDIENCE = this URL)
 * and the sending service account (GBP_PUBSUB_SERVICE_ACCOUNT).
 * Pub/Sub retries anything that isn't 2xx, so bad messages still answer 204
 * and only an unverified request gets 401. The sync runs after the response
 * (it's idempotent, so a redelivered message is harmless).
 */

const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

async function verified(req: NextRequest) {
  const audience = process.env.GBP_PUBSUB_AUDIENCE;
  const account = process.env.GBP_PUBSUB_SERVICE_ACCOUNT;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!audience || !account || !token) return false;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience,
    });
    return payload.email === account && payload.email_verified === true;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!(await verified(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const note = parseGbpNotification(await req.json().catch(() => null), (b64) =>
    Buffer.from(b64, "base64").toString("utf8")
  );
  if (!note) return new NextResponse(null, { status: 204 });

  const rows = await db
    .select({ projectId: hubReviewAi.projectId })
    .from(hubReviewAi)
    .where(and(eq(hubReviewAi.gbpLocation, note.location), isNotNull(hubReviewAi.connectedUserId)));
  const allowed = await projectsAllowingApp(rows.map((r) => r.projectId), "google-reviews");
  after(async () => {
    for (const { projectId } of rows) {
      if (!allowed.has(projectId)) continue;
      const result = await syncGbpProject(projectId);
      if (!result.ok) console.error(`[webhook/gbp] ${projectId}: ${result.error}`);
    }
  });
  return new NextResponse(null, { status: 204 });
}
