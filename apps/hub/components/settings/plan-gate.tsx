"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { FREE_PLAN } from "@workspace/trpc/lib/payment/plans";
import { Spinner } from "@workspace/ui/components/spinner";

import { LockedFeature } from "@/components/locked/locked-feature";
import { usePlans } from "@/hooks/use-plans";
import { useProjectId } from "@/hooks/use-repo";
import { paidNavFor } from "@/lib/apps";

/**
 * Wraps every paid page (the (paid) route group): a project whose plan
 * doesn't open the page gets LockedFeature instead (2026-12-13: blurred sample
 * of the page, buy or upgrade), so the page's own queries never run and never
 * hit the server's 402. Admins see what the plan allows, like everyone.
 */
export function PlanGate({ children }: { children: ReactNode }) {
  const projectId = useProjectId();
  const pathname = usePathname() ?? "";
  const plans = usePlans();
  const item = paidNavFor(pathname);

  if (!item || !projectId) return children;
  if (plans.isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-dim" />
      </div>
    );
  }
  const entitlement = plans.forRepo(projectId);
  // No plan, or a page that needs more than this plan (Local Rank + Ranking: Business and Managed).
  if (entitlement.plan === FREE_PLAN || (item.feature && !plans.can(projectId, item.feature))) {
    return <LockedFeature item={item} entitlement={entitlement} />;
  }
  return children;
}
