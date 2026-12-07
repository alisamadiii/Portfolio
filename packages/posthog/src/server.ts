// Server-side PostHog product analytics. Fire-and-forget: never throws and
// no-ops when POSTHOG_KEY is unset, so routes can't fail over analytics.
// One long-lived client per process (Coolify Node servers), batched sends.
import { PostHog } from "posthog-node";

import type { PostHogEvents, ServerEventName } from "./events";

let client: PostHog | null | undefined;

function getClient(): PostHog | null {
  if (client !== undefined) return client;
  const key = process.env.POSTHOG_KEY;
  client = key
    ? new PostHog(key, {
        host: process.env.POSTHOG_HOST || "https://us.i.posthog.com",
        flushAt: 20,
        flushInterval: 10_000,
      })
    : null;
  return client;
}

/** Each catalog event paired with exactly its own properties (./events). */
export type ServerCapture = {
  [E in ServerEventName]: { event: E; properties: PostHogEvents[E] };
}[ServerEventName] & {
  distinctId: string;
  /** Anonymous site visitor: count the event, skip the person profile. */
  anonymous?: boolean;
};

/** Fire-and-forget; only catalog events with their exact properties. */
export function capture(p: ServerCapture): void {
  try {
    getClient()?.capture({
      distinctId: p.distinctId,
      event: p.event,
      properties: {
        ...p.properties,
        ...(p.anonymous ? { $process_person_profile: false } : {}),
      },
    });
  } catch {
    // analytics must never break the request path
  }
}
