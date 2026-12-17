"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, Check, Eye, Lock, LockKeyhole, X } from "lucide-react";

import { FREE_PLAN, type Entitlement } from "@workspace/trpc/lib/payment/plans";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { buttonClass, Button } from "@/components/ds/ui/button";
import type { NavItem } from "@/lib/apps";

import { LOCKED_CONFIGS, genericConfig } from "./locked-configs";

/**
 * A page the project's plan doesn't open (SPEC-locked-pages): the real page
 * with sample data, blurred, under a card that says what it does and how to
 * get it. Plans are priced per client and set up by our team (no public
 * tiers, Ali 2026-12-17), so the button sends a request: no plan names or
 * prices here.
 */
export function LockedFeature({ item, entitlement }: { item: NavItem; entitlement: Entitlement }) {
  const [sample, setSample] = useState(false);
  const config = LOCKED_CONFIGS[item.id] ?? genericConfig(item);
  const free = entitlement.plan === FREE_PLAN;
  const Icon = item.icon ?? LockKeyhole;

  const subject = free ? "Set up a plan for my website" : `Add ${item.label} to my plan`;
  const cta = free ? "Ask for a plan" : `Ask for ${item.label}`;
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

              <div className="flex flex-col gap-2 sm:flex-row">
                {ask(cn(buttonClass("primary"), "h-11 flex-1 text-[15px]"))}
                <Button className="h-11" icon={<Eye className="size-4" />} onClick={() => setSample(true)}>
                  See a sample
                </Button>
              </div>
              <p className="text-[13px] text-dim">
                {free
                  ? "Plans are priced for each website and set up by our team."
                  : "Our team updates your plan, usually the same day."}
              </p>
            </div>
          </div>
        </>
      )}

      {sample && (
        <div className="absolute inset-x-0 bottom-5 z-10 flex justify-center px-4 animate-in fade-in slide-in-from-bottom-4 duration-300 motion-reduce:animate-none">
          <div className="flex w-full max-w-[720px] flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface px-4 py-3 shadow-xl">
            <span className="rounded bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-text">Sample data</span>
            <span className="min-w-0 flex-1 text-sm">Like it? Get this for your business.</span>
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
};
