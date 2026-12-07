import "server-only";

import { EventEmitter } from "node:events";

import type { NotificationItem } from "./types";

// In-process pub/sub between notify() and the open SSE streams, keyed by
// recipient user id. Works because the api is one long-lived Node process and
// every writer (tRPC, crons, webhooks) runs inside it. The DB url is Neon's
// pooler, so Postgres LISTEN/NOTIFY isn't available; if the api ever runs
// more than one replica, swap this for LISTEN on an unpooled url. Clients
// refetch on every (re)connect, so a missed push heals itself.

const globalForBus = globalThis as unknown as { __notificationBus?: EventEmitter };
const emitter = (globalForBus.__notificationBus ??= new EventEmitter().setMaxListeners(0));

export function publishNotification(userId: string, item: NotificationItem): void {
  emitter.emit(userId, item);
}

/** Returns the unsubscribe. */
export function subscribeNotifications(userId: string, listener: (item: NotificationItem) => void): () => void {
  emitter.on(userId, listener);
  return () => emitter.off(userId, listener);
}

/** How many open streams (hub tabs) the user has on this server right now. */
export function liveStreamCount(userId: string): number {
  return emitter.listenerCount(userId);
}
