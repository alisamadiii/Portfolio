"use client";

import Link from "next/link";
import { Gauge } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { usageLevel, type UsageLevel } from "@workspace/trpc/lib/payment/plans";
import { cn } from "@workspace/ui/lib/utils";

import { formatResetsIn, useUsage } from "@/hooks/use-usage";

import { Badge } from "../ui/badge";
import { buttonClass } from "../ui/button";
import { Progress } from "../ui/misc";

/**
 * Credit-style meter in the top bar: today's chat conversations and AI edits
 * against the plan's caps. Renders nothing for plans without caps. The dot
 * turns coral at 80% and danger at the cap; the popover has the numbers,
 * the reset time and the two ways out (upgrade, or edit with your own AI).
 */
export function UsageMeter({ projectId, className }: { projectId: string; className?: string }) {
  const usage = useUsage(projectId);
  if (!usage.hasLimits) return null;
  const d = usage.data;

  const chatLevel = d ? usageLevel(d.chat.used, d.chat.limit) : "ok";
  const dayLevel = d ? usageLevel(d.edits.day.used, d.edits.day.limit) : "ok";
  const monthLevel = d ? usageLevel(d.edits.month.used, d.edits.month.limit) : "ok";
  const level = worst(chatLevel, d?.exempt ? "ok" : worst(dayLevel, monthLevel));

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Plan usage"
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-2 rounded-control bg-subtle px-2.5 text-xs font-medium text-ink hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              className
            )}
          />
        }
      >
        <Gauge className="size-[18px] text-ink-3" aria-hidden />
        <span className="hidden sm:inline">Usage</span>
        {level !== "ok" && (
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", level === "full" ? "bg-danger" : "bg-coral")}
          />
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] max-w-[calc(100vw-2rem)] gap-0 p-0">
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <span className="text-sm font-semibold text-ink">Usage</span>
          {d && <Badge tone="neutral">{d.label}</Badge>}
        </div>
        <div className="flex flex-col gap-4 border-t border-divider px-4 py-3.5">
          <Row
            title="Chat conversations today"
            detail={d ? count(d.chat.used, d.chat.limit) : "—"}
            value={d ? ratio(d.chat.used, d.chat.limit) : 0}
            level={chatLevel}
          />
          <Row
            title="Website edits"
            detail={
              d
                ? `${count(d.edits.day.used, d.edits.day.limit)} today · ${count(d.edits.month.used, d.edits.month.limit)} this month`
                : "—"
            }
            value={d ? Math.max(ratio(d.edits.day.used, d.edits.day.limit), ratio(d.edits.month.used, d.edits.month.limit)) : 0}
            level={worst(dayLevel, monthLevel)}
          />
          {d?.exempt && <p className="text-xs text-dim">Not enforced for admins.</p>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-divider px-4 py-3">
          <span className="whitespace-nowrap text-xs text-dim">{d ? formatResetsIn(d.resetsAt.day) : ""}</span>
          <span className="flex items-center gap-3 whitespace-nowrap text-xs font-medium">
            <Link href="/mcp-servers" className="text-coral-text hover:underline">
              Use your own AI
            </Link>
            <Link href="/settings/plan" className="text-coral-text hover:underline">
              Billing
            </Link>
          </span>
        </div>
        {d && level === "full" && (
          <div className="border-t border-divider px-4 py-3">
            <UpgradeCta upgradeTo={d.upgradeTo} />
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** "Upgrade" when a higher tier is sold, otherwise a request to Ali. */
export function UpgradeCta({ upgradeTo, className }: { upgradeTo: string | null; className?: string }) {
  if (upgradeTo) {
    return (
      <Link href="/settings/plan" className={buttonClass("primary", "sm", className)}>
        Upgrade
      </Link>
    );
  }
  // RequestDialog renders its own <button> trigger, so the child is a styled span.
  return (
    <RequestDialog defaultSubject="Upgrade My Plan">
      <span className={buttonClass("outline", "sm", className)}>Request more</span>
    </RequestDialog>
  );
}

function Row({ title, detail, value, level }: { title: string; detail: string; value: number; level: UsageLevel }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-medium text-ink">{title}</span>
        <span className={cn("tabular-nums", level === "full" ? "text-danger" : "text-dim")}>{detail}</span>
      </div>
      <Progress value={value} className={cn(level === "full" && "[&>div]:bg-danger")} />
    </div>
  );
}

const count = (used: number | null, limit: number | null) =>
  used === null ? "—" : limit === null ? `${used}` : `${used} / ${limit}`;

const ratio = (used: number | null, limit: number | null) =>
  used === null || limit === null || limit <= 0 ? 0 : Math.min(100, (used / limit) * 100);

const RANK: Record<UsageLevel, number> = { ok: 0, warn: 1, full: 2 };
const worst = (a: UsageLevel, b: UsageLevel): UsageLevel => (RANK[a] >= RANK[b] ? a : b);
