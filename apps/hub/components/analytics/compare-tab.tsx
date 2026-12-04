"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitCompareArrows } from "lucide-react";

import { addDays, daysBetween, pctChange } from "@workspace/trpc/lib/analytics-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Card, CardHeader } from "@/components/ds/ui/card";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { EmptyState, KpiGrid } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";

import { Delta, formatPct } from "./delta";
import { EventSelect } from "./event-picker";
import { defaultEvents } from "./events-tab";
import { MarkerChart, type ChartRow } from "./marker-chart";
import { MarkersCard, useChangeMarkers } from "./markers-card";
import { CustomRange } from "./range-control";
import {
  GA_SCOPE,
  LINE_COLORS,
  MAX_LINES,
  REPORT_QUERY,
  ReportError,
  SourceLabel,
  dayLabel,
  formatNumber,
  periodLines,
  periodTooltip,
  rangeLabel,
  share,
} from "./shared";
import type { AnalyticsParams, CompareMode } from "./use-analytics-params";

const MODES: { id: CompareMode; label: string; column: string }[] = [
  { id: "period", label: "Periods", column: "" },
  { id: "page", label: "Pages", column: "Page" },
  { id: "landingPage", label: "Landing pages", column: "Landing page" },
  { id: "channel", label: "Channels", column: "Channel" },
  { id: "source", label: "Sources", column: "Source" },
  { id: "device", label: "Devices", column: "Device" },
  { id: "country", label: "Countries", column: "Country" },
];

/** One event under the microscope: this period against another, or split by where it happened. */
export function CompareTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { by, setParams } = params;
  // Same query (and cache entry) as the Events tab: it feeds the event picker.
  const list = useQuery(
    trpc.analytics.events.queryOptions({ projectId, ...params.input }, { ...REPORT_QUERY, enabled: !!projectId })
  );

  if (list.isError) {
    return <ReportError error={list.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void list.refetch()} />;
  }
  const events = list.data?.events ?? [];
  const event = params.event ?? defaultEvents(events)[0] ?? "";

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {list.isPending ? (
          <Skeleton className="h-9 w-64 rounded-control" />
        ) : (
          <EventSelect events={events} value={event} onChange={(name) => void setParams({ event: name })} />
        )}
        <div className="max-w-full overflow-x-auto">
          <SegmentedTabs
            label="Compare by"
            value={by}
            onChange={(id) => void setParams({ by: id as CompareMode })}
            items={MODES}
          />
        </div>
      </div>
      {list.isPending ? (
        <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-card" />
      ) : !event ? (
        <Card>
          <EmptyState
            icon={<GitCompareArrows className="size-5" />}
            title="Nothing to compare yet"
            text="No events were recorded in this period. Pick a longer range, or check back once visitors start using the site."
          />
        </Card>
      ) : by === "period" ? (
        <PeriodCompare params={params} event={event} />
      ) : (
        // Keyed so the ticked rows start over with each event and breakdown.
        <BreakdownCompare key={`${event}|${by}`} params={params} event={event} by={by} />
      )}
    </>
  );
}

function PeriodCompare({ params, event }: { params: AnalyticsParams; event: string }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { periodB, setParams } = params;
  const report = useQuery(
    trpc.analytics.eventSeries.queryOptions(
      { projectId, ...params.input, event, compareFrom: periodB?.from, compareTo: periodB?.to },
      { ...REPORT_QUERY, enabled: !!projectId }
    )
  );
  const data = report.data;
  const markers = useChangeMarkers(data?.range, data?.timeZone);

  if (report.isError) {
    return <ReportError error={report.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void report.refetch()} />;
  }

  const current = data?.current ?? [];
  const previous = data?.previous ?? [];
  // Day 1 against day 1. A longer period B keeps going past the end of A.
  const length = Math.max(current.length, previous.length);
  const rows = Array.from({ length }, (_, index) => ({
    index,
    date: current[index]?.date ?? (data ? addDays(data.range.from, index) : ""),
    current: current[index]?.value ?? null,
    previousDate: previous[index]?.date ?? "",
    previous: previous[index]?.value ?? null,
  }));
  const totalA = current.reduce((n, p) => n + p.value, 0);
  const totalB = previous.reduce((n, p) => n + p.value, 0);
  const pct = pctChange(totalA, totalB);
  const labelA = data ? rangeLabel(data.range.from, data.range.to) : "This period";
  const labelB = data?.previousRange ? rangeLabel(data.previousRange.from, data.previousRange.to) : "Previous period";

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "day", header: "Day", width: "70px", cell: (row) => <span className="tabular-nums text-dim">{row.index + 1}</span> },
    { key: "a", header: "This period", width: "minmax(130px, 1fr)", cell: (row) => (row.current === null ? "—" : dayLabel(row.date, "EEE, MMM d")) },
    { key: "aCount", header: "Count", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-ink">{row.current === null ? "—" : formatNumber(row.current)}</span> },
    { key: "b", header: "Compared with", width: "minmax(130px, 1fr)", cell: (row) => (row.previous === null ? "—" : dayLabel(row.previousDate, "EEE, MMM d")) },
    { key: "bCount", header: "Count", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums">{row.previous === null ? "—" : formatNumber(row.previous)}</span> },
    {
      key: "change",
      header: "Change",
      width: "minmax(90px, 1fr)",
      align: "end",
      cell: (row) =>
        row.current === null || row.previous === null ? (
          <span className="text-xs text-faint">—</span>
        ) : (
          <Delta current={row.current} previous={row.previous} />
        ),
    },
  ];

  return (
    <div className={cn("flex flex-col gap-5", report.isPlaceholderData && "opacity-60")}>
      <KpiGrid
        dim={!data}
        items={[
          { label: "This period", value: data ? formatNumber(totalA) : "—", sub: labelA },
          { label: "Compared with", value: data ? formatNumber(totalB) : "—", sub: labelB },
          {
            label: "Change",
            value: data && pct !== null ? formatPct(pct) : "—",
            sub: data ? `${totalA - totalB > 0 ? "+" : ""}${formatNumber(totalA - totalB)} ${event}` : undefined,
          },
        ]}
      />
      <Card>
        <CardHeader
          title={`${event}, day by day`}
          action={
            <CustomRange
              label="Compare with other dates"
              value={periodB}
              onApply={(range) => void setParams({ bfrom: range.from, bto: range.to })}
              onClear={() => void setParams({ bfrom: null, bto: null })}
            />
          }
        />
        <div className="px-6 pb-6">
          {!data ? (
            <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-inner" />
          ) : (
            <MarkerChart
              data={rows as ChartRow[]}
              lines={periodLines(labelA, true, labelB)}
              markers={markers.chart}
              changes={markers.byDate}
              tooltipLabel={periodTooltip}
            />
          )}
        </div>
      </Card>
      {/* Before/after needs the days right before this period: only the default comparison has them. */}
      {!periodB && (
        <MarkersCard
          markers={markers}
          range={data?.range}
          values={Object.fromEntries([...previous, ...current].map((p) => [p.date, p.value]))}
          metricLabel={event}
        />
      )}
      <Card className="overflow-hidden">
        <CardHeader title="Each day" divided />
        {!data ? (
          <div className="p-6">
            <Skeleton className="h-40 w-full rounded-inner" />
          </div>
        ) : (
          <DataTable columns={columns} rows={rows} rowKey={(row) => String(row.index)} minWidth={620} />
        )}
      </Card>
    </div>
  );
}

type Breakdown = RouterOutputs["analytics"]["eventBreakdown"]["rows"][number];

function BreakdownCompare({
  params,
  event,
  by,
}: {
  params: AnalyticsParams;
  event: string;
  by: Exclude<CompareMode, "period">;
}) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { cmp } = params;
  const mode = MODES.find((m) => m.id === by)!;
  /** null = untouched: the five biggest rows. */
  const [picked, setPicked] = useState<string[] | null>(null);

  const breakdown = useQuery(
    trpc.analytics.eventBreakdown.queryOptions(
      { projectId, ...params.input, event, by },
      { ...REPORT_QUERY, enabled: !!projectId }
    )
  );
  const rows = breakdown.data?.rows ?? [];
  const values = (picked ?? rows.slice(0, MAX_LINES).map((row) => row.key)).slice(0, MAX_LINES);
  const series = useQuery(
    trpc.analytics.eventSeries.queryOptions(
      { projectId, ...params.input, event, by, values },
      { ...REPORT_QUERY, enabled: !!projectId && values.length > 0 }
    )
  );
  const markers = useChangeMarkers(breakdown.data?.range, breakdown.data?.timeZone);

  const failed = breakdown.isError ? breakdown : series.isError ? series : null;
  if (failed) {
    return <ReportError error={failed.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void failed.refetch()} />;
  }

  const toggle = (key: string) =>
    setPicked(
      values.includes(key) ? values.filter((v) => v !== key) : values.length < MAX_LINES ? [...values, key] : values
    );

  // Lines follow the order of the ticked rows, so colors stay put while data reloads.
  const drawn = values.length ? (series.data?.series ?? []) : [];
  const byKey = new Map(drawn.map((s) => [s.key, new Map(s.points.map((p) => [p.date, p.value]))]));
  const days = breakdown.data ? daysBetween(breakdown.data.range.from, breakdown.data.range.to) : [];
  const chartRows: ChartRow[] = days.map((date) => {
    const row: ChartRow = { date };
    values.forEach((key, i) => (row[`s${i}`] = byKey.get(key)?.get(date) ?? 0));
    return row;
  });
  const total = rows.reduce((n, row) => n + row.current, 0);

  const columns: Column<Breakdown>[] = [
    {
      key: "chart",
      header: "Chart",
      width: "56px",
      cell: (row) => {
        const index = values.indexOf(row.key);
        return (
          <span className="flex items-center gap-2">
            <Checkbox
              aria-label={`Show ${row.key} on the chart`}
              checked={index >= 0}
              disabled={index < 0 && values.length >= MAX_LINES}
              onCheckedChange={() => toggle(row.key)}
            />
            {index >= 0 && (
              <span className="size-2 shrink-0 rounded-full" style={{ background: LINE_COLORS[index] }} aria-hidden />
            )}
          </span>
        );
      },
    },
    {
      key: "key",
      header: mode.column,
      width: "minmax(220px, 3fr)",
      cell: (row) =>
        by === "source" ? <SourceLabel value={row.key} /> : <span className="block truncate font-medium text-ink">{row.key}</span>,
    },
    { key: "count", header: "Count", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-ink">{formatNumber(row.current)}</span> },
    { key: "share", header: "Share", width: "minmax(70px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-dim">{share(row.current, total)}</span> },
    ...(cmp
      ? [
          { key: "previous", header: "Previous", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-dim">{formatNumber(row.previous)}</span> },
          { key: "change", header: "Change", width: "minmax(90px, 1fr)", align: "end", cell: (row) => <Delta current={row.current} previous={row.previous} /> },
        ] satisfies Column<Breakdown>[]
      : []),
    { key: "users", header: "Users", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums">{formatNumber(row.users)}</span> },
  ];

  return (
    <div className={cn("flex flex-col gap-5", breakdown.isPlaceholderData && "opacity-60")}>
      <Card>
        <CardHeader title={`${event} by ${mode.column.toLowerCase()}, per day`} />
        <div className={cn("px-6 pb-6", series.isPlaceholderData && "opacity-60")}>
          {breakdown.isPending || (values.length > 0 && series.isPending) ? (
            <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-inner" />
          ) : values.length === 0 ? (
            <p className="py-16 text-center text-[13px] text-faint">
              {rows.length ? "Tick a row in the table to draw it here." : `No ${event} events in this period.`}
            </p>
          ) : (
            <MarkerChart
              data={chartRows}
              lines={values.map((key, i) => ({ key: `s${i}`, label: key, color: LINE_COLORS[i]! }))}
              markers={markers.chart}
              changes={markers.byDate}
            />
          )}
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title={`${mode.label} with the most ${event}`} divided />
        {breakdown.isPending ? (
          <div className="p-6">
            <Skeleton className="h-40 w-full rounded-inner" />
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.key}
            minWidth={cmp ? 800 : 620}
            empty={<p className="px-6 py-10 text-center text-[13px] text-faint">No {event} events in this period.</p>}
          />
        )}
      </Card>
    </div>
  );
}
