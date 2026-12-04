"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";

import { GA_SCOPE, REPORT_QUERY, RankedList, ReportError, SourceLabel, formatNumber } from "./shared";
import type { AnalyticsParams } from "./use-analytics-params";

const keyEvents = (count: number) =>
  count > 0 ? <span className="text-xs text-dim">{formatNumber(count)} key events</span> : null;

export function SourcesTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { cmp } = params;
  const report = useQuery(
    trpc.analytics.sources.queryOptions({ projectId, ...params.input }, { ...REPORT_QUERY, enabled: !!projectId })
  );
  const data = report.data;

  if (report.isError) {
    return <ReportError error={report.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void report.refetch()} />;
  }
  if (!data) {
    return (
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    );
  }

  const users = (rows: { key: string; users: number; previous: number }[]) =>
    rows.map((row) => ({
      key: row.key,
      label: <span className="capitalize text-ink">{row.key}</span>,
      value: row.users,
      previous: row.previous,
    }));

  return (
    <div className={cn("grid gap-5 xl:grid-cols-2", report.isPlaceholderData && "opacity-60")}>
      <RankedList
        title="Sessions by channel"
        compare={cmp}
        empty="No sessions in this period."
        rows={data.channels.map((row) => ({
          key: row.channel,
          label: <span className="text-ink">{row.channel}</span>,
          value: row.sessions,
          previous: row.previous,
          extra: keyEvents(row.keyEvents),
        }))}
      />
      <RankedList
        title="Sessions by source"
        compare={cmp}
        empty="No sessions in this period."
        rows={data.sources.map((row) => ({
          key: row.source,
          label: <SourceLabel value={row.source} />,
          value: row.sessions,
          previous: row.previous,
          extra: keyEvents(row.keyEvents),
        }))}
      />
      <RankedList title="Visitors by country" compare={cmp} empty="No visitors in this period." rows={users(data.countries)} />
      <div className="flex flex-col gap-5">
        <RankedList title="Visitors by device" compare={cmp} empty="No visitors in this period." rows={users(data.devices)} />
        <RankedList title="New and returning visitors" compare={cmp} empty="No visitors in this period." rows={users(data.newVsReturning)} />
      </div>
    </div>
  );
}
