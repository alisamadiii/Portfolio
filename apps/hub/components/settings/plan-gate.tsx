"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, LockKeyhole } from "lucide-react";

import { FREE_PLAN } from "@workspace/trpc/lib/payment/plans";
import { Spinner } from "@workspace/ui/components/spinner";

import { ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { IconTile } from "@/components/ds/ui/misc";
import { usePlans } from "@/hooks/use-plans";
import { useProjectId } from "@/hooks/use-repo";
import { paidNavFor, type NavItem } from "@/lib/apps";

/**
 * What a project without a monthly plan sees on a paid page: what the page
 * does and one way forward, the project's Billing page. Scrolls in its own box
 * so it also fits the edge-to-edge pages (Analytics, Local Rank).
 */
export function PlanRequired({ item }: { item: NavItem }) {
  const Icon = item.icon ?? LockKeyhole;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-auto px-4 py-16">
      <Card className="flex w-full max-w-[520px] flex-col items-center gap-4 px-6 py-10 text-center sm:px-10">
        <IconTile size={48}>
          <Icon className="size-6" />
        </IconTile>
        <div className="flex flex-col gap-2">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-balance text-ink">
            {item.label} needs an active plan
          </h1>
          {item.description && <p className="text-sm leading-relaxed text-pretty text-dim">{item.description}</p>}
          <p className="text-sm leading-relaxed text-pretty text-dim">
            Every tool in the sidebar comes with your site&apos;s monthly plan. Start one on the Billing page and this
            page opens right away.
          </p>
        </div>
        <ButtonLink variant="primary" href="/billing" trailingIcon={<ArrowRight className="size-4" />}>
          Go to billing
        </ButtonLink>
      </Card>
    </div>
  );
}

/**
 * Wraps every paid page (the (paid) route group): a project on the free plan
 * gets PlanRequired instead of the page, so the page's own queries never run
 * and never hit the server's 402. Admins always pass.
 */
export function PlanGate({ children }: { children: ReactNode }) {
  const projectId = useProjectId();
  const pathname = usePathname() ?? "";
  const plans = usePlans();
  const item = paidNavFor(pathname);

  if (!item || !projectId || plans.isAdmin) return children;
  if (plans.isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-dim" />
      </div>
    );
  }
  if (plans.forRepo(projectId).plan === FREE_PLAN) return <PlanRequired item={item} />;
  return children;
}
