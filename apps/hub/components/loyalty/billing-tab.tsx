"use client";

import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { LOYALTY_PLANS } from "@workspace/trpc/lib/loyalty/plans";

import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Progress } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { PlanCards } from "./plan-cards";
import { useLoyaltyStatus } from "./shared";

/** The Loyalty plan (its own subscription, separate from the website plan): usage, switch, invoices. */
export function BillingTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useLoyaltyStatus();
  const portal = useMutation(
    trpc.loyalty.billing.portal.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't open billing.")),
    })
  );
  if (!status.data) return null;
  const s = status.data;
  const plan = s.tier ? LOYALTY_PLANS[s.tier] : null;
  const cap = s.limits?.members ?? null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-base font-semibold">
              {plan ? `Loyalty ${plan.label}` : s.free ? "Free" : "Admin access"}
              {s.cancelAtPeriodEnd && <Badge tone="warning">Ends {s.currentPeriodEnd ? format(new Date(s.currentPeriodEnd), "MMM d") : "soon"}</Badge>}
            </span>
            <span className="text-[13px] text-dim">
              {plan
                ? `$${plan.amount / 100} a month, billed separately from your website plan.`
                : s.free
                  ? `Up to ${cap ?? 0} members to try it out. Choose a plan below for more members and the lock-screen pop-up.`
                  : "No Loyalty plan on this project; admins see everything."}
            </span>
          </div>
          {s.subscribed && s.canEdit && (
            <Button icon={<ExternalLink className="size-4" />} disabled={portal.isPending} onClick={() => portal.mutate({ projectId })}>
              Invoices and payment
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[13px]">
            <span className="text-dim">Members</span>
            <span className="font-medium">
              {s.members.toLocaleString("en-US")}
              {cap != null ? ` of ${cap.toLocaleString("en-US")}` : " · unlimited"}
            </span>
          </div>
          {cap != null && <Progress value={(s.members / cap) * 100} />}
          {cap != null && s.members >= cap && <p className="text-[13px] text-dim">The card is full: new customers see &ldquo;Ask staff&rdquo;. {plan ? "Upgrade" : "Choose a plan"} to take more members.</p>}
        </div>
      </Card>
      <PlanCards current={s.tier} canEdit={s.canEdit} />
    </div>
  );
}
