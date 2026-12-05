"use client";

import { useState, type ReactNode } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Globe, TriangleAlert } from "lucide-react";

import { alignByIndex, type DayValue } from "@workspace/trpc/lib/analytics-shared";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";

import { Delta } from "./delta";
import type { ChartLine, ChartRow } from "./marker-chart";

/** Five tokens that stay readable side by side; a chart never draws more lines than this. */
export const LINE_COLORS = [
  "var(--color-coral)",
  "var(--color-info)",
  "var(--color-success)",
  "var(--color-warning)",
  "var(--color-ink)",
] as const;
export const MAX_LINES = LINE_COLORS.length;

/** Every report: cached 5 minutes, old numbers stay up while new ones load, no blind retries on Google's quota. */
export const REPORT_QUERY = { staleTime: 5 * 60_000, placeholderData: keepPreviousData, retry: false } as const;

export { AUTOMATIC_EVENTS } from "@workspace/trpc/lib/analytics-shared";

const numberFormat = new Intl.NumberFormat("en-US");
export const formatNumber = (value: number) => numberFormat.format(Math.round(value));
export const formatRate = (rate: number | null | undefined) =>
  rate == null ? "—" : `${(rate * 100).toFixed(rate * 100 >= 10 ? 0 : 1)}%`;
export const formatDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};
export const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");

export const dayLabel = (day: string, pattern = "MMM d") => (day ? format(parseISO(day), pattern) : "");
export const rangeLabel = (from: string, to: string) =>
  from.slice(0, 4) === to.slice(0, 4)
    ? `${dayLabel(from)} to ${dayLabel(to, "MMM d, yyyy")}`
    : `${dayLabel(from, "MMM d, yyyy")} to ${dayLabel(to, "MMM d, yyyy")}`;

/** This period next to the one before it, day 1 over day 1. */
export const periodRows = (current: DayValue[], previous: DayValue[], compare: boolean): ChartRow[] =>
  alignByIndex(current, previous).map((point) => ({
    date: point.date,
    current: point.current,
    previous: compare ? point.previous : null,
    previousDate: compare ? (point.previousDate ?? "") : "",
  }));
export const periodLines = (label: string, compare: boolean, previousLabel = "Previous period"): ChartLine[] => [
  { key: "current", label, color: LINE_COLORS[0] },
  ...(compare ? [{ key: "previous", label: previousLabel, color: LINE_COLORS[0], dashed: true }] : []),
];
export const periodTooltip = (row: ChartRow) =>
  typeof row.previousDate === "string" && row.previousDate
    ? `${dayLabel(row.date, "EEE, MMM d")} vs ${dayLabel(row.previousDate, "MMM d")}`
    : dayLabel(row.date, "EEE, MMM d");

export const errorCode = (error: unknown) => (error as { data?: { code?: string } } | null)?.data?.code;

/**
 * A report that failed. Everything runs on the agency Google account, so a
 * lost credential (PRECONDITION_FAILED) or a property the agency can't read
 * (FORBIDDEN) shows the server's reason; a rate limit or a Google outage just
 * offers a retry.
 */
export function ReportError({
  error,
  app,
  onRetry,
}: {
  error: unknown;
  app: "Google Analytics" | "Search Console";
  onRetry: () => void;
}) {
  const code = errorCode(error);
  const explained = (code === "PRECONDITION_FAILED" || code === "FORBIDDEN") && error instanceof Error;
  return (
    <Card>
      <EmptyState
        icon={<TriangleAlert className="size-5" />}
        title={explained ? `${app} can't load this site` : `Couldn't load ${app} data`}
        text={explained ? error.message : "Google didn't answer this time. Try again shortly."}
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    </Card>
  );
}

// Bare GA source names (no dot) → favicon domain. Dotted sources are used as-is.
const SOURCE_DOMAINS: Record<string, string> = {
  google: "google.com", bing: "bing.com", yahoo: "yahoo.com", duckduckgo: "duckduckgo.com",
  instagram: "instagram.com", facebook: "facebook.com", twitter: "x.com", x: "x.com",
  linkedin: "linkedin.com", youtube: "youtube.com", tiktok: "tiktok.com", pinterest: "pinterest.com",
  reddit: "reddit.com", resend: "resend.com", usesend: "usesend.com",
};
const sourceDomain = (source: string) => {
  const key = source.toLowerCase();
  if (SOURCE_DOMAINS[key]) return SOURCE_DOMAINS[key];
  return key.includes(".") ? key : null;
};
export function SourceIcon({ source }: { source: string }) {
  const [failed, setFailed] = useState(false);
  const domain = sourceDomain(source);
  if (!domain || failed) return <Globe className="size-4 shrink-0 text-faint" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${domain}&sz=32`}
      alt=""
      className="size-4 shrink-0 rounded-sm"
      onError={() => setFailed(true)}
    />
  );
}

/** "google / organic" as icon + source + muted medium. */
export function SourceLabel({ value }: { value: string }) {
  const [source, medium] = value.split(" / ");
  return (
    <span className="flex min-w-0 items-center gap-2">
      <SourceIcon source={source ?? ""} />
      <span className="truncate">
        <span className="font-medium text-ink">{source}</span>
        {medium && <span className="text-dim"> · {medium}</span>}
      </span>
    </span>
  );
}

/** Card of rows with a faint proportional bar behind each, value and change on the right. */
export function RankedList({
  title,
  rows,
  empty,
  compare,
  action,
}: {
  title: string;
  rows: { key: string; label: ReactNode; value: number; previous?: number; extra?: ReactNode }[];
  empty: string;
  /** Show the change against the previous period. */
  compare?: boolean;
  action?: ReactNode;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Card>
      <CardHeader title={title} action={action} divided />
      {rows.length === 0 ? (
        <p className="px-6 py-10 text-center text-[13px] text-faint">{empty}</p>
      ) : (
        <ul>
          {rows.map((row, index) => (
            <li
              key={row.key}
              className={cn(
                "relative flex items-center justify-between gap-4 px-6 py-2.5 text-[13px]",
                index > 0 && "border-t border-divider"
              )}
            >
              <span
                className="absolute inset-y-1 left-2 rounded bg-coral-soft"
                style={{ width: `${Math.max(2, (row.value / max) * 96)}%` }}
                aria-hidden
              />
              <span className="relative min-w-0 truncate">{row.label}</span>
              <span className="relative flex shrink-0 items-center gap-3">
                {row.extra}
                <span className="tabular-nums text-ink">{formatNumber(row.value)}</span>
                {compare && <Delta current={row.value} previous={row.previous} className="w-14 justify-end" />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
