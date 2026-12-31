"use client";

import { useState } from "react";
import { AlertTriangle, ArrowRight, Check, Clock, Sparkles, X } from "lucide-react";

import { isSnoozable, type Alert } from "@workspace/trpc/lib/home/alerts-shared";
import { cn } from "@workspace/ui/lib/utils";

import { ButtonAnchor, ButtonLink, buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Progress } from "@/components/ds/ui/misc";

/** The one action every alert has: an in-hub link, or off-site (Stripe checkout, GitHub). */
function AlertAction({ alert, variant, className }: { alert: Alert; variant: "primary" | "outline" | "dark"; className?: string }) {
  const a = alert.action;
  if (!a) return null;
  const icon = <ArrowRight className="size-3.5" aria-hidden />;
  return a.external ? (
    <ButtonAnchor href={a.href} target="_blank" rel="noopener noreferrer" variant={variant} size="sm" trailingIcon={icon} className={className}>
      {a.label}
    </ButtonAnchor>
  ) : (
    <ButtonLink href={a.href} variant={variant} size="sm" trailingIcon={icon} className={className}>
      {a.label}
    </ButtonLink>
  );
}

/** Critical problem above the greeting. Can't be closed: it goes away when the cause is fixed. */
export function CriticalBanner({ alert }: { alert: Alert }) {
  return (
    <section
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-danger/40 bg-danger-soft px-5 py-4"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-danger text-on-inverse">
        <AlertTriangle className="size-[18px]" aria-hidden />
      </span>
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold text-danger-text">{alert.title}</span>
        {alert.body && <span className="text-[13px] text-ink-2">{alert.body}</span>}
      </div>
      <AlertAction alert={alert} variant="dark" className="bg-danger hover:bg-danger hover:brightness-95" />
    </section>
  );
}

const dotClass = (a: Alert) =>
  a.tag === "Broken" ? "bg-danger" : a.tag === "Urgent" ? "bg-coral" : "bg-warning";

/** "To do": warnings and unfinished setup, 3 at a time. Empty = all caught up. */
export function TodoCard({
  todo,
  setup,
  onSnooze,
}: {
  todo: Alert[];
  setup: { done: number; total: number };
  onSnooze: (alertId: string) => void;
}) {
  const [all, setAll] = useState(false);

  if (todo.length === 0) {
    return (
      <Card className="flex items-center gap-3.5 px-5 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-text">
          <Check className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">You&apos;re all caught up</span>
          <span className="text-[13px] text-dim">Nothing needs you today. We&apos;ll put anything new here.</span>
        </div>
      </Card>
    );
  }

  const shown = all ? todo : todo.slice(0, 3);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          To do
          <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-subtle px-2 text-xs font-medium text-ink-3">
            {todo.length}
          </span>
        </h2>
        {setup.done < setup.total && (
          <span className="flex items-center gap-3 text-[13px] text-dim">
            Setup {setup.done} of {setup.total} done
            <Progress value={(setup.done / setup.total) * 100} className="w-[90px]" />
          </span>
        )}
      </div>
      <ul>
        {shown.map((a, i) => (
          <li
            key={a.id}
            className="flex flex-col gap-3 border-b border-divider px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-4"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <span className={cn("mt-[7px] size-2 shrink-0 rounded-full", dotClass(a))} aria-hidden />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {a.title}
                  {a.tag && (
                    <span
                      className={cn(
                        "inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold",
                        a.tag === "Broken" ? "bg-danger-soft text-danger-text" : "bg-coral-soft text-coral-deep"
                      )}
                    >
                      {a.tag}
                    </span>
                  )}
                </span>
                {a.body && <span className="text-[13px] text-dim">{a.body}</span>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 pl-[22px] sm:pl-0">
              {a.tag !== "Broken" && isSnoozable(a.id) && (
                <button
                  type="button"
                  onClick={() => onSnooze(a.id)}
                  aria-label={`Snooze "${a.title}" for 1 day`}
                  title="Snooze for 1 day"
                  className="inline-flex size-8 items-center justify-center rounded-control text-faint hover:bg-hover hover:text-ink-3 focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none"
                >
                  <Clock className="size-4" aria-hidden />
                </button>
              )}
              <AlertAction alert={a} variant={i === 0 ? "primary" : "outline"} />
            </div>
          </li>
        ))}
      </ul>
      {todo.length > 3 && (
        <div className="border-t border-divider px-5 py-3">
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-coral-text hover:text-coral-deep"
          >
            {all ? "Show less" : `See all ${todo.length}`}
            {!all && <ArrowRight className="size-3.5" aria-hidden />}
          </button>
        </div>
      )}
    </Card>
  );
}

/** One new app the project doesn't use yet. ✕ hides it for good; the app then shows in Your tools. */
export function AnnouncementCard({ alert, onDismiss }: { alert: Alert; onDismiss: () => void }) {
  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-coral-soft text-coral-deep">
        <Sparkles className="size-5" aria-hidden />
      </span>
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
          <span className="inline-flex h-5 items-center rounded bg-coral-soft px-1.5 text-[11px] font-semibold text-coral-deep">
            New app
          </span>
          {alert.title}
        </span>
        {alert.body && <span className="text-[13px] text-dim">{alert.body}</span>}
      </div>
      <div className="flex items-center gap-1">
        <AlertAction alert={alert} variant="dark" />
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Dismiss ${alert.title}`}
          className={buttonClass("ghost", "sm", "w-8 px-0 text-faint hover:text-ink-3")}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </Card>
  );
}
