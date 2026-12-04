"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";

import { Button } from "@/components/ds/ui/button";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { UnderlineTabs } from "@/components/ds/ui/tabs";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";

import { CompareTab } from "./compare-tab";
import { ConnectCard } from "./connect-card";
import { EventsTab } from "./events-tab";
import { OverviewTab } from "./overview-tab";
import { PagesTab } from "./pages-tab";
import { RangeControl } from "./range-control";
import { SearchTab } from "./search-tab";
import { SourcesTab } from "./sources-tab";
import { useAnalyticsParams, type Tab } from "./use-analytics-params";

/**
 * Analytics, edge to edge and one viewport tall: the title, range and tabs
 * stay put, the reports scroll underneath. Every tab owns its own query, so
 * only the tab on screen talks to Google.
 */
export function AnalyticsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const fullAccess = useProject()?.role === "full-access";
  const params = useAnalyticsParams();
  const { tab, setParams } = params;
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const status = useQuery(trpc.analytics.status.queryOptions({ projectId }, { enabled: !!projectId }));
  const connected = status.data?.connected === true;
  const disconnect = useMutation(
    trpc.analytics.disconnect.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.analytics.pathKey() }),
      onError: (error) => toast.error(error.message),
    })
  );
  const search = tab === "search";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-col gap-3 px-4 pt-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Analytics</h1>
          <div className="flex flex-wrap items-center gap-2">
            <RangeControl params={params} />
            {connected && <ExportMenu params={params} />}
            {connected && fullAccess && !search && (
              <Button
                size="sm"
                variant="ghost"
                disabled={disconnect.isPending}
                onClick={() => setConfirmDisconnect(true)}
              >
                Disconnect
              </Button>
            )}
          </div>
        </div>
        <UnderlineTabs
          label="Analytics sections"
          value={tab}
          onChange={(id) => void setParams({ tab: id as Tab })}
          items={[
            { id: "overview", label: "Overview" },
            { id: "events", label: "Events" },
            { id: "compare", label: "Compare" },
            { id: "pages", label: "Pages" },
            { id: "sources", label: "Sources" },
            { id: "search", label: "Search" },
          ]}
        />
      </header>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-12 pt-5 sm:px-8">
        <div className="flex flex-col gap-5">
          {search ? (
            <SearchTab params={params} />
          ) : status.isPending ? (
            <Skeleton className="h-40 w-full rounded-card" />
          ) : !connected ? (
            <div className="w-full max-w-[1120px]">
              <ConnectCard fullAccess={fullAccess} />
            </div>
          ) : tab === "overview" ? (
            <OverviewTab params={params} />
          ) : tab === "events" ? (
            <EventsTab params={params} />
          ) : tab === "compare" ? (
            <CompareTab params={params} />
          ) : tab === "pages" ? (
            <PagesTab params={params} />
          ) : (
            <SourcesTab params={params} />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect Google Analytics?"
        description="This project stops showing analytics until a property is connected again. Nothing changes in Google Analytics itself."
        confirmLabel="Disconnect"
        danger
        onConfirm={() => disconnect.mutate({ projectId })}
      />
    </div>
  );
}

/**
 * Every report for the selected period as Markdown, to paste into an AI (or
 * save as a file) for advice on the pages. Built on the server on click.
 */
function ExportMenu({ params }: { params: ReturnType<typeof useAnalyticsParams> }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      return await queryClient.fetchQuery(
        trpc.analytics.exportReport.queryOptions({ projectId, ...params.input }, { staleTime: 5 * 60_000, retry: false })
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't build the export. Try again shortly.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    const report = await load();
    if (!report) return;
    // Safari drops clipboard writes made after an await: fall back to a file.
    await navigator.clipboard.writeText(report.markdown).then(
      () => toast.success("Copied. Paste it into your AI chat."),
      () => {
        save(report);
        toast.message("Couldn't copy, so it was downloaded instead.");
      }
    );
  };
  const save = (report: { fileName: string; markdown: string }) => {
    const url = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = report.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        render={
          <Button
            size="sm"
            icon={busy ? <Spinner className="size-3.5" /> : <Sparkles className="size-3.5" />}
            trailingIcon={<ChevronDown className="size-3.5" />}
          />
        }
      >
        Export for AI
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => void copy()}>
          <Sparkles className="size-4" />
          Copy for AI
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            void load().then((report) => {
              if (report) save(report);
            })
          }
        >
          <Download className="size-4" />
          Download .md
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
