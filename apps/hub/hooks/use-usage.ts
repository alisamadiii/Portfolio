"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { hasUsageLimits } from "@workspace/trpc/lib/payment/plans";

import { useEntitlement } from "./use-plans";

/**
 * Today's usage against the project's plan caps (chat conversations, AI
 * edits). Only fetched when the plan has caps at all, so free and custom
 * plans never show a meter. Refreshes every 30s while mounted.
 */
export const useUsage = (projectId: string | null | undefined) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { entitlement, isLoading: plansLoading } = useEntitlement(projectId);
  const hasLimits = Boolean(projectId) && hasUsageLimits(entitlement.limits);

  const query = useQuery(
    trpc.usage.get.queryOptions(
      { projectId: projectId ?? "" },
      { enabled: hasLimits, staleTime: 30_000, refetchInterval: 30_000 }
    )
  );

  const invalidate = useCallback(
    () =>
      projectId
        ? queryClient.invalidateQueries({ queryKey: trpc.usage.get.queryKey({ projectId }) })
        : Promise.resolve(),
    [projectId, queryClient, trpc]
  );

  return {
    hasLimits,
    data: query.data ?? null,
    isPending: plansLoading || (hasLimits && query.isPending),
    invalidate,
  };
};

/** "Resets in 7h", "Resets in 25 min", "Resets soon". */
export const formatResetsIn = (iso: string, now: number = Date.now()): string => {
  const ms = new Date(iso).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 60_000) return "Resets soon";
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return `Resets in ${Math.round(hours / 24)} days`;
  if (hours >= 1) return `Resets in ${hours}h`;
  return `Resets in ${Math.max(1, Math.round(ms / 60_000))} min`;
};
