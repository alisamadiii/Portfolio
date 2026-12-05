"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Download, Search, Send } from "lucide-react";
import { toast } from "sonner";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";
import { cn } from "@workspace/ui/lib/utils";

import { CopyBlock } from "@/components/agency/install-snippet";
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
  REPORT_QUERY,
  ReportError,
  dayLabel,
  formatNumber,
  formatRate,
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

/** Hand the browser a small text file to save, e.g. Google's verification file. */
const downloadFile = (name: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: "text/html" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

const formatPosition = (position: number | null) => (position === null ? "—" : position.toFixed(1));

type SearchStatus = RouterOutputs["searchConsole"]["status"];

/**
 * Google Search Console: how the site does in Google Search, plus its
 * sitemaps. It runs on the agency's own Google account: the site is verified
 * through the project's Analytics tag with one click (owners and admins),
 * admins can also pick one of the agency's properties by hand, and clients
 * without that access see a "contact us" card.
 */
export function SearchTab({ params }: { params: AnalyticsParams }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useQuery(trpc.searchConsole.status.queryOptions({ projectId }, { enabled: !!projectId }));

  if (status.isPending || !status.data) return <Skeleton className="h-40 w-full rounded-card" />;
  const data = status.data;
  if (!data.connected) {
    return (
      <div className="flex w-full max-w-[1120px] flex-col gap-5">
        {data.canManage ? <AutoConnectCard status={data} params={params} /> : <SearchContactCard />}
        {data.isAdmin && <SearchConnectCard />}
      </div>
    );
  }
  return <SearchReport params={params} canManage={data.canManage} siteUrl={data.siteUrl} />;
}

/** One click for owners and admins: Google verifies the site through its Analytics tag. */
function AutoConnectCard({ status, params }: { status: SearchStatus; params: AnalyticsParams }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const connect = useMutation(
    trpc.searchConsole.autoConnect.mutationOptions({
      onSuccess: () => {
        toast.success("Search Console connected");
        void queryClient.invalidateQueries({ queryKey: trpc.searchConsole.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't connect Search Console.")),
    })
  );
  const blocker = !status.configured
    ? "Search Console isn't set up on this server yet."
    : !status.websiteUrl
      ? "Add this site's website address in Settings first."
      : null;
  // Google's meta tag + HTML file for this site: stable per site, so fetched up front.
  const tokens = useQuery(
    trpc.searchConsole.verificationTokens.queryOptions(
      { projectId },
      { enabled: !!projectId && !blocker, retry: false, staleTime: 60 * 60_000 }
    )
  );

  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <Search className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">See how people find you on Google</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            What people search before they land on your site, how often you show up and where you
            rank. Google first checks that the site is yours: through the Analytics tag on your
            homepage, or through one of the two markers below.
          </p>
        </div>
        {blocker ? (
          <p className="text-[13px] text-dim">{blocker}</p>
        ) : (
          <Button variant="primary" disabled={connect.isPending} onClick={() => connect.mutate({ projectId })}>
            {connect.isPending && <Spinner className="size-3.5" />}
            Connect Search Console
          </Button>
        )}
        {!blocker && (
          <div className="flex w-full flex-col gap-4 border-t border-divider pt-4 text-sm">
            <p className="text-dim">
              <span className="font-medium text-ink">If Google can&apos;t verify the site, add one of these and connect again.</span>{" "}
              Any one is enough; keep it on the site afterwards or the verification lapses.
            </p>
            <div className="flex flex-col gap-2">
              <p className="text-dim">
                <span className="font-medium text-ink">1. The Analytics tag</span> on every page.{" "}
                {status.hasTag ? (
                  <button
                    type="button"
                    className="font-medium text-coral-text"
                    onClick={() => void params.setParams({ tab: "overview" })}
                  >
                    Open the tag
                  </button>
                ) : (
                  "This site has no tag yet."
                )}
              </p>
            </div>
            {tokens.isLoading ? (
              <Skeleton className="h-16 w-full rounded-inner" />
            ) : tokens.isError ? (
              <p className="text-[13px] text-dim">
                {handleCmsError(tokens.error, "Couldn't fetch Google's verification markers.")}
              </p>
            ) : tokens.data ? (
              <>
                <div className="flex flex-col gap-2">
                  <p className="text-dim">
                    <span className="font-medium text-ink">2. A meta tag</span> inside &lt;head&gt; on the homepage.
                  </p>
                  <CopyBlock code={tokens.data.metaTag} />
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-dim">
                    <span className="font-medium text-ink">3. An HTML file</span> at the site root: create{" "}
                    <code className="text-ink">{tokens.data.fileName}</code> in the public folder so it opens at{" "}
                    <code className="text-ink">
                      {tokens.data.siteUrl}
                      {tokens.data.fileName}
                    </code>
                    , with exactly this content.
                  </p>
                  <CopyBlock code={tokens.data.fileContent} lang="text" />
                  <Button
                    size="sm"
                    variant="dark"
                    className="self-start"
                    icon={<Download className="size-3.5" />}
                    onClick={() => downloadFile(tokens.data.fileName, tokens.data.fileContent)}
                  >
                    Download {tokens.data.fileName}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </Card>
  );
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

  return (
    <Card className="flex gap-4 p-6">
      <IconTile size={48}>
        <Search className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Pick a property by hand</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            Admin only. Any property the agency Google account has in Search Console, for sites verified
            another way (a domain property, or one a client shared with the agency).
          </p>
        </div>
        {sites.isLoading ? (
          <Skeleton className="h-9 w-72 rounded-control" />
        ) : sites.isError ? (
          <p className="max-w-[560px] text-[13px] text-dim">
            {handleCmsError(sites.error, "Couldn't read the agency's Search Console sites.")}
          </p>
        ) : (sites.data?.sites.length ?? 0) === 0 ? (
          <p className="text-[13px] text-dim">
            The agency Google account has no Search Console sites yet.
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
  canManage,
  siteUrl,
}: {
  params: AnalyticsParams;
  canManage: boolean;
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
        {canManage && (
          <Button size="sm" variant="ghost" disabled={disconnect.isPending} onClick={() => setConfirmDisconnect(true)}>
            Disconnect
          </Button>
        )}
      </div>

      {report.isError ? (
        <ReportError error={report.error} app="Search Console" onRetry={() => void report.refetch()} />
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

      <SitemapsCard canManage={canManage} />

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

function SitemapsCard({ canManage }: { canManage: boolean }) {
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
          canManage ? (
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
        {canManage
          ? "Added a new page? Submit the sitemap and Google reads it again, so the page gets found sooner."
          : "The pages Google knows about on this site. We send Google your new pages after every update."}
        {canManage && sitemaps.data && !sitemaps.data.canSubmit && " Add the website address in Settings to submit."}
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
