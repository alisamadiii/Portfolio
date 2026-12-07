import { headers } from "next/headers";

import { auth } from "@workspace/auth/auth";
import { ALLOWED_ORIGINS } from "@workspace/trpc/lib/allow-origin";
import { sseResponse } from "@workspace/trpc/lib/ai-chat/sse";
import { subscribeNotifications } from "@workspace/trpc/lib/notifications/bus";
import type { NotificationItem } from "@workspace/trpc/lib/notifications/types";

// GET /api/notifications/stream
// The hub bell's live feed (EventSource, withCredentials): one
// `notification` event per new row for the signed-in user, pushed by
// notify() through the in-process bus. Closes after ~5 min; the browser
// reconnects on its own and the hub refetches the list on every open.

export const maxDuration = 300;
const LIFETIME_MS = 290_000;

type StreamEvent = { type: "ready" } | { type: "notification"; notification: NotificationItem };

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = [...ALLOWED_ORIGINS, ...(process.env.EXTRA_ALLOWED_ORIGIN ? [process.env.EXTRA_ALLOWED_ORIGIN] : [])];
  if (!origin || !allowed.includes(origin)) return {};
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  if (!session) return new Response("Unauthorized", { status: 401, headers: corsHeaders(req) });
  const userId = session.user.id;

  return sseResponse<StreamEvent>(async (send, signal) => {
    send({ type: "ready" });
    const unsubscribe = subscribeNotifications(userId, (item) => send({ type: "notification", notification: item }, item.id));
    try {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, LIFETIME_MS);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    } finally {
      unsubscribe();
    }
  }, corsHeaders(req));
}
