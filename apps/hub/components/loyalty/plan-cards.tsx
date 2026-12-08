"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { LOYALTY_INCLUDED, LOYALTY_PLANS, LOYALTY_TIERS, type LoyaltyTier } from "@workspace/trpc/lib/loyalty/plans";
import { cn } from "@workspace/ui/lib/utils";

import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

const limitLines = (tier: LoyaltyTier) => {
  const l = LOYALTY_PLANS[tier].limits;
  return [
    l.members == null ? "Unlimited members" : `Up to ${l.members.toLocaleString("en-US")} members`,
    l.locations === 1 ? "1 location" : `Up to ${l.locations} locations`,
    l.geo ? "Shows on the lock screen near your shop" : null,
  ].filter((x): x is string => !!x);
};

/** Basic / Pro / Business. No plan: Choose opens Stripe Checkout. On a plan: Switch changes it. */
export function PlanCards({ current, canEdit }: { current: LoyaltyTier | null; canEdit: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const checkout = useMutation(
    trpc.loyalty.billing.checkout.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't open checkout.")),
    })
  );
  const change = useMutation(
    trpc.loyalty.billing.changeTier.mutationOptions({
      onSuccess: async () => {
        toast.success("Plan changed. It can take a few seconds to show here.");
        await queryClient.invalidateQueries({ queryKey: trpc.loyalty.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't change the plan.")),
    })
  );
  const busy = checkout.isPending || change.isPending;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        {LOYALTY_TIERS.map((tier) => {
          const plan = LOYALTY_PLANS[tier];
          const isCurrent = current === tier;
          return (
            <Card key={tier} className={cn("flex flex-col gap-4 p-6", tier === "pro" && !current && "border-coral")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{plan.label}</h3>
                {isCurrent ? <Badge tone="success">Your plan</Badge> : tier === "pro" && !current ? <Badge tone="coral">Most popular</Badge> : null}
              </div>
              <p>
                <span className="text-[26px] font-semibold tracking-[-0.02em]">${plan.amount / 100}</span>
                <span className="text-sm text-dim"> / month</span>
              </p>
              <ul className="flex flex-1 flex-col gap-2 text-sm">
                {limitLines(tier).map((line) => (
                  <li key={line} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-coral-text" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
              {canEdit &&
                (isCurrent ? (
                  <Button disabled>Current plan</Button>
                ) : current ? (
                  <Button disabled={busy} onClick={() => change.mutate({ projectId, tier })}>
                    {LOYALTY_PLANS[tier].amount > LOYALTY_PLANS[current].amount ? "Upgrade" : "Downgrade"}
                  </Button>
                ) : (
                  <Button variant={tier === "pro" ? "primary" : "outline"} disabled={busy} onClick={() => checkout.mutate({ projectId, tier })}>
                    Choose {plan.label}
                  </Button>
                ))}
            </Card>
          );
        })}
      </div>
      <Card soft className="px-6 py-4">
        <p className="mb-2 text-sm font-semibold">Every plan includes</p>
        <ul className="grid gap-x-6 gap-y-1.5 text-[13px] text-ink-3 sm:grid-cols-2">
          {LOYALTY_INCLUDED.map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-coral-text" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
        {!canEdit && <p className="mt-3 text-[13px] text-dim">Only full-access members can choose a plan.</p>}
      </Card>
    </div>
  );
}
