"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";

import { playNotificationChime, trackActiveTab } from "@/lib/notification-sound";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

/**
 * Live feed for the bell: one EventSource to the api per tab. Every push (and
 * every (re)connect, which may have missed some) refreshes the list and the
 * unread count; a push also chimes in the active tab.
 */
export function useNotificationStream() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  useEffect(() => {
    const untrack = trackActiveTab();
    const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.notifications.pathKey() });
    const source = new EventSource(`${API_URL}/api/notifications/stream`, { withCredentials: true });
    source.addEventListener("ready", refresh);
    source.addEventListener("notification", () => {
      void refresh();
      playNotificationChime();
    });
    return () => {
      source.close();
      untrack();
    };
  }, [queryClient, trpc]);
}
