"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, Check, Eye, Lock, LockKeyhole, X } from "lucide-react";

import {
  FREE_PLAN,
  PLANS,
  TIER_PLANS,
  planLabel,
  tierMonthly,
  type Entitlement,
  type TierPlan,
} from "@workspace/trpc/lib/payment/plans";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { formatCurrency } from "@/components/billing/shared";
import { buttonClass, Button } from "@/components/ds/ui/button";
import type { NavItem } from "@/lib/apps";

import { LOCKED_CONFIGS, genericConfig } from "./locked-configs";

const tierOf = (plan: TierPlan) => PLANS.website.tiers[plan.split(":")[1] as keyof typeof PLANS.website.tiers];
const dollars = (cents: number) => formatCurrency(cents).replace(/\.00$/, "");

/** The cheapest monthly tier that opens this page (all of them unless it needs a feature). */
function targetPlan(item: NavItem): TierPlan | null {
  return (
    TIER_PLANS.find((plan) => !item.feature || (tierOf(plan).features as readonly string[]).includes(item.feature)) ?? null
  );
}

/**
 * A page the project's plan doesn't open (SPEC-locked-pages): the real page
 * with sample data, blurred, under a card that says what it does and how to
 * get it. No plan → "buy" (ask for the cheapest plan that has it); a plan
 * without it → "upgrade" (switch to that plan). Plans are set up by our team,
 * so both buttons send a request. Names and prices come from PLANS.
 */
export function LockedFeature({ item, entitlement }: { item: NavItem; entitlement: Entitlement }) {
  const [sample, setSample] = useState(false);
  const config = LOCKED_CONFIGS[item.id] ?? genericConfig(item);
  const target = targetPlan(item);
  const targetPrice = target ? (tierMonthly(target)?.amount ?? 0) : 0;
  const targetLabel = target ? tierOf(target).label : "a monthly";
  const free = entitlement.plan === FREE_PLAN;
  const current = (TIER_PLANS as readonly string[]).includes(entitlement.plan) ? (entitlement.plan as TierPlan) : null;
  const currentPrice = current ? (tierMonthly(current)?.amount ?? 0) : null;
  const diff = currentPrice !== null ? targetPrice - currentPrice : null;
  const Icon = item.icon ?? LockKeyhole;

  const subject = free ? `Set up the ${targetLabel} plan for my website` : `Switch my website to the ${targetLabel} plan`;
  const cta = free ? `Start ${targetLabel} plan` : `Upgrade to ${targetLabel}`;
  const ask = (className: string) => (
    <RequestDialog defaultSubject={subject}>
      <span className={className}>
        {cta}
        <ArrowRight className="size-4" />
      </span>
    </RequestDialog>
  );

  return (
    <div className="relative flex min-h-[calc(100dvh-120px)] flex-1 overflow-hidden">
      {/* The page with sample data: blurred under the card, sharp in sample mode. */}
      <div
        aria-hidden={!sample}
        className={cn(
          "pointer-events-none absolute inset-0 overflow-hidden p-7 transition-[filter] duration-300 motion-reduce:transition-none select-none",
          !sample && "blur-[5px]"
        )}
      >
        {config.preview}
      </div>

      {!sample && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-canvas)_20%,transparent)_0%,color-mix(in_srgb,var(--color-canvas)_78%,transparent)_100%)]"
          />
          <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
            <div className="flex w-full max-w-[520px] flex-col gap-5 rounded-[16px] border border-line bg-surface/90 p-7 shadow-xl backdrop-blur-[18px] animate-in fade-in slide-in-from-bottom-4 duration-[600ms] motion-reduce:animate-none">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-[10px] bg-gradient-to-br from-coral to-warning text-on-coral">
                  <Icon className="size-5" />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-coral-text">{item.label}</span>
                  <span className="flex items-center gap-1 text-[13px] text-dim">
                    <Lock className="size-3" /> {free ? "Needs a plan" : "Not in your plan yet"}
                  </span>
                </span>
              </div>
              <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em] text-balance">{config.headline}</h1>
              <ul className="flex flex-col gap-2.5">
                {config.benefits.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-sm text-ink-3">
                    <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-deep">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {b}
                  </li>
                ))}
              </ul>

              {free || current === null ? (
                <div className="flex items-center justify-between gap-4 rounded-card border border-line bg-canvas px-4 py-3">
                  <span className="flex flex-col">
                    <span className="text-[13px] text-dim">{targetLabel} plan</span>
                    <span className="text-xl font-semibold tabular-nums">
                      {dollars(targetPrice)} <span className="text-sm font-normal text-dim">/month</span>
                    </span>
                  </span>
                  <span className="flex flex-col text-right text-[13px] text-dim">
                    <span>Cancel anytime</span>
                    <span>Opens once our team sets it up</span>
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div className="flex flex-col rounded-card border border-line bg-canvas px-3.5 py-3">
                    <span className="text-[13px] text-dim">Your plan</span>
                    <span className="text-sm font-semibold">
                      {planLabel(current)} {dollars(currentPrice ?? 0)}/mo
                    </span>
                  </div>
                  <ArrowRight className="size-4 text-faint" />
                  <div className="flex flex-col rounded-card border-2 border-coral bg-next-row px-3.5 py-3">
                    <span className="text-[13px] text-dim">Upgrade to</span>
                    <span className="text-sm font-semibold">
                      {targetLabel} {dollars(targetPrice)}/mo
                    </span>
                    {diff !== null && diff > 0 && <span className="text-xs text-coral-text">+{dollars(diff)}/mo</span>}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                {ask(cn(buttonClass("primary"), "h-11 flex-1 text-[15px]"))}
                <Button className="h-11" icon={<Eye className="size-4" />} onClick={() => setSample(true)}>
                  See a sample
                </Button>
              </div>
              <p className="text-[13px] text-dim">
                {free
                  ? `Also in ${targetLabel}: ${config.alsoIn ?? "every tool in the sidebar"}.`
                  : "Our team switches your plan, usually the same day."}
              </p>
            </div>
          </div>
        </>
      )}

      {sample && (
        <div className="absolute inset-x-0 bottom-5 z-10 flex justify-center px-4 animate-in fade-in slide-in-from-bottom-4 duration-300 motion-reduce:animate-none">
          <div className="flex w-full max-w-[720px] flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface px-4 py-3 shadow-xl">
            <span className="rounded bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-text">Sample data</span>
            <span className="min-w-0 flex-1 text-sm">
              Like it? Get this for your business ·{" "}
              <span className="font-semibold">
                {free || diff === null ? `${dollars(targetPrice)}/mo` : `+${dollars(Math.max(diff, 0))}/mo`}
              </span>
            </span>
            {ask(buttonClass("primary", "sm"))}
            <button
              type="button"
              aria-label="Back"
              onClick={() => setSample(false)}
              className="flex size-8 items-center justify-center rounded-control text-dim hover:bg-hover"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export type LockedConfig = {
  headline: string;
  benefits: [string, string, string];
  preview: ReactNode;
  /** "Also in {Plan}: …" on the buy card. */
  alsoIn?: string;
};
