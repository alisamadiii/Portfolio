import posthog from "posthog-js";

import type { HubEventName, PostHogEvents } from "@workspace/posthog/events";

// Hub product analytics (PostHog). Events go through the /ingest rewrite in
// next.config.mjs so ad blockers don't drop them. No-op without a key.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

let started = false;

export function initPostHog() {
  if (started || !KEY || typeof window === "undefined") return;
  started = true;
  posthog.init(KEY, {
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    person_profiles: "identified_only",
    // Manual catalog events only (track()). Page views and the rest of the
    // web analytics live in Google Analytics.
    capture_pageview: false,
    capture_pageleave: false,
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    capture_exceptions: false,
    disable_session_recording: true,
    disable_surveys: true,
  });
}

/** Only catalog events (@workspace/posthog/events) with their exact properties. */
export function track<E extends HubEventName>(event: E, properties: PostHogEvents[E]) {
  if (!started) return;
  posthog.capture(event, properties);
}

export { posthog };
