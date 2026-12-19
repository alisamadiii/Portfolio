"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ArrowRight, Clock, Inbox, Star, User } from "lucide-react";

import type { Alert, AlertCard } from "@workspace/trpc/lib/home/alerts-shared";
import { cn } from "@workspace/ui/lib/utils";

export type StatCardData = {
  value: ReactNode;
  sub?: ReactNode;
  /** Right side, hidden on phones (Reply chip, sparkline, uptime bars). */
  extra?: ReactNode;
};

const CARDS: { id: AlertCard; label: string; icon: ReactNode; href: string }[] = [
  { id: "leads", label: "Leads", icon: <Inbox className="size-4" aria-hidden />, href: "/inbox" },
  { id: "visitors", label: "Visitors", icon: <User className="size-4" aria-hidden />, href: "/analytics" },
  { id: "time", label: "Time on site", icon: <Clock className="size-4" aria-hidden />, href: "/analytics" },
  { id: "website", label: "Website", icon: <Activity className="size-4" aria-hidden />, href: "/site-monitor" },
];

/** The 4 number cards: each whole card links to its page. 2×2 on phones. */
export function StatCards({
  data,
  badges,
}: {
  data: Record<AlertCard, StatCardData>;
  badges: Partial<Record<AlertCard, Alert>>;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {CARDS.map((c) => {
        const d = data[c.id];
        const badge = badges[c.id];
        return (
          <Link
            key={c.id}
            href={c.href}
            className="group flex min-w-0 flex-col gap-2 rounded-card border border-line bg-surface px-4 py-4 transition-colors hover:border-line-hover sm:px-5"
          >
            <span className="flex items-center gap-2 text-[13px] text-dim">
              {c.icon}
              {c.label}
              <ArrowRight className="ml-auto size-3.5 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
            {badge && (
              <span className="inline-flex h-[22px] w-fit items-center gap-1 rounded-full bg-success-soft px-2 text-xs font-medium text-success-text">
                <Star className="size-3" aria-hidden />
                {badge.title}
              </span>
            )}
            <div className="flex items-end justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{d.value}</span>
                {d.sub && <span className="truncate text-xs">{d.sub}</span>}
              </div>
              {d.extra && <div className="hidden shrink-0 sm:block">{d.extra}</div>}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

/** Tiny line for the Visitors card. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 96},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg width="96" height="32" viewBox="0 0 96 32" aria-hidden className="overflow-visible">
      <polyline points={pts} fill="none" stroke="var(--color-coral)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** The last 22 half-hour slots of Site Monitor's 24h strip. */
export function UptimeBars({ slots }: { slots: { state: "up" | "down" | "none"; from: number }[] }) {
  return (
    <span className="flex h-7 items-stretch gap-[2px]" aria-label="Uptime over the last 11 hours">
      {slots.slice(-22).map((s) => (
        <span
          key={s.from}
          className={cn(
            "w-[3px] rounded-[1px]",
            s.state === "up" && "bg-success",
            s.state === "down" && "bg-danger",
            s.state === "none" && "bg-divider"
          )}
        />
      ))}
    </span>
  );
}

/** "Reply" chip on the Leads card. */
export function ReplyChip() {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-warning-soft px-2.5 text-xs font-semibold text-warning-text">
      Reply
    </span>
  );
}
