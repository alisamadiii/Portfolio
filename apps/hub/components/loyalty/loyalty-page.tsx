"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Stamp } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";
import { UnderlineTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { appPath } from "@/lib/paths";
import { handleCmsError } from "@/lib/trpc-errors";

import { BillingTab } from "./billing-tab";
import { CardTab } from "./card-tab";
import { FormTab } from "./form-tab";
import { MembersTab } from "./members-tab";
import { PlanCards } from "./plan-cards";
import { useLoyaltyStatus } from "./shared";
import { ShareTab } from "./share-tab";

export type LoyaltyTab = "card" | "form" | "share" | "members" | "billing";

const TABS: { id: LoyaltyTab; label: string }[] = [
  { id: "card", label: "Card" },
  { id: "form", label: "Sign-up form" },
  { id: "share", label: "Share" },
  { id: "members", label: "Members" },
  { id: "billing", label: "Billing" },
];

const DESCRIPTION = "A stamp card your customers keep in Apple Wallet. Staff add a stamp on every visit; a full card earns the reward.";

/** Loyalty: its own subscription. No plan = the plan cards; otherwise the five tabs. */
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
    router.replace(appPath("loyalty"));
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const header = (withTabs: boolean, actions?: React.ReactNode) => (
    <PageHeader
      title="Loyalty"
      description={DESCRIPTION}
      actions={actions}
      tabs={
        withTabs ? (
          <UnderlineTabs label="Loyalty" items={TABS} value={tab} onChange={(id) => router.push(appPath("loyalty", id === "card" ? "" : id))} />
        ) : undefined
      }
    />
  );

  if (status.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header(false)}
        <Skeleton className="h-[360px] rounded-card" />
      </div>
    );
  }
  if (status.isError) {
    return (
      <div className="flex flex-col gap-6">
        {header(false)}
        <Card>
          <EmptyState icon={<Stamp className="size-5" />} title="Couldn't load Loyalty" text={handleCmsError(status.error, "Try again in a moment.")} />
        </Card>
      </div>
    );
  }

  const s = status.data;
  if (!s.active) {
    return (
      <div className="flex flex-col gap-6">
        {header(false)}
        <PlanCards current={null} canEdit={s.canEdit} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header(true, (tab === "card" || tab === "form") && s.canEdit ? <PublishButton /> : undefined)}
      {tab === "card" && <CardTab />}
      {tab === "form" && <FormTab />}
      {tab === "share" && <ShareTab />}
      {tab === "members" && <MembersTab />}
      {tab === "billing" && <BillingTab />}
    </div>
  );
}

function PublishButton() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const publish = useMutation(
    trpc.loyalty.settings.publish.mutationOptions({
      onSuccess: async () => {
        toast.success("Published. Cards in Wallet update in a minute.");
        await queryClient.invalidateQueries({ queryKey: trpc.loyalty.settings.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't publish.")),
    })
  );
  const pending = q.data?.pending ?? false;
  return (
    <div className="flex items-center gap-3">
      <span className="text-[13px] text-dim">{!q.data ? "" : pending ? "Unpublished changes" : q.data.publishedAt ? "Live" : "Not published yet"}</span>
      <Button variant="primary" disabled={(!pending && !!q.data?.publishedAt) || publish.isPending} onClick={() => publish.mutate({ projectId })}>
        {publish.isPending ? "Publishing…" : "Publish"}
      </Button>
    </div>
  );
}
