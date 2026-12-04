"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Search, Send } from "lucide-react";
import { toast } from "sonner";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";
import { cn } from "@workspace/ui/lib/utils";

import { Badge } from "@/components/ds/ui/badge";
import { Button, buttonClass } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { Field, Select } from "@/components/ds/ui/field";
import { EmptyState, IconTile, KpiGrid } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { Delta } from "./delta";
import { MarkerChart } from "./marker-chart";
import { MarkersCard, useChangeMarkers } from "./markers-card";
import {
  GSC_SCOPE,
  REPORT_QUERY,
  ReportError,
  dayLabel,
  errorCode,
  formatNumber,
  formatRate,
  linkGoogle,
  periodLines,
  periodRows,
  periodTooltip,
  rangeLabel,
} from "./shared";
import type { AnalyticsParams } from "./use-analytics-params";

const METRICS = [
  { id: "clicks", label: "Clicks" },
  { id: "impressions", label: "Impressions" },
  { id: "position", label: "Position" },
] as const;
type Metric = (typeof METRICS)[number]["id"];

const formatPosition = (position: number | null) => (position === null ? "—" : position.toFixed(1));

/**
 * Google Search Console: how the site does in Google Search, plus its
 * sitemaps. It runs on the agency's own Search Console, so only admins connect
 * a site or submit sitemaps; clients see the data once it's set up, and a
 * "contact us" card before that.
 */
export function SearchTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useQuery(trpc.searchConsole.status.queryOptions({ projectId }, { enabled: !!projectId }));

  if (status.isPending) return <Skeleton className="h-40 w-full rounded-card" />;
  const isAdmin = status.data?.isAdmin === true;
  if (!status.data?.connected) {
    return (
      <div className="w-full max-w-[1120px]">{isAdmin ? <SearchConnectCard /> : <SearchContactCard />}</div>
    );
  }
  return <SearchReport params={params} isAdmin={isAdmin} siteUrl={status.data.siteUrl} />;
}

function SearchContactCard() {
  return (
    <Card className="flex gap-4 p-6">
      <IconTile size={48}>
        <Search className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">See how people find you on Google</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            What people search before they land on your site, how often you show up and where you
            rank. We connect it through our Google Search Console and send Google your new pages for
            you. Contact us to turn it on for this site.
          </p>
        </div>
        <RequestDialog defaultSubject="Connect Google Search Console">
          <span className={buttonClass("primary", "md")}>Contact us</span>
        </RequestDialog>
      </div>
    </Card>
  );
}

function SearchConnectCard() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [picked, setPicked] = useState<string | null>(null);

  // PRECONDITION_FAILED until the caller granted the Search Console scope.
  const sites = useQuery(
    trpc.searchConsole.sites.queryOptions({ projectId }, { enabled: !!projectId, retry: false })
  );
  const connect = useMutation(
    trpc.searchConsole.connect.mutationOptions({
      onSuccess: () => {
        toast.success("Search Console connected");
        void queryClient.invalidateQueries({ queryKey: trpc.searchConsole.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't connect Search Console.")),
    })
  );
  const siteUrl = picked ?? sites.data?.suggested ?? "";
  const needsSignIn = sites.isError && errorCode(sites.error) === "PRECONDITION_FAILED";

  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <Search className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Connect Google Search Console</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            Admin only. Pick this site&apos;s property in the agency Search Console. The client sees the
            search data here; only admins can switch the site or submit sitemaps.
          </p>
        </div>
        {sites.isLoading ? (
          <Skeleton className="h-9 w-72 rounded-control" />
        ) : sites.isError ? (
          <div>
            <Button variant="primary" onClick={() => void linkGoogle(GSC_SCOPE, "Search Console")}>
              Sign in with Google
            </Button>
            <p className="mt-2 max-w-[560px] text-[13px] text-dim">
              {needsSignIn
                ? "Use the agency Google account that has this website in Search Console. Access covers search data and sitemaps only."
                : handleCmsError(sites.error, "Couldn't read your Search Console sites. Signing in again usually fixes it.")}
            </p>
          </div>
        ) : (sites.data?.sites.length ?? 0) === 0 ? (
          <p className="text-[13px] text-dim">
            Your Google account has no Search Console sites. Sign in with a different account, or add
            this website in Search Console first.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Site" className="w-80 max-w-full">
              <Select value={siteUrl} onChange={(e) => setPicked(e.target.value)}>
                <option value="">Choose a site…</option>
                {sites.data!.sites.map((site) => (
                  <option key={site.siteUrl} value={site.siteUrl}>
                    {site.siteUrl.replace(/^sc-domain:/, "")}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              variant="primary"
              disabled={!siteUrl || connect.isPending}
              onClick={() => connect.mutate({ projectId, siteUrl })}
            >
              Connect
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

type SearchRow = RouterOutputs["searchConsole"]["performance"]["queries"][number];

function SearchReport({
  params,
  isAdmin,
  siteUrl,
}: {
  params: AnalyticsParams;
  isAdmin: boolean;
  siteUrl: string | null;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const { cmp } = params;
  const [metric, setMetric] = useState<Metric>("clicks");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const report = useQuery(
    trpc.searchConsole.performance.queryOptions(
      { projectId, ...params.input },
      { ...REPORT_QUERY, enabled: !!projectId }
    )
  );
  const data = report.data;
  const markers = useChangeMarkers(data?.range, data?.timeZone);
  const disconnect = useMutation(
    trpc.searchConsole.disconnect.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.searchConsole.pathKey() }),
      onError: (error) => toast.error(handleCmsError(error, "Couldn't disconnect Search Console.")),
    })
  );

  const totals = data?.totals;
  const metricLabel = METRICS.find((m) => m.id === metric)!.label;
  const from = data?.range.from ?? "";
  const daily = data?.daily ?? [];
  // Before/after sums need a count; position is an average, so it borrows clicks.
  const countMetric = metric === "position" ? "clicks" : metric;
  const chartRows = periodRows(
    daily.filter((d) => d.date >= from).map((d) => ({ date: d.date, value: d[metric] as number })),
    daily.filter((d) => d.date < from).map((d) => ({ date: d.date, value: d[metric] as number })),
    cmp
  );

  const columns = (header: string): Column<SearchRow>[] => [
    { key: "key", header, width: "minmax(240px, 3fr)", cell: (row) => <span className="block truncate font-medium text-ink">{row.key}</span> },
    { key: "clicks", header: "Clicks", width: "minmax(70px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-ink">{formatNumber(row.clicks)}</span> },
    ...(cmp
      ? [{ key: "clicksChange", header: "Change", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <Delta current={row.clicks} previous={row.previousClicks} /> }] satisfies Column<SearchRow>[]
      : []),
    { key: "impressions", header: "Impressions", width: "minmax(100px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums">{formatNumber(row.impressions)}</span> },
    { key: "ctr", header: "CTR", width: "minmax(70px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-dim">{formatRate(row.ctr)}</span> },
    { key: "position", header: "Position", width: "minmax(80px, 1fr)", align: "end", cell: (row) => <span className="tabular-nums text-ink">{formatPosition(row.position)}</span> },
    ...(cmp
      ? [
          {
            key: "positionChange",
            header: "Change",
            width: "minmax(80px, 1fr)",
            align: "end",
            cell: (row) => <Delta current={row.position} previous={row.previousPosition} invert />,
          },
        ] satisfies Column<SearchRow>[]
      : []),
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-dim">
          {siteUrl?.replace(/^sc-domain:/, "")}
          {data && `: ${rangeLabel(data.range.from, data.range.to)}. Google Search data runs about three days behind.`}
        </p>
        {isAdmin && (
          <Button size="sm" variant="ghost" disabled={disconnect.isPending} onClick={() => setConfirmDisconnect(true)}>
            Disconnect
          </Button>
        )}
      </div>

      {report.isError ? (
        <ReportError error={report.error} app="Search Console" scope={GSC_SCOPE} onRetry={() => void report.refetch()} />
      ) : (
        <div className={cn("flex flex-col gap-5", report.isPlaceholderData && "opacity-60")}>
          <KpiGrid
            dim={!totals}
            items={[
              {
                label: "Clicks",
                value: totals ? formatNumber(totals.current.clicks) : "—",
                sub: totals && cmp ? <Delta current={totals.current.clicks} previous={totals.previous.clicks} /> : undefined,
              },
              {
                label: "Impressions",
                value: totals ? formatNumber(totals.current.impressions) : "—",
                sub: totals && cmp ? <Delta current={totals.current.impressions} previous={totals.previous.impressions} /> : undefined,
              },
              {
                label: "Click rate",
                value: totals ? formatRate(totals.current.ctr) : "—",
                sub:
                  totals && cmp && totals.current.ctr !== null ? (
                    <Delta current={totals.current.ctr} previous={totals.previous.ctr} />
                  ) : undefined,
              },
              {
                label: "Average position",
                value: totals ? formatPosition(totals.current.position) : "—",
                sub:
                  totals && cmp && totals.current.position !== null ? (
                    <Delta current={totals.current.position} previous={totals.previous.position} invert />
                  ) : undefined,
              },
            ]}
          />

          <Card>
            <CardHeader
              title={`${metricLabel} in Google Search`}
              action={
                <SegmentedTabs
                  label="Chart metric"
                  value={metric}
                  onChange={(id) => setMetric(id as Metric)}
                  items={METRICS.map((m) => ({ id: m.id, label: m.label }))}
                />
              }
            />
            <div className="px-6 pb-6">
              {!data ? (
                <Skeleton className="h-[clamp(260px,45dvh,520px)] w-full rounded-inner" />
              ) : (
                <MarkerChart
                  data={chartRows}
                  lines={periodLines(metricLabel, cmp)}
                  markers={markers.chart}
              changes={markers.byDate}
                  reversed={metric === "position"}
                  tooltipLabel={periodTooltip}
                />
              )}
            </div>
          </Card>

          <MarkersCard
            markers={markers}
            range={data?.range}
            values={Object.fromEntries(daily.map((d) => [d.date, d[countMetric]]))}
            metricLabel={countMetric === "clicks" ? "Clicks" : "Impressions"}
          />

          <div className="grid gap-5 2xl:grid-cols-2">
            <Card className="overflow-hidden">
              <CardHeader title="What people searched" divided />
              {!data ? (
                <div className="p-6">
                  <Skeleton className="h-40 w-full rounded-inner" />
                </div>
              ) : (
                <DataTable
                  columns={columns("Search")}
                  rows={data.queries}
                  rowKey={(row) => row.key}
                  minWidth={cmp ? 820 : 660}
                  empty={
                    <EmptyState
                      icon={<Search className="size-5" />}
                      title="No searches yet"
                      text="Google hasn't shown this site for any search in this period."
                    />
                  }
                />
              )}
            </Card>
            <Card className="overflow-hidden">
              <CardHeader title="Pages found in Google" divided />
              {!data ? (
                <div className="p-6">
                  <Skeleton className="h-40 w-full rounded-inner" />
                </div>
              ) : (
                <DataTable
                  columns={columns("Page")}
                  rows={data.pages}
                  rowKey={(row) => row.key}
                  minWidth={cmp ? 820 : 660}
                  empty={<p className="px-6 py-10 text-center text-[13px] text-faint">No pages in this period.</p>}
                />
              )}
            </Card>
          </div>
        </div>
      )}

      <SitemapsCard isAdmin={isAdmin} />

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect Search Console?"
        description="This project stops showing search data until a site is connected again. Nothing changes in Search Console itself."
        confirmLabel="Disconnect"
        danger
        onConfirm={() => disconnect.mutate({ projectId })}
      />
    </>
  );
}

const timeLabel = (iso: string | null) => (iso ? format(parseISO(iso), "MMM d, yyyy") : "—");

function SitemapsCard({ isAdmin }: { isAdmin: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const sitemaps = useQuery(
    trpc.searchConsole.sitemaps.queryOptions({ projectId }, { enabled: !!projectId, retry: false, staleTime: 60_000 })
  );
  const submit = useMutation(
    trpc.searchConsole.submitSitemap.mutationOptions({
      onSuccess: ({ url }) => {
        toast.success(`Sitemap sent to Google: ${url}`);
        void queryClient.invalidateQueries({ queryKey: trpc.searchConsole.sitemaps.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't submit the sitemap.")),
    })
  );
  const rows = sitemaps.data?.sitemaps ?? [];

  return (
    <Card>
      <CardHeader
        title="Sitemaps"
        divided
        action={
          isAdmin ? (
            <Button
              size="sm"
              variant="primary"
              icon={submit.isPending ? <Spinner className="size-3.5" /> : <Send className="size-3.5" />}
              disabled={!sitemaps.data?.canSubmit || submit.isPending}
              onClick={() => submit.mutate({ projectId })}
            >
              Submit sitemap
            </Button>
          ) : undefined
        }
      />
      <p className="border-b border-divider px-6 py-3 text-[13px] leading-relaxed text-dim">
        {isAdmin
          ? "Added a new page? Submit the sitemap and Google reads it again, so the page gets found sooner."
          : "The pages Google knows about on this site. We send Google your new pages after every update."}
        {isAdmin && sitemaps.data && !sitemaps.data.canSubmit && " Add the website address in Settings to submit."}
      </p>
      {sitemaps.isPending ? (
        <div className="p-6">
          <Skeleton className="h-12 w-full rounded-inner" />
        </div>
      ) : sitemaps.isError ? (
        <p className="px-6 py-8 text-center text-[13px] text-faint">
          {handleCmsError(sitemaps.error, "Couldn't load the sitemaps. Try again shortly.")}
        </p>
      ) : rows.length === 0 ? (
        <p className="px-6 py-8 text-center text-[13px] text-faint">No sitemap has been submitted for this site yet.</p>
      ) : (
        <ul>
          {rows.map((sitemap) => (
            <li
              key={sitemap.path}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-divider px-6 py-3 last:border-b-0"
            >
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{sitemap.path}</span>
              <span className="text-[13px] text-dim">
                Submitted {timeLabel(sitemap.lastSubmitted)} · Read by Google {timeLabel(sitemap.lastDownloaded)}
              </span>
              {sitemap.isPending ? (
                <Badge tone="neutral">Waiting for Google</Badge>
              ) : sitemap.errors > 0 ? (
                <Badge tone="warning">{sitemap.errors} errors</Badge>
              ) : sitemap.warnings > 0 ? (
                <Badge tone="warning">{sitemap.warnings} warnings</Badge>
              ) : (
                <Badge tone="success">Read</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
