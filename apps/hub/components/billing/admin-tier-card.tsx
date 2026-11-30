"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import {
  TIER_DESCRIPTIONS,
  TIER_LABELS,
  TIERS,
  type Tier,
} from "@workspace/trpc/lib/payment/tiers";
import { useCurrentUser } from "@workspace/auth/hooks/use-user";

import { isAdminUser } from "@/lib/authz-shared";

import { Badge } from "@/components/ds/ui/badge";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { SegmentedTabs } from "@/components/ds/ui/tabs";

/**
 * Admin-only: the website's workspace tier (Free / Basic / Pro), which decides
 * AI chat and MCP access in content-pilot. Set by hand for now; a Stripe
 * subscription will drive it later.
 */
export function AdminTierCard({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const user = useCurrentUser().data?.user ?? null;
  const isAdmin = isAdminUser(user);

  const tierQuery = useQuery({
    ...trpc.cms.tier.get.queryOptions({ projectId }),
    enabled: isAdmin,
  });
  const setTier = useMutation(
    trpc.cms.tier.set.mutationOptions({
      onSuccess: (tier) => {
        queryClient.setQueryData(
          trpc.cms.tier.get.queryKey({ projectId }),
          tier
        );
        void queryClient.invalidateQueries({
          queryKey: trpc.cms.tier.mine.queryKey(),
        });
        toast.success(`Website moved to ${TIER_LABELS[tier]}.`);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  if (!isAdmin) return null;
  const tier = tierQuery.data;

  return (
    <Card>
      <CardHeader
        title="AI tier"
        divided
        action={<Badge tone="info">Admin only</Badge>}
      />
      <div className="flex flex-col gap-3 px-6 py-5">
        {tierQuery.error ? (
          <p className="text-dim text-sm">
            Could not load the tier: {tierQuery.error.message}
          </p>
        ) : (
          <>
            <div
              className={
                setTier.isPending || !tier
                  ? "pointer-events-none opacity-60"
                  : ""
              }
            >
              <SegmentedTabs
                label="AI tier"
                value={setTier.variables?.tier ?? tier ?? "free"}
                onChange={(id) => {
                  if (id !== tier)
                    setTier.mutate({ projectId, tier: id as Tier });
                }}
                items={TIERS.map((id) => ({ id, label: TIER_LABELS[id] }))}
              />
            </div>
            <p className="text-dim text-[13px]">
              {
                TIER_DESCRIPTIONS[
                  (setTier.variables?.tier ?? tier ?? "free") as Tier
                ]
              }
            </p>
          </>
        )}
      </div>
    </Card>
  );
}
