"use client";

import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { DataTable } from "@/components/ds/ui/data-table";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { ago, CommitCell, type Deployment, DeployStatus, duration, Environment } from "./shared";

/** Every deploy, newest first; a row opens its build log. */
export function VercelDeployments() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [open, setOpen] = useState<Deployment | null>(null);
  const list = useInfiniteQuery(
    trpc.vercel.deployments.infiniteQueryOptions(
      { projectId },
      {
        getNextPageParam: (page) => page.next,
        retry: false,
        refetchInterval: (q) => (q.state.data?.pages[0]?.building ? 5000 : false),
      }
    )
  );

  const rows = list.data?.pages.flatMap((p) => p.deployments) ?? [];
  return (
    <>
      <PageHeader title="Deployments" description="Every publish builds a new deployment. Click one to see its build log." />
      {list.isPending ? (
        <Skeleton className="h-[420px] rounded-card" />
      ) : list.isError ? (
        <Card className="px-6 py-6 text-[13px] text-dim">
          {handleCmsError(list.error, "Couldn't load deployments from Vercel.")}
        </Card>
      ) : (
        <Card>
          <DataTable
            columns={[
              { key: "status", header: "Status", width: "120px", cell: (d) => <DeployStatus state={d.state} /> },
              { key: "env", header: "Environment", width: "170px", cell: (d) => <Environment d={d} /> },
              { key: "commit", header: "Commit", cell: (d) => <CommitCell d={d} /> },
              { key: "author", header: "Author", width: "130px", cell: (d) => <span className="truncate text-[13px]">{d.author ?? "—"}</span> },
              { key: "duration", header: "Duration", width: "100px", cell: (d) => <span className="text-[13px] tabular-nums text-dim">{duration(d)}</span> },
              { key: "created", header: "Created", width: "130px", align: "end", cell: (d) => <span className="text-[13px] text-dim">{ago(d.createdAt)}</span> },
            ]}
            rows={rows}
            rowKey={(d) => d.id}
            minWidth={860}
            onRowClick={setOpen}
            empty="No deployments yet."
          />
          {list.hasNextPage && (
            <div className="flex justify-center border-t border-divider px-6 py-3">
              <Button size="sm" variant="ghost" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {list.isFetchingNextPage ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </Card>
      )}
      <BuildLogSheet deployment={open} onClose={() => setOpen(null)} />
    </>
  );
}

function BuildLogSheet({ deployment, onClose }: { deployment: Deployment | null; onClose: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const log = useQuery(
    trpc.vercel.deploymentLog.queryOptions(
      { projectId, deploymentId: deployment?.id ?? "" },
      { enabled: Boolean(deployment), retry: false, staleTime: 60_000 }
    )
  );
  return (
    <Sheet open={Boolean(deployment)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 bg-canvas p-0 sm:max-w-[720px]">
        <SheetHeader className="border-b border-line px-6 py-4">
          <SheetTitle>Build log</SheetTitle>
          <SheetDescription>
            {deployment?.commitMessage?.split("\n")[0] ?? "Deployment"}
            {deployment && ` · ${ago(deployment.createdAt)}`}
          </SheetDescription>
        </SheetHeader>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-auto bg-surface px-6 py-4">
          {log.isPending ? (
            <Skeleton className="h-[240px]" />
          ) : log.isError ? (
            <p className="text-[13px] text-dim">{handleCmsError(log.error, "Couldn't load the build log.")}</p>
          ) : log.data.lines.length === 0 ? (
            <p className="text-[13px] text-dim">No build output.</p>
          ) : (
            <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
              {log.data.lines.map((l, i) => (
                <div key={i} className={cn(l.level === "error" ? "text-coral-text" : l.level === "warning" ? "text-ink-3" : "text-ink-2")}>
                  {l.text}
                </div>
              ))}
            </pre>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
