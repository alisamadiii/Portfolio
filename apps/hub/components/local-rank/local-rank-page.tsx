"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { BookOpen, ChevronDown, ChevronUp, Download, MapPin, MapPinned, RefreshCw, Settings2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";
import { useTRPC } from "@workspace/trpc/client";
import { looksLikeBusinessName, type RankBucket } from "@workspace/trpc/lib/local-rank-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";
import { cn } from "@workspace/ui/lib/utils";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Padded } from "@/components/ds/layout/padded";
import { Badge } from "@/components/ds/ui/badge";
import { Button, ButtonLink, buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState, KpiGrid } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";
import { isAdminUser } from "@/lib/authz-shared";
import { exportFileName, scanToAiBrief, scanToCsv } from "@/lib/local-rank-export";
import { appPath } from "@/lib/paths";
import { handleCmsError } from "@/lib/trpc-errors";

import { CompetitorsCard } from "./competitors-card";
import { SeoGuideSheet } from "@/components/seo/seo-guide";

import { ConfigDialog } from "./config-dialog";
import { BUCKET_CLASS, type MapPadding } from "./rank-map";
import { ScanHistoryCard } from "./scan-history-card";

type Data = RouterOutputs["localRank"]["get"];
type Config = NonNullable<Data["config"]>;

const RankMap = dynamic(() => import("./rank-map").then((m) => m.RankMap), {
  ssr: false,
  loading: () => <div className="size-full bg-canvas" />,
});

/** The listing lives in Settings; every "change" goes there. */
const settingsHref = `${appPath("settings")}#google-listing`;

const LEGEND: { bucket: RankBucket; label: string }[] = [
  { bucket: "top3", label: "Top 3" },
  { bucket: "top10", label: "4 to 10" },
  { bucket: "top20", label: "11 to 20" },
  { bucket: "low", label: "Past 20 or not found" },
];

// Panels float over the map; the fitted grid stays clear of them.
const SIDE_PANEL = 360;
const GUTTER = 16;
const XL = "(min-width: 1280px)";

/** Floating panel surface: a card with a little see-through over the map. */
const panel = "rounded-card border border-line bg-surface/95 backdrop-blur";

/** Local Rank app: where the business ranks on Google Maps across a grid of points around it. The map is the page. */
export function LocalRankPage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useQuery(trpc.localRank.get.queryOptions({ projectId }));
  const canEdit = useProject()?.role === "full-access";

  const [guideOpen, setGuideOpen] = useState(false);

  const header = (
    <>
      <PageHeader
        title="Local Rank"
        description="Where your business shows up on Google Maps when someone searches from each corner of your area."
        docs="client-hub/local-rank"
        actions={<GuideButton onClick={() => setGuideOpen(true)} />}
      />
      <SeoGuideSheet open={guideOpen} onOpenChange={setGuideOpen} />
    </>
  );

  if (status.isPending) {
    return (
      <Padded>
        {header}
        <Skeleton className="h-[240px] rounded-card" />
      </Padded>
    );
  }
  if (status.isError) {
    return (
      <Padded>
        {header}
        <Card>
          <EmptyState
            icon={<MapPinned className="size-5" />}
            title="Couldn't load Local Rank"
            text={handleCmsError(status.error, "Try again in a moment.")}
          />
        </Card>
      </Padded>
    );
  }

  const data = status.data;
  if (!data.placeId) {
    return (
      <Padded>
        {header}
        <ListingRequired />
      </Padded>
    );
  }
  if (!data.config) {
    return (
      <Padded>
        {header}
        <SetupCard canEdit={canEdit} businessName={data.businessName} />
      </Padded>
    );
  }
  return <Dashboard data={data} config={data.config} canEdit={canEdit} />;
}

/** Opens the SEO guide (the former SEO page) in a sheet. */
function GuideButton({ onClick }: { onClick: () => void }) {
  return (
    <Button icon={<BookOpen className="size-4" />} onClick={onClick}>
      How to improve SEO
    </Button>
  );
}

function ListingRequired() {
  return (
    <Card>
      <EmptyState
        icon={<MapPin className="size-5" />}
        title="Add your Google listing first"
        text="The grid is centered on your business on Google Maps. Find it under Google listing in Settings, then come back here."
        action={
          <ButtonLink variant="primary" href={settingsHref}>
            Open Settings
          </ButtonLink>
        }
      />
    </Card>
  );
}

function SetupCard({ canEdit, businessName }: { canEdit: boolean; businessName: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <EmptyState
        icon={<MapPinned className="size-5" />}
        title="Pick your keywords and your area"
        text="Choose what your customers search for and how far around your listing to check. Each scan searches every point on the grid and shows your rank at each one."
        action={
          canEdit ? (
            <>
              <Button variant="primary" onClick={() => setOpen(true)}>
                Set up Local Rank
              </Button>
              <ConfigDialog open={open} onOpenChange={setOpen} businessName={businessName} />
            </>
          ) : (
            <span className="text-[13px] text-dim">Ask the site owner to set this up.</span>
          )
        }
      />
    </Card>
  );
}

/** True at the xl breakpoint, where the side panel docks on the right. */
function useXl() {
  const [xl, setXl] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(XL);
    const update = () => setXl(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return xl;
}

function Dashboard({ data, config, canEdit }: { data: Data; config: Config; canEdit: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const isAdmin = isAdminUser(useCurrentUser().data?.user);
  const xl = useXl();
  const [keyword, setKeyword] = useState(config.keywords[0] ?? "");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // Below xl the side panel is a bottom sheet, closed by default.
  const [sheetOpen, setSheetOpen] = useState(false);
  // Phones: the top panel shows only the title + keywords until expanded.
  const [infoOpen, setInfoOpen] = useState(false);
  // null = the latest scan of the keyword.
  const [pickedScanId, setPickedScanId] = useState<string | null>(null);

  // Keywords can change under us (Settings dialog): stay on a real one.
  useEffect(() => {
    if (!config.keywords.includes(keyword)) setKeyword(config.keywords[0] ?? "");
  }, [config.keywords, keyword]);

  const latest = data.latestByKeyword[keyword] ?? null;
  const scanId = pickedScanId ?? latest?.id ?? null;
  const scan = useQuery({
    ...trpc.localRank.getScan.queryOptions({ projectId, scanId: scanId ?? "" }),
    enabled: Boolean(scanId),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === "queued" || s === "running" ? 2000 : false;
    },
  });
  const history = useQuery({
    ...trpc.localRank.listScans.queryOptions({ projectId, keyword }),
    enabled: Boolean(keyword),
  });
  const cost = useQuery({
    ...trpc.localRank.costSummary.queryOptions({ projectId }),
    enabled: isAdmin,
  });

  // A finished scan refreshes the summary numbers and the history list.
  const scanStatus = scan.data?.status;
  useEffect(() => {
    if (scanStatus === "done" || scanStatus === "failed") {
      void queryClient.invalidateQueries({ queryKey: trpc.localRank.get.queryKey({ projectId }) });
      void queryClient.invalidateQueries({ queryKey: trpc.localRank.listScans.queryKey({ projectId, keyword }) });
      if (isAdmin) void queryClient.invalidateQueries({ queryKey: trpc.localRank.costSummary.queryKey({ projectId }) });
    }
  }, [scanStatus, queryClient, trpc, projectId, keyword, isAdmin]);

  const scanNow = useMutation(
    trpc.localRank.scanNow.mutationOptions({
      onSuccess: ({ scanId: id }) => {
        setPickedScanId(id);
        toast.success("Scan started. Points fill in as they come back.");
        void queryClient.invalidateQueries({ queryKey: trpc.localRank.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't start the scan.")),
    })
  );
  const setup = useMutation(
    trpc.localRank.setup.mutationOptions({
      onSuccess: () => {
        toast.success("Grid re-centered on your listing.");
        void queryClient.invalidateQueries({ queryKey: trpc.localRank.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't re-center the grid.")),
    })
  );

  const running = latest?.status === "queued" || latest?.status === "running";
  const current = scan.data ?? null;
  const done = current?.status === "done";
  const pct = (v: number | null | undefined) => (done && v != null ? `${Math.round(v)}%` : "—");
  const rank = (v: number | null | undefined) => (done && v != null ? `#${v}` : "—");

  const center = useMemo(() => ({ lat: config.centerLat, lng: config.centerLng }), [config.centerLat, config.centerLng]);
  const padding = useMemo<MapPadding>(
    () => ({
      top: 150,
      right: xl ? SIDE_PANEL + GUTTER * 2 : GUTTER,
      bottom: xl ? 72 : 96,
      left: GUTTER,
    }),
    [xl]
  );
  const points = current?.points ?? [];

  const exportMeta = {
    businessName: data.businessName,
    address: data.address,
    keyword,
    gridSize: config.gridSize,
    radiusMiles: config.radiusMiles,
  };
  const copyForAi = () => {
    if (!current || !done) return;
    const text = scanToAiBrief({ meta: exportMeta, scan: current, history: history.data ?? [] });
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success("Copied. Paste it into ChatGPT or Claude and ask for a plan."))
      .catch(() => toast.error("Couldn't copy. Try Download CSV instead."));
  };
  const downloadCsv = () => {
    if (!current || !done) return;
    const blob = new Blob([scanToCsv(current)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(keyword, current.finishedAt ?? current.createdAt);
    a.click();
    URL.revokeObjectURL(url);
  };

  // Guide, export, grid settings, scan: inside the side panel on xl (so
  // nothing floats under it), floating top-right below that.
  const actions = (
    <>
        {current && (current.status === "queued" || current.status === "running") && (
          <Badge tone="info" icon={<Spinner className="size-3" />}>
            {current.fetchedCount} of {current.pointCount} points
          </Badge>
        )}
        <GuideButton onClick={() => setGuideOpen(true)} />
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={!done}
            render={
              <button type="button" className={buttonClass("outline")}>
                <Download className="size-4" />
                Export
              </button>
            }
          />
          <DropdownMenuContent align="end" className="w-[15rem]">
            <DropdownMenuItem onClick={copyForAi}>
              <Sparkles className="size-4" />
              Copy for AI
            </DropdownMenuItem>
            <DropdownMenuItem onClick={downloadCsv}>
              <Download className="size-4" />
              Download CSV
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canEdit && (
          <Button icon={<Settings2 className="size-4" />} onClick={() => setSettingsOpen(true)}>
            Grid settings
          </Button>
        )}
        {canEdit && (
          <Button
            variant="primary"
            disabled={running || scanNow.isPending || !keyword}
            icon={scanNow.isPending ? <Spinner /> : <RefreshCw className="size-4" />}
            onClick={() => scanNow.mutate({ projectId, keyword })}
          >
            {running ? "Scanning…" : "Scan now"}
          </Button>
        )}
          </>
  );

  const sidePanel = (
    <>
      {xl && <div className={cn(panel, "flex flex-wrap items-center gap-2 p-3")}>{actions}</div>}
      <div className={panel}>
        <KpiGrid
          bare
          items={[
            {
              label: "Average rank",
              value: rank(current?.avgRank),
              sub: done ? `Across ${current.foundCount ?? 0} of ${current.pointCount} points` : undefined,
            },
            { label: "Top 3", value: pct(current?.top3Pct), sub: done ? "Share of points" : undefined },
            { label: "Top 10", value: pct(current?.top10Pct), sub: done ? "Share of points" : undefined },
            { label: "Best", value: rank(current?.bestRank) },
            { label: "Worst", value: rank(current?.worstRank) },
          ]}
        />
      </div>
      <ScanHistoryCard scans={history.data ?? []} selectedId={scanId} onSelect={setPickedScanId} canEdit={canEdit} />
      <CompetitorsCard competitors={current?.competitors ?? []} pointCount={current?.pointCount ?? 0} />
    </>
  );

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <RankMap
        className="absolute inset-0"
        center={center}
        placeId={current?.placeId ?? data.placeId}
        scanId={current ? current.id : null}
        points={points}
        businessName={data.businessName}
        padding={padding}
      />

      {/* Top left: what we're looking at. */}
      <div className={cn(panel, "absolute left-4 top-4 z-10 flex w-[min(440px,calc(100%-32px))] flex-col")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-semibold tracking-[-0.01em]">Local Rank</h1>
            <span className="flex min-w-0 items-center gap-2">
              {current && (
                <span className="truncate text-[13px] text-dim">
                  {current.status === "done"
                    ? `Scanned ${formatWhen(current.finishedAt ?? current.createdAt)}`
                    : current.status === "failed"
                      ? "Scan failed"
                      : "Scanning"}
                </span>
              )}
              <button
                type="button"
                aria-expanded={infoOpen}
                aria-label={infoOpen ? "Hide details" : "Show details"}
                onClick={() => setInfoOpen((v) => !v)}
                className="flex size-7 shrink-0 items-center justify-center rounded-control text-dim hover:text-ink md:hidden"
              >
                {infoOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
            </span>
          </div>
          <SegmentedTabs
            label="Keyword"
            items={config.keywords.map((k) => ({ id: k, label: k }))}
            value={keyword}
            onChange={(k) => {
              setKeyword(k);
              setPickedScanId(null);
            }}
          />
          <div className={cn("flex flex-col gap-3", !infoOpen && "max-md:hidden")}>
            {looksLikeBusinessName(keyword, data.businessName) && (
            <div className="flex flex-col gap-2 rounded-inner bg-warning-soft px-3 py-2.5 text-[13px] text-ink">
              <span>
                &ldquo;{keyword}&rdquo; is your business name. Google only returns you (1) or random matches (100+).
                Track a service instead, like &ldquo;auto repair&rdquo;.
              </span>
              {canEdit && (
                <Button size="sm" className="self-start" onClick={() => setSettingsOpen(true)}>
                  Change keywords
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-dim">
            <span className="truncate">{data.businessName || "Your listing"}</span>
            <span>
              {config.gridSize} x {config.gridSize} · {config.radiusMiles} mi
            </span>
            {isAdmin && cost.data && (
              <span className="text-faint">
                ${cost.data.cost.toFixed(2)} over {cost.data.scans} {cost.data.scans === 1 ? "scan" : "scans"}
              </span>
            )}
          </div>
          {current?.status === "failed" && current.error && (
            <p className="rounded-inner bg-danger-soft px-3 py-2 text-[13px] text-danger">{current.error}</p>
          )}
          </div>
        </div>
        {config.listingChanged && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider bg-warning-soft px-4 py-2.5 text-[13px] text-ink">
            <span>Your Google listing changed. Re-center the grid before the next scan.</span>
            {canEdit && (
              <Button
                size="sm"
                disabled={setup.isPending}
                onClick={() =>
                  setup.mutate({
                    projectId,
                    gridSize: config.gridSize,
                    radiusMiles: config.radiusMiles,
                    keywords: config.keywords,
                  })
                }
              >
                Re-center
              </Button>
            )}
          </div>
        )}
      </div>

      {!xl && (
        <div
          className={cn(
            "absolute right-4 top-4 z-10 flex flex-wrap items-center justify-end gap-2 max-md:left-4 max-md:top-auto max-md:bottom-[max(env(safe-area-inset-bottom),16px)]",
            sheetOpen && "max-md:hidden"
          )}
        >
          {actions}
        </div>
      )}

      {/* Bottom left: legend. */}
      <div
        className={cn(
          panel,
          "absolute bottom-4 left-4 z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 text-xs text-dim max-md:max-w-[calc(100%-32px)]",
          !xl && sheetOpen && "hidden"
        )}
      >
        {LEGEND.map((l) => (
          <span key={l.bucket} className="inline-flex items-center gap-1.5">
            <span className={cn("hub-light size-3 rounded-full", BUCKET_CLASS[l.bucket])} />
            {l.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="hub-light size-3 rounded-full border-2 border-surface bg-ink ring-1 ring-ink/30" />
          Your listing
        </span>
      </div>

      {/* Side panel on xl; a bottom sheet below that. */}
      {xl ? (
        <div className="scrollbar-thin absolute bottom-4 right-2 top-4 z-10 flex w-[372px] flex-col gap-4 overflow-y-auto pr-2 pb-1">
          {sidePanel}
        </div>
      ) : (
        <div
          className={cn(
            "absolute inset-x-3 bottom-3 z-20 flex flex-col gap-3",
            sheetOpen ? "max-h-[60dvh]" : "max-h-none"
          )}
        >
          <Button
            className="self-end"
            size="sm"
            icon={sheetOpen ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
            onClick={() => setSheetOpen((v) => !v)}
          >
            {sheetOpen ? "Hide details" : "Details"}
          </Button>
          {sheetOpen && <div className="scrollbar-thin flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">{sidePanel}</div>}
        </div>
      )}

      {canEdit && (
        <ConfigDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          businessName={data.businessName}
          initial={{ gridSize: config.gridSize, radiusMiles: config.radiusMiles, keywords: config.keywords }}
        />
      )}
      <SeoGuideSheet open={guideOpen} onOpenChange={setGuideOpen} />
    </div>
  );
}

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
