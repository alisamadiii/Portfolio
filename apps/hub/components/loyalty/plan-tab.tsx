"use client";

import { useMutation } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { FileText, Pause, Play } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { LOYALTY_PLANS } from "@workspace/trpc/lib/loyalty/plans";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { PlanCards } from "./plan-cards";
import { useInvalidateLoyalty, useLoyaltyStatus } from "./shared";

/** Plan: the Loyalty subscription (separate from the website plan), usage bars, plans, and Pause. */
export function PlanTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useLoyaltyStatus();
  const invalidate = useInvalidateLoyalty();
  const portal = useMutation(
    trpc.loyalty.billing.portal.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't open billing.")),
    })
  );
  const setEnabled = useMutation(
    trpc.loyalty.settings.setEnabled.mutationOptions({
      onSuccess: async (_, v) => {
        toast.success(v.enabled ? "The card is back on." : "Paused. Cards in Wallet keep showing.");
        await invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  if (!status.data) return null;
  const s = status.data;
  const plan = s.tier ? LOYALTY_PLANS[s.tier] : null;
  const cap = s.limits.members;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-5 px-4 py-6 sm:px-7">
        {s.isAdmin && !s.subscribed && <p className="text-[13px] text-dim">Admin view · no plan needed. Everything is unlocked.</p>}

        <Card className="flex flex-wrap gap-8 p-6">
          <div className="flex min-w-[240px] flex-[1_1_280px] flex-col gap-1.5">
            <span className="text-[13px] text-dim">Your plan</span>
            <span className="flex items-baseline gap-2">
              <span className="text-[24px] font-semibold">{plan ? plan.label : s.free ? "Free" : "Admin"}</span>
              {plan && <span className="text-sm text-ink-3">${plan.amount / 100} / month</span>}
            </span>
            <span className="text-[13px] text-dim">
              {plan
                ? s.currentPeriodEnd
                  ? `${s.cancelAtPeriodEnd ? "Ends" : "Renews"} ${format(parseISO(s.currentPeriodEnd), "MMM d, yyyy")} · billed separately from your website plan`
                  : "Billed separately from your website plan"
                : s.free
                  ? `Try it with up to ${cap ?? 0} members. Choose a plan for more.`
                  : "No Loyalty plan on this project."}
            </span>
            {s.subscribed && s.canEdit && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" disabled={portal.isPending} onClick={() => portal.mutate({ projectId })}>
                  Manage payment
                </Button>
                <Button size="sm" icon={<FileText className="size-3.5" />} disabled={portal.isPending} onClick={() => portal.mutate({ projectId })}>
                  Invoices
                </Button>
              </div>
            )}
          </div>
          <div className="flex min-w-[260px] flex-[2_1_420px] flex-col gap-5">
            <Usage
              label="Members"
              used={s.members}
              cap={cap}
              note={
                cap != null && s.members >= cap
                  ? "The card is full: new sign-ups pause until you upgrade. Existing cards keep working."
                  : "Members over the limit can still use their cards; new sign-ups pause."
              }
            />
            <Usage label="Locations" used={s.locations} cap={s.limits.locations} note="Set in Design → Near your shop." />
          </div>
        </Card>

        <PlanCards current={s.tier} canEdit={s.canEdit} />

        <Card className="flex flex-wrap items-center gap-4 px-6 py-5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-coral-soft text-coral-deep">
            {s.enabled ? <Pause className="size-4" /> : <Play className="size-4" />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-semibold">{s.enabled ? "Pause the card" : "The card is paused"}</span>
            <span className="text-[13px] text-dim">Stops new sign-ups and the scanner. Cards already in Wallet keep showing.</span>
          </div>
          {s.canEdit && (
            <Button disabled={setEnabled.isPending} onClick={() => setEnabled.mutate({ projectId, enabled: !s.enabled })}>
              {s.enabled ? "Pause" : "Turn back on"}
            </Button>
          )}
        </Card>
      </div>
    </div>
  );
}

function Usage({ label, used, cap, note }: { label: string; used: number; cap: number | null; note: string }) {
  const pct = cap ? Math.min(100, (used / cap) * 100) : 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="text-ink-3">
          <b className="font-semibold text-ink">{used.toLocaleString("en-US")}</b> {cap == null ? "· unlimited" : `of ${cap.toLocaleString("en-US")}`}
        </span>
      </div>
      {cap != null && (
        <div className="h-2 overflow-hidden rounded-full bg-subtle">
          {/* Amber from 80% of the cap (we don't email about it). */}
          <div className={cn("h-full rounded-full", pct >= 80 ? "bg-warning" : "bg-coral")} style={{ width: `${Math.max(pct, used ? 2 : 0)}%` }} />
        </div>
      )}
      <span className="text-[13px] text-dim">{note}</span>
    </div>
  );
}
