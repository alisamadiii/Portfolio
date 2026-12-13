"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

import { Spinner } from "@workspace/ui/components/spinner";

import { useTRPC } from "@workspace/trpc/client";

import { useEntitlement } from "@/hooks/use-plans";
import { useProjectId } from "@/hooks/use-repo";

import { WebsitePlanCards } from "@/components/billing/website-plan-cards";
import { AdminOfferCard } from "@/components/billing/plan-offer-panel";
import {
  ProjectManage,
  ProjectPlans,
} from "@/components/billing/project-billing";
import { PageHeader } from "@/components/ds/layout/page-header";
import { PanelError } from "@/components/settings/panel-error";

/**
 * Plan: this site's plan (reusing the picker / manage
 * blocks), with the delete-site zone at the bottom since deleting settles the
 * subscription first.
 */
export function AgencyBillingPage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { refresh: refreshPlans } = useEntitlement(projectId);

  const { data, isLoading, error, refetch, isRefetching } = useQuery(
    trpc.cms.subscription.getProject.queryOptions({ projectId })
  );

  // Back from Stripe checkout: the webhook writes the row asynchronously, so
  // clear the flag and refetch (twice, to outrun webhook lag).
  const handledReturn = useRef(false);
  useEffect(() => {
    if (handledReturn.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("purchase") !== "success") return;
    handledReturn.current = true;
    url.searchParams.delete("purchase");
    window.history.replaceState(null, "", url.toString());
    void refetch();
    void refreshPlans();
    const t = setTimeout(() => {
      void refetch();
      void refreshPlans();
    }, 2500);
    return () => clearTimeout(t);
  }, [refetch, refreshPlans]);

  return (
    <>
      <PageHeader
        title="Website plan"
        description="What this website is on and what it includes. Invoices live on account Billing."
        docs="client-hub/settings#billing-your-site"
      />
      {/* Wide for the four tier cards; the other cards keep max-w-screen-md. */}
      <div className="max-w-screen-xl">
        {error ? (
          <PanelError
            title="Failed to load billing"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isRefetching}
          />
        ) : isLoading || !data ? (
          <div className="flex justify-center py-24">
            <Spinner className="text-muted-foreground size-6" />
          </div>
        ) : !data.subscription || data.subscription.status === "canceled" ? (
          <ProjectPlans projectId={data.projectId} />
        ) : (
          <div className="space-y-6">
            <div className="max-w-screen-md">
              <ProjectManage
                projectId={data.projectId}
                subscription={data.subscription}
                canManage={data.canManage}
              />
            </div>
            {/* Every tier, so the client can ask to switch (Ali, 2026-12-13). */}
            <WebsitePlanCards projectId={data.projectId} />
            {/* Admins can still prepare a replacement plan. */}
            <div className="max-w-screen-md">
              <AdminOfferCard projectId={data.projectId} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
