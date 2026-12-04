"use client";

import { useQuery } from "@tanstack/react-query";
import { MousePointerClick } from "lucide-react";

import { daysBetween } from "@workspace/trpc/lib/analytics-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Badge } from "@/components/ds/ui/badge";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { EmptyState } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";

import { Delta } from "./delta";
import { EventsMenu } from "./event-picker";
import { MarkerChart, type ChartLine, type ChartRow } from "./marker-chart";
import { MarkersCard, useChangeMarkers } from "./markers-card";
import {
  AUTOMATIC_EVENTS,
  GA_SCOPE,
  LINE_COLORS,
  MAX_LINES,
  REPORT_QUERY,
  ReportError,
  formatNumber,
  rangeLabel,
} from "./shared";
import type { AnalyticsParams } from "./use-analytics-params";

type EventRow = RouterOutputs["analytics"]["events"]["events"][number];

/**
 * What the chart opens on: the key events (the ones that mean a customer
 * acted), else the three busiest events that Google doesn't record by itself.
 */
export function defaultEvents(events: EventRow[]): string[] {
  const custom = events.filter((event) => !AUTOMATIC_EVENTS.has(event.name));
  const key = custom.filter((event) => event.isKey);
  if (key.length) return key.slice(0, MAX_LINES).map((event) => event.name);
  return (custom.length ? custom : events).slice(0, 3).map((event) => event.name);
}

export function EventsTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { cmp, setParams } = params;
  const report = useQuery(
    trpc.analytics.events.queryOptions({ projectId, ...params.input }, { ...REPORT_QUERY, enabled: !!projectId })
  );
  const data = report.data;
  const markers = useChangeMarkers(data?.range, data?.timeZone);

  if (report.isError) {
    return <ReportError error={report.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void report.refetch()} />;
  }

  const events = data?.events ?? [];
  const selected = (params.events ?? defaultEvents(events)).slice(0, MAX_LINES);
  const toggle = (name: string) =>
    void setParams({
      events: selected.includes(name)
        ? selected.filter((n) => n !== name)
        : selected.length < MAX_LINES
          ? [...selected, name]
          : selected,
    });

  // byDay is sparse (only days with hits): index it, then walk every day.
  const counts = new Map((data?.byDay ?? []).map((row) => [`${row.name}|${row.date}`, row.count]));
  const days = data ? daysBetween(data.range.from, data.range.to) : [];
  const previousDays = data ? daysBetween(data.range.prevFrom, data.range.prevTo) : [];
  // One event on screen leaves room for its previous period as a dashed line.
  const single = cmp && selected.length === 1 ? selected[0] : null;
  const rows: ChartRow[] = days.map((date, index) => {
    const row: ChartRow = { date };
    selected.forEach((name, i) => (row[`s${i}`] = counts.get(`${name}|${date}`) ?? 0));
    if (single && previousDays[index]) row.previous = counts.get(`${single}|${previousDays[index]}`) ?? 0;
    return row;
  });
  const lines: ChartLine[] = [
    ...selected.map((name, i) => ({ key: `s${i}`, label: name, color: LINE_COLORS[i]! })),
    ...(single ? [{ key: "previous", label: "Previous period", color: LINE_COLORS[0], dashed: true }] : []),
  ];
  const focus = selected[0];
  const focusValues = focus
    ? Object.fromEntries(
        (data?.byDay ?? []).filter((row) => row.name === focus).map((row) => [row.date, row.count])
      )
    : {};

  const columns: Column<EventRow>[] = [
    {
      key: "chart",
      header: "Chart",
      width: "56px",
      cell: (event) => (
        <span onClick={(e) => e.stopPropagation()} className="flex">
          <Checkbox
            aria-label={`Show ${event.name} on the chart`}
            checked={selected.includes(event.name)}
            disabled={!selected.includes(event.name) && selected.length >= MAX_LINES}
            onCheckedChange={() => toggle(event.name)}
          />
        </span>
      ),
    },
    {
      key: "name",
      header: "Event",
      width: "minmax(220px, 3fr)",
      cell: (event) => (
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-ink">{event.name}</span>
          {event.isKey && <Badge tone="coral">Key event</Badge>}
        </span>
      ),
    },
    { key: "count", header: "Count", width: "minmax(90px, 1fr)", align: "end", cell: (event) => <span className="tabular-nums text-ink">{formatNumber(event.count)}</span> },
    ...(cmp
      ? [
          { key: "previous", header: "Previous", width: "minmax(90px, 1fr)", align: "end", cell: (event) => <span className="tabular-nums text-dim">{formatNumber(event.previous)}</span> },
          { key: "change", header: "Change", width: "minmax(90px, 1fr)", align: "end", cell: (event) => <Delta current={event.count} previous={event.previous} /> },
        ] satisfies Column<EventRow>[]
      : []),
    { key: "users", header: "Users", width: "minmax(90px, 1fr)", align: "end", cell: (event) => <span className="tabular-nums">{formatNumber(event.users)}</span> },
    {
      key: "perUser",
      header: "Per user",
      width: "minmax(90px, 1fr)",
      align: "end",
      cell: (event) => <span className="tabular-nums text-dim">{event.users ? (event.count / event.users).toFixed(1) : "—"}</span>,
    },
  ];

  return (
    <div className={cn("flex flex-col gap-5", report.isPlaceholderData && "opacity-60")}>
      <Card>
        <CardHeader
          title={data ? `Events per day, ${rangeLabel(data.range.from, data.range.to)}` : "Events per day"}
          action={data && events.length > 0 ? <EventsMenu events={events} selected={selected} onToggle={toggle} /> : undefined}
        />
        <div className="px-6 pb-6">
          {!data ? (
            <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-inner" />
          ) : selected.length === 0 ? (
            <p className="py-16 text-center text-[13px] text-faint">
              {events.length ? "Tick an event in the table to draw it here." : "No events in this period."}
            </p>
          ) : (
            <MarkerChart data={rows} lines={lines} markers={markers.chart}
              changes={markers.byDate} />
          )}
        </div>
      </Card>

      {focus && (
        <MarkersCard markers={markers} range={data?.range} values={focusValues} metricLabel={focus} />
      )}

      <Card className="overflow-hidden">
        <CardHeader title="All events" divided />
        {!data ? (
          <div className="p-6">
            <Skeleton className="h-40 w-full rounded-inner" />
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={events}
            rowKey={(event) => event.name}
            minWidth={cmp ? 820 : 640}
            onRowClick={(event) => void setParams({ tab: "compare", event: event.name, by: "period" })}
            empty={
              <EmptyState
                icon={<MousePointerClick className="size-5" />}
                title="No events yet"
                text="Calls, form sends and other tracked actions show up here once visitors trigger them."
              />
            }
          />
        )}
      </Card>
      {data && events.length > 0 && (
        <p className="text-[13px] text-dim">Click an event to compare it by period, page, channel or device.</p>
      )}
    </div>
  );
}
