"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { formatCurrency } from "@/components/billing/shared";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { useEntitlement } from "@/hooks/use-plans";

type Tier = RouterOutputs["cms"]["subscription"]["planOptions"]["tiers"][number];

const number = (n: number | null | undefined) => (n == null ? "Unlimited" : n.toLocaleString("en-US"));

/**
 * Upgrade / Downgrade between the monthly website tiers. Only the tier item
 * of the subscription changes; setup fees and extras stay. Renders nothing
 * unless the project bills a switchable tier.
 */
export function ChangePlanButton({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const options = useQuery(trpc.cms.subscription.planOptions.queryOptions({ projectId }));
  const [open, setOpen] = useState(false);

  if (!options.data?.canSwitch || !options.data.current) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>Change plan</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto md:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Change plan</DialogTitle>
            <DialogDescription>
              Upgrades start now and you pay the difference for the rest of this month. Downgrades
              start now and the unused part is credited on your next invoice.
            </DialogDescription>
          </DialogHeader>
          <ChangePlanForm
            projectId={projectId}
            current={options.data.current}
            tiers={options.data.tiers}
            onDone={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ChangePlanForm({
  projectId,
  current,
  tiers,
  onDone,
}: {
  projectId: string;
  current: string;
  tiers: Tier[];
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { refresh } = useEntitlement(projectId);
  const [picked, setPicked] = useState<Tier["plan"] | null>(null);
  const currentAmount = tiers.find((t) => t.plan === current)?.amount ?? 0;

  const preview = useQuery(
    trpc.cms.subscription.previewPlanChange.queryOptions(
      { projectId, to: picked ?? "website:paid" },
      { enabled: !!picked && picked !== current, retry: false }
    )
  );

  const change = useMutation(
    trpc.cms.subscription.changePlan.mutationOptions({
      onSuccess: ({ plan }) => {
        toast.success(`You're on ${tiers.find((t) => t.plan === plan)?.label ?? "the new plan"} now.`);
        void refresh();
        void queryClient.invalidateQueries({ queryKey: trpc.cms.subscription.pathKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.usage.get.pathKey() });
        onDone();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const target = tiers.find((t) => t.plan === picked);
  const upgrade = target ? target.amount > currentAmount : false;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {tiers.map((tier) => {
          const isCurrent = tier.plan === current;
          const selected = tier.plan === picked;
          return (
            <button
              key={tier.plan}
              type="button"
              disabled={isCurrent}
              onClick={() => setPicked(tier.plan)}
              className={cn(
                "flex flex-col gap-3 rounded-card border bg-surface p-4 text-left transition-colors",
                selected ? "border-coral ring-1 ring-coral" : "border-line hover:border-line-strong",
                isCurrent && "cursor-default bg-canvas"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-semibold text-ink">{tier.label}</span>
                {isCurrent && <Badge tone="success">Current</Badge>}
              </div>
              <span className="text-sm text-ink">
                <span className="text-[22px] font-semibold tabular-nums">{formatCurrency(tier.amount)}</span>
                <span className="text-dim">/month</span>
              </span>
              <ul className="flex flex-col gap-1.5 text-[13px] text-dim">
                <Limit>{number(tier.limits?.chatConversationsPerDay)} chat conversations a day</Limit>
                <Limit>{number(tier.limits?.websiteEditsPerDay)} AI edits a day</Limit>
                <Limit>{number(tier.limits?.websiteEditsPerMonth)} AI edits a month</Limit>
              </ul>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="min-h-5 text-sm text-dim">
          {!target
            ? "Pick a plan."
            : preview.isPending
              ? "Checking the price…"
              : preview.isError
                ? preview.error.message
                : preview.data.prorationAmount > 0
                  ? `${formatCurrency(preview.data.prorationAmount, preview.data.currency)} today, then ${formatCurrency(preview.data.monthlyAmount, preview.data.currency)}/month.`
                  : preview.data.prorationAmount < 0
                    ? `${formatCurrency(-preview.data.prorationAmount, preview.data.currency)} credit on your next invoice, then ${formatCurrency(preview.data.monthlyAmount, preview.data.currency)}/month.`
                    : `${formatCurrency(preview.data.monthlyAmount, preview.data.currency)}/month from now on.`}
        </p>
        <Button
          variant="primary"
          disabled={!target || preview.isError || change.isPending}
          onClick={() => picked && change.mutate({ projectId, to: picked })}
        >
          {change.isPending
            ? "Changing…"
            : target
              ? `${upgrade ? "Upgrade" : "Downgrade"} to ${target.label}`
              : "Change plan"}
        </Button>
      </div>
    </div>
  );
}

function Limit({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-1.5">
      <Check className="mt-0.5 size-3.5 shrink-0 text-success-text" strokeWidth={2.5} />
      <span>{children}</span>
    </li>
  );
}
