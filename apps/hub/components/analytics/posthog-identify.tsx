"use client";

import { useEffect } from "react";

import { useSession } from "@/lib/auth-client";
import { initPostHog, posthog } from "@/lib/posthog";

// Ties hub events to the signed-in user (same id the MCP server reports as
// `sub`, so MCP and hub-chat users count as one person). Admin impersonation
// stays unidentified so it never pollutes a client's profile.
export function PostHogIdentify() {
  const { data } = useSession();
  const userId = data?.user.id;
  const email = data?.user.email;
  const impersonating = Boolean(data?.session.impersonatedBy);

  useEffect(() => {
    initPostHog();
    if (!userId || impersonating || !posthog.__loaded) return;
    if (posthog.get_distinct_id() !== userId) posthog.identify(userId, { email });
  }, [userId, email, impersonating]);
  return null;
}
