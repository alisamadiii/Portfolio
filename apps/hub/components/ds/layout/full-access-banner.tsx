"use client";

import { useEffect, useState } from "react";
import { format, formatDistanceToNowStrict, isSameDay } from "date-fns";
import { Sparkles } from "lucide-react";

/**
 * Strip under the top bar while an admin's demo grant runs (Admin › Projects,
 * hub_project.full_access_until): says until when everything but Loyalty is
 * free. Hides itself the minute the grant ends, before the plan refetches.
 */
export function FullAccessBanner({ until }: { until: string }) {
  const end = new Date(until);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (end.getTime() <= now) return null;

  const when = isSameDay(end, now) ? `today at ${format(end, "h:mm a")}` : format(end, "EEE, MMM d 'at' h:mm a");
  return (
    <div role="status" className="border-b border-coral/30 bg-coral-soft">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:px-10">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-coral text-on-coral">
          <Sparkles className="size-3.5" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-[13px] text-ink-2">
          <span className="font-semibold text-coral-deep">Full access is on.</span> Every feature except Loyalty is
          free until <span className="font-medium text-ink">{when}</span>.
        </p>
        <span className="text-xs text-dim">{formatDistanceToNowStrict(end)} left</span>
      </div>
    </div>
  );
}
