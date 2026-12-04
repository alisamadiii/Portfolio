"use client";

import { useQueries } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";

import { DELIVERY_APP_IDS, type DeliveryAppId } from "./providers";

/**
 * The orders apps this project has a store connected on (Uber Eats, DoorDash,
 * Grubhub, Shopify). Each app's own `get` answers `{ store }`; the queries are
 * the same ones the app pages use, so the cache is shared.
 */
export function useConnectedStores(projectId: string) {
  const trpc = useTRPC();
  const opts = { enabled: Boolean(projectId), retry: false, staleTime: 60_000 } as const;
  const results = useQueries({
    queries: [
      trpc.uberEats.get.queryOptions({ projectId }, opts),
      trpc.doordash.get.queryOptions({ projectId }, opts),
      trpc.grubhub.get.queryOptions({ projectId }, opts),
      trpc.shopify.get.queryOptions({ projectId }, opts),
    ],
  });
  const connected = DELIVERY_APP_IDS.filter((_, i) => Boolean(results[i]?.data?.store));
  return {
    connected: connected as DeliveryAppId[],
    isConnected: (id: DeliveryAppId) => connected.includes(id),
    isLoaded: results.every((r) => !r.isPending || r.isError),
  };
}
