"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Card, CardHeader } from "@/components/ds/ui/card";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { EmptyState } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";

import { Delta } from "./delta";
import { GA_SCOPE, REPORT_QUERY, ReportError, formatDuration, formatNumber, formatRate } from "./shared";
import type { AnalyticsParams } from "./use-analytics-params";

type Page = RouterOutputs["analytics"]["pages"]["pages"][number];
type Landing = RouterOutputs["analytics"]["pages"]["landingPages"][number];

export function PagesTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { cmp } = params;
  const report = useQuery(
    trpc.analytics.pages.queryOptions({ projectId, ...params.input }, { ...REPORT_QUERY, enabled: !!projectId })
  );

  if (report.isError) {
    return <ReportError error={report.error} app="Google Analytics" scope={GA_SCOPE} onRetry={() => void report.refetch()} />;
  }

  const pageColumns: Column<Page>[] = [
    { key: "path", header: "Page", width: "minmax(240px, 3fr)", cell: (page) => <span className="block truncate font-medium text-ink">{page.path}</span> },
    { key: "views", header: "Views", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums text-ink">{formatNumber(page.views)}</span> },
    ...(cmp
      ? [{ key: "viewsChange", header: "Change", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <Delta current={page.views} previous={page.previousViews} /> }] satisfies Column<Page>[]
      : []),
    { key: "users", header: "Visitors", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums">{formatNumber(page.users)}</span> },
    {
      key: "time",
      header: "Time per visitor",
      width: "minmax(110px, 1fr)",
      align: "end",
      cell: (page) => <span className="tabular-nums text-dim">{page.users ? formatDuration(page.engagementSeconds / page.users) : "—"}</span>,
    },
    { key: "keyEvents", header: "Key events", width: "minmax(90px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums text-ink">{formatNumber(page.keyEvents)}</span> },
    ...(cmp
      ? [{ key: "keyChange", header: "Change", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <Delta current={page.keyEvents} previous={page.previousKeyEvents} /> }] satisfies Column<Page>[]
      : []),
  ];
  const landingColumns: Column<Landing>[] = [
    { key: "path", header: "Landing page", width: "minmax(240px, 3fr)", cell: (page) => <span className="block truncate font-medium text-ink">{page.path || "(not set)"}</span> },
    { key: "sessions", header: "Sessions", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums text-ink">{formatNumber(page.sessions)}</span> },
    ...(cmp
      ? [{ key: "sessionsChange", header: "Change", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <Delta current={page.sessions} previous={page.previousSessions} /> }] satisfies Column<Landing>[]
      : []),
    { key: "rate", header: "Engagement rate", width: "minmax(110px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums text-dim">{formatRate(page.engagementRate)}</span> },
    { key: "keyEvents", header: "Key events", width: "minmax(90px, 1fr)", align: "end", cell: (page) => <span className="tabular-nums text-ink">{formatNumber(page.keyEvents)}</span> },
    ...(cmp
      ? [{ key: "keyChange", header: "Change", width: "minmax(80px, 1fr)", align: "end", cell: (page) => <Delta current={page.keyEvents} previous={page.previousKeyEvents} /> }] satisfies Column<Landing>[]
      : []),
  ];
  const empty = (
    <EmptyState icon={<FileText className="size-5" />} title="No page data yet" text="No page views in this period." />
  );

  return (
    <div className={cn("flex flex-col gap-5", report.isPlaceholderData && "opacity-60")}>
      <Card className="overflow-hidden">
        <CardHeader title="Landing pages: where visits start" divided />
        {!report.data ? (
          <div className="p-6">
            <Skeleton className="h-40 w-full rounded-inner" />
          </div>
        ) : (
          <DataTable columns={landingColumns} rows={report.data.landingPages} rowKey={(page) => page.path} minWidth={cmp ? 820 : 660} empty={empty} />
        )}
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="All pages" divided />
        {!report.data ? (
          <div className="p-6">
            <Skeleton className="h-40 w-full rounded-inner" />
          </div>
        ) : (
          <DataTable columns={pageColumns} rows={report.data.pages} rowKey={(page) => page.path} minWidth={cmp ? 900 : 740} empty={empty} />
        )}
      </Card>
    </div>
  );
}
