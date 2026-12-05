"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Card, CardHeader } from "@/components/ds/ui/card";
import { KpiGrid } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";

import { Delta } from "./delta";
import { MarkerChart } from "./marker-chart";
import { MarkersCard, useChangeMarkers } from "./markers-card";
import { TagCard, useTagQuery } from "./tag-card";
import {
  REPORT_QUERY,
  RankedList,
  ReportError,
  formatDuration,
  formatNumber,
  formatRate,
  periodLines,
  periodRows,
  periodTooltip,
  rangeLabel,
} from "./shared";
import type { AnalyticsParams, OverviewMetric } from "./use-analytics-params";

const METRICS: { id: OverviewMetric; label: string }[] = [
  { id: "sessions", label: "Sessions" },
  { id: "activeUsers", label: "Visitors" },
  { id: "keyEvents", label: "Key events" },
  { id: "screenPageViews", label: "Views" },
];

export function OverviewTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { metric, cmp, setParams } = params;
  const report = useQuery(
    trpc.analytics.overview.queryOptions({ projectId, ...params.input }, { ...REPORT_QUERY, enabled: !!projectId })
  );
  const data = report.data;
  const markers = useChangeMarkers(data?.range, data?.timeZone);
  const tag = useTagQuery();
  // Until the homepage carries the tag, installing it is the whole story: the card leads.
  const tagFirst = tag.data?.detected !== true;

  if (report.isError) {
    return <ReportError error={report.error} app="Google Analytics" onRetry={() => void report.refetch()} />;
  }

  const kpis = data?.kpis;
  const sub = (key: keyof NonNullable<typeof kpis>, invert?: boolean) =>
    kpis && cmp ? <Delta current={kpis[key].current} previous={kpis[key].previous} invert={invert} /> : undefined;
  const metricLabel = METRICS.find((m) => m.id === metric)?.label ?? "Sessions";
  const daily = data?.daily ?? [];
  const points = daily.map((day) => ({ date: day.date, value: day[metric] }));
  const from = data?.range.from ?? "";

  return (
    <div className={cn("flex flex-col gap-5", report.isPlaceholderData && "opacity-60")}>
      {tagFirst && <TagCard tag={tag} />}
      <KpiGrid
        dim={!kpis}
        items={[
          { label: "Visitors", value: kpis ? formatNumber(kpis.activeUsers.current) : "—", sub: sub("activeUsers") },
          { label: "New visitors", value: kpis ? formatNumber(kpis.newUsers.current) : "—", sub: sub("newUsers") },
          { label: "Sessions", value: kpis ? formatNumber(kpis.sessions.current) : "—", sub: sub("sessions") },
          { label: "Views", value: kpis ? formatNumber(kpis.screenPageViews.current) : "—", sub: sub("screenPageViews") },
          { label: "Key events", value: kpis ? formatNumber(kpis.keyEvents.current) : "—", sub: sub("keyEvents") },
          {
            label: "Key event rate",
            value: kpis ? formatRate(kpis.sessionKeyEventRate.current) : "—",
            sub: sub("sessionKeyEventRate"),
          },
          {
            label: "Engagement rate",
            value: kpis ? formatRate(kpis.engagementRate.current) : "—",
            sub: sub("engagementRate"),
          },
          { label: "Bounce rate", value: kpis ? formatRate(kpis.bounceRate.current) : "—", sub: sub("bounceRate", true) },
          {
            label: "Avg. time on site",
            value: kpis ? formatDuration(kpis.averageSessionDuration.current) : "—",
            sub: sub("averageSessionDuration"),
          },
        ]}
      />

      <Card>
        <CardHeader
          title={data ? `${metricLabel}, ${rangeLabel(data.range.from, data.range.to)}` : metricLabel}
          action={
            <SegmentedTabs
              label="Chart metric"
              value={metric}
              onChange={(id) => void setParams({ metric: id as OverviewMetric })}
              items={METRICS}
            />
          }
        />
        <div className="px-6 pb-6">
          {!data ? (
            <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-inner" />
          ) : (
            <MarkerChart
              data={periodRows(
                points.filter((p) => p.date >= from),
                points.filter((p) => p.date < from),
                cmp
              )}
              lines={periodLines(metricLabel, cmp)}
              markers={markers.chart}
              changes={markers.byDate}
              tooltipLabel={periodTooltip}
            />
          )}
        </div>
      </Card>

      <MarkersCard
        markers={markers}
        range={data?.range}
        values={Object.fromEntries(points.map((p) => [p.date, p.value]))}
        metricLabel={metricLabel}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <RankedList
          title="Top pages"
          compare={cmp}
          empty="No page views in this period."
          rows={(data?.topPages ?? []).map((page) => ({
            key: page.path,
            label: <span className="text-ink">{page.path}</span>,
            value: page.views,
            previous: page.previous,
          }))}
        />
        <RankedList
          title="Where sessions come from"
          compare={cmp}
          empty="No sessions in this period."
          rows={(data?.channels ?? []).map((channel) => ({
            key: channel.channel,
            label: <span className="text-ink">{channel.channel}</span>,
            value: channel.sessions,
            previous: channel.previous,
          }))}
        />
      </div>
      {!tagFirst && <TagCard tag={tag} />}
    </div>
  );
}
