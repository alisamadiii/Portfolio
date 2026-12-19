"use client";

import { useState } from "react";
import { format, formatDistanceToNowStrict, parseISO } from "date-fns";
import { ArrowDown, ArrowUp } from "lucide-react";

import { formatPct, shortDuration, type SitewatchSite, type SitewatchUptime } from "@workspace/trpc/lib/sitewatch-shared";
import { cn } from "@workspace/ui/lib/utils";

import { Card } from "@/components/ds/ui/card";

const ago = (iso: string | null) => (iso ? formatDistanceToNowStrict(parseISO(iso), { addSuffix: true }) : "—");

/** Current status, last check and the 24h strip. Site Monitor dashboard. */
export function UptimeCards({ site, uptime }: { site: SitewatchSite; uptime: SitewatchUptime }) {
  const down = site.uptimeStatus === "down";
  const since = down ? uptime.downSince : uptime.upSince;
  // Render clock for "up for" (stable across re-renders).
  const [now] = useState(() => Date.now());

  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.3fr]">
      <Stat label="Current status">
        {site.uptimeStatus === "unknown" ? (
          <span className="text-2xl font-semibold text-faint">—</span>
        ) : (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-2xl font-semibold",
              down ? "text-danger" : "text-success-text"
            )}
          >
            {down ? <ArrowDown className="size-5" aria-hidden /> : <ArrowUp className="size-5" aria-hidden />}
            {down ? "Down" : "Up"}
          </span>
        )}
        <span className="text-[13px] text-dim">
          {since ? `${down ? "Down" : "Up"} for ${shortDuration(now - parseISO(since).getTime())}` : "Waiting for the first check"}
        </span>
      </Stat>
      <Stat label="Last check">
        <span className={cn("text-2xl font-semibold", !uptime.lastCheckAt && "text-faint")}>
          {ago(uptime.lastCheckAt)}
        </span>
        <span className="text-[13px] text-dim">Checked every {site.pingEveryMinutes}m</span>
      </Stat>
      <Stat
        label="Last 24 hours"
        aside={
          <span className={cn("text-[13px] font-semibold", uptime.pct24h == null ? "text-faint" : "text-success-text")}>
            {formatPct(uptime.pct24h)}
          </span>
        }
        className="sm:col-span-2 xl:col-span-1"
      >
        <div className="flex h-9 items-stretch gap-[2px]" aria-label="Uptime over the last 24 hours">
          {uptime.bar24h.map((slot) => (
            <span
              key={slot.from}
              title={`${format(slot.from, "MMM d, h:mm a")}: ${slot.state === "none" ? "no data" : slot.state}`}
              className={cn(
                "flex-1 rounded-[2px]",
                slot.state === "up" && "bg-success",
                slot.state === "down" && "bg-danger",
                slot.state === "none" && "bg-divider"
              )}
            />
          ))}
        </div>
      </Stat>
    </div>
  );
}

function Stat({
  label,
  aside,
  className,
  children,
}: {
  label: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("flex flex-col gap-2 px-5 py-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-dim">{label}</span>
        {aside}
      </div>
      {children}
    </Card>
  );
}
