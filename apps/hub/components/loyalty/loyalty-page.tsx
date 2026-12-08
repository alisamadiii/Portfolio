"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ScanLine, Stamp } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { ButtonAnchor } from "@/components/ds/ui/button";
import { EmptyState } from "@/components/ds/ui/misc";
import { handleCmsError } from "@/lib/trpc-errors";

import { DesignTab } from "./design-tab";
import { MembersTab } from "./members-tab";
import { MessagesTab } from "./messages-tab";
import { PlanTab } from "./plan-tab";
import { LoyaltyTabs, StatusBadge, useLoyaltyStatus, type LoyaltyTab } from "./shared";
import { ShareTab } from "./share-tab";

/**
 * Grow → Loyalty: a full-width studio. Header (status + Open scanner), then
 * Members (home) · Design · Messages · Share · Plan. Spec:
 * client-hub-design/loyalty-handoff/.
 */
export function LoyaltyPage({ tab }: { tab: LoyaltyTab }) {
  const status = useLoyaltyStatus();
  const router = useRouter();
  const queryClient = useQueryClient();
  const trpc = useTRPC();

  // Back from Stripe Checkout: the webhook may land a moment later.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("purchase") !== "success") return;
    toast.success("Thanks! Your Loyalty plan is active.");
    const t = setInterval(() => void queryClient.invalidateQueries({ queryKey: trpc.loyalty.status.pathKey() }), 2500);
    const stop = setTimeout(() => clearInterval(t), 20_000);
    router.replace("/loyalty/plan");
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s = status.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <header className="shrink-0 border-b border-line bg-surface px-4 pt-[18px] sm:px-7">
        <div className="flex items-start gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-coral-soft text-coral-deep max-sm:hidden">
            <Stamp className="size-5" strokeWidth={1.8} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[20px] font-semibold tracking-[-0.01em]">Loyalty</h1>
              {s && <StatusBadge state={s.state} />}
            </div>
            <p className="truncate text-[13px] text-dim max-sm:hidden">
              {s ? `Stamp card in Apple Wallet · ${s.stampsRequired} stamps = ${s.rewardText}` : "Stamp card in Apple Wallet"}
            </p>
          </div>
          {s?.scannerUrl && (
            <ButtonAnchor size="sm" href={s.scannerUrl} target="_blank" rel="noreferrer" icon={<ScanLine className="size-3.5" />}>
              <span className="max-sm:hidden">Open scanner</span>
              <span className="sm:hidden">Scanner</span>
            </ButtonAnchor>
          )}
        </div>
        <div className="mt-3">
          <LoyaltyTabs />
        </div>
      </header>

      {status.isPending ? (
        <div className="flex flex-col gap-4 p-7">
          <Skeleton className="h-20 rounded-card" />
          <Skeleton className="h-72 rounded-card" />
        </div>
      ) : status.isError ? (
        <EmptyState icon={<Stamp className="size-5" />} title="Couldn't load Loyalty" text={handleCmsError(status.error, "Try again in a moment.")} />
      ) : tab === "design" ? (
        <DesignTab />
      ) : tab === "messages" ? (
        <MessagesTab />
      ) : tab === "share" ? (
        <ShareTab />
      ) : tab === "plan" ? (
        <PlanTab />
      ) : (
        <MembersTab />
      )}
    </div>
  );
}
