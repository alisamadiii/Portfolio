"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import {
  FREE_PLAN,
  PLANS,
  planIncludesSource,
  TIER_PLANS,
  tierMonthly,
  WEBSITE_INCLUDED,
  type TierPlan,
} from "@workspace/trpc/lib/payment/plans";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { formatCurrency } from "@/components/billing/shared";
import { buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { useEntitlement } from "@/hooks/use-plans";
import { projectNav } from "@/lib/apps";

/** A plan limit as text: null is "Unlimited". */
export const limitNumber = (n: number | null | undefined) => (n == null ? "Unlimited" : n.toLocaleString("en-US"));

const tierOf = (plan: TierPlan) => PLANS.website.tiers[plan.split(":")[1] as keyof typeof PLANS.website.tiers];

const featureLines = (plan: TierPlan) => {
  const def = tierOf(plan);
  const limits = "limits" in def ? def.limits : null;
  return [
    ...(plan === "website:managed" ? ["No setup fee"] : []),
    `${limitNumber(limits?.chatConversationsPerDay)} chat conversations a day`,
    `${limitNumber(limits?.websiteEditsPerDay)} AI edits a day`,
    `${limitNumber(limits?.websiteEditsPerMonth)} AI edits a month`,
    ...(planIncludesSource(plan)
      ? ["Download your source code"]
      : ["We make your changes for you", "No source code download"]),
  ];
};

/**
 * The sidebar tools every monthly plan opens, read from the sidebar itself so
 * the cards follow it: paid core pages by name (Inbox, Site Monitor, Email),
 * then each group with its pages (SEO: Local Rank, Analytics, Local SEO),
 * then paid Settings tabs (Speed). Hidden rows (Ads) are left out.
 */
const toolLines = (plan: TierPlan) =>
  projectNav({ members: true, projectSettings: true }).flatMap((group) => {
    // Pages behind a feature the tier lacks are left out (Local Rank + Local SEO: Managed only).
    const features: readonly string[] = tierOf(plan).features;
    const items = group.items.filter((i) => !i.hidden && (!i.feature || features.includes(i.feature)));
    if (!group.label || group.tabs) return items.filter((i) => i.paid).map((i) => i.label);
    return items.some((i) => i.paid) ? [`${group.label}: ${items.map((i) => i.label).join(", ")}`] : [];
  });

/**
 * Every monthly website plan with its price and what it includes, on the
 * Plan page of a project with no plan (Ali, 2026-12-13). There is no
 * self-serve checkout for these: "Ask for X" sends a request and an admin
 * builds the checkout link (Client plan › Payment).
 */
export function WebsitePlanCards({ projectId }: { projectId?: string }) {
  // On a plan: its card says "Your plan", the others ask to switch. A custom
  // plan (agency:custom) can bill one of the tiers too: planOptions reads the
  // tier item off the Stripe subscription (owner or admin only; other roles
  // just see no mark on a custom plan).
  const trpc = useTRPC();
  const { entitlement } = useEntitlement(projectId);
  const onPlan = !!projectId && entitlement.plan !== FREE_PLAN;
  const options = useQuery(
    trpc.cms.subscription.planOptions.queryOptions({ projectId: projectId ?? "" }, { enabled: onPlan, retry: false })
  );
  const current: string | null =
    options.data?.current ?? ((TIER_PLANS as readonly string[]).includes(entitlement.plan) ? entitlement.plan : null);
  const custom = onPlan && !(TIER_PLANS as readonly string[]).includes(entitlement.plan);
  return (
    <div className="flex flex-col gap-4">
      {onPlan ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">All plans</h2>
          <p className="text-sm text-dim">Want more or less? Ask to switch and our team changes it. Prices are per month.</p>
        </div>
      ) : (
        <p className="text-sm text-dim">Pick a plan and our team sets it up for your website. Prices are per month.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TIER_PLANS.map((plan) => {
          const tier = tierOf(plan);
          const isCurrent = plan === current;
          const popular = plan === "website:pro" && !onPlan;
          return (
            <Card key={plan} className={cn("flex flex-col gap-4 p-6", isCurrent && "border-2 border-coral")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{tier.label}</h3>
                {isCurrent ? (
                  <span className="rounded bg-coral-soft px-2 py-0.5 text-xs font-medium text-coral-deep">
                    {custom ? "In your plan" : "Your plan"}
                  </span>
                ) : popular && (
                  <span className="rounded bg-coral-soft px-2 py-0.5 text-xs font-medium text-coral-deep">Most popular</span>
                )}
              </div>
              <p>
                <span className="text-[30px] font-semibold tracking-[-0.02em] tabular-nums">
                  {formatCurrency(tierMonthly(plan)?.amount ?? 0).replace(/\.00$/, "")}
                </span>
                <span className="text-sm text-dim"> / month</span>
              </p>
              <ul className="flex flex-col gap-2 text-sm">
                {featureLines(plan).map((line) => (
                  <li key={line} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
              <div className="flex flex-1 flex-col gap-2 border-t border-divider pt-4">
                <span className="text-[13px] font-medium text-dim">Tools</span>
                <ul className="flex flex-col gap-2 text-sm">
                  {toolLines(plan).map((line) => (
                    <li key={line} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              {isCurrent ? (
                <span className={cn(buttonClass("outline"), "pointer-events-none self-start opacity-60")}>Current plan</span>
              ) : (
                <RequestDialog
                  defaultSubject={
                    onPlan
                      ? `Switch my website to the ${tier.label} plan`
                      : `Set up the ${tier.label} plan for my website`
                  }
                >
                  <span className={buttonClass(popular ? "primary" : "outline")}>
                    {onPlan ? `Switch to ${tier.label}` : `Ask for ${tier.label}`}
                  </span>
                </RequestDialog>
              )}
            </Card>
          );
        })}
      </div>
      <Card className="px-6 py-5">
        <p className="mb-3 text-sm font-semibold">Every plan includes</p>
        <ul className="grid gap-x-6 gap-y-2 text-sm text-ink-3 sm:grid-cols-2">
          {WEBSITE_INCLUDED.map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
