"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Line, LineChart, XAxis, YAxis } from "recharts";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@workspace/ui/components/chart";
import { cn } from "@workspace/ui/lib/utils";

import { Badge, type BadgeTone } from "@/components/ds/ui/badge";
import { IconButton } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { EmptyState } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

type Scan = RouterOutputs["localRank"]["listScans"][number];

const STATUS: Record<Scan["status"], { label: string; tone: BadgeTone }> = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  done: { label: "Done", tone: "success" },
  failed: { label: "Failed", tone: "warning" },
};

const chartConfig = { avgRank: { label: "Average rank", color: "var(--color-coral)" } } satisfies ChartConfig;

/** Past scans of the keyword: a trend of the average rank, then the list. */
export function ScanHistoryCard({
  scans,
  selectedId,
  onSelect,
  canEdit,
}: {
  scans: Scan[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  canEdit: boolean;
}) {
  const trend = scans
    .filter((s) => s.status === "done" && s.avgRank != null)
    .slice()
    .reverse()
    .map((s) => ({ date: s.finishedAt ?? s.createdAt, avgRank: s.avgRank as number }));

  return (
    <Card>
      <CardHeader title="History" divided />
      {scans.length === 0 ? (
        <EmptyState icon={<Trash2 className="size-5" />} title="No scans yet" text="Run a scan to start the history." />
      ) : (
        <div className="flex flex-col">
          {trend.length > 1 && (
            <div className="px-4 pt-4">
              <ChartContainer config={chartConfig} className="aspect-auto h-[140px] w-full">
                <LineChart data={trend} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                    tickFormatter={(v: string) => format(parseISO(v), "MMM d")}
                  />
                  <YAxis reversed domain={[1, "dataMax"]} width={24} tickLine={false} axisLine={false} allowDecimals={false} />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(v) => (typeof v === "string" ? format(parseISO(v), "EEE, MMM d") : "")}
                      />
                    }
                  />
                  <Line
                    dataKey="avgRank"
                    type="monotone"
                    stroke="var(--color-avgRank)"
                    strokeWidth={2}
                    dot={{ r: 3, strokeWidth: 0, fill: "var(--color-avgRank)" }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ChartContainer>
            </div>
          )}
          <ul className="flex flex-col divide-y divide-divider">
            {scans.map((s) => (
              <ScanRow key={s.id} scan={s} selected={s.id === selectedId} onSelect={() => onSelect(s.id)} canEdit={canEdit} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function ScanRow({
  scan,
  selected,
  onSelect,
  canEdit,
}: {
  scan: Scan;
  selected: boolean;
  onSelect: () => void;
  canEdit: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation(
    trpc.localRank.deleteScan.mutationOptions({
      onSuccess: () => {
        toast.success("Scan deleted.");
        void queryClient.invalidateQueries({ queryKey: trpc.localRank.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't delete the scan.")),
    })
  );
  const status = STATUS[scan.status];
  return (
    <li className={cn("flex items-start gap-3 px-4 py-2.5", selected && "bg-selected")}>
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left">
        <span className="text-[13px] font-medium text-ink">{format(parseISO(scan.createdAt), "MMM d, h:mm a")}</span>
        <span className="line-clamp-2 text-xs text-dim">
          {scan.status === "done"
            ? `Avg ${scan.avgRank != null ? `#${scan.avgRank}` : "—"} · Top 3 at ${scan.top3Pct != null ? `${Math.round(scan.top3Pct)}%` : "—"}`
            : (scan.error ?? `${scan.gridSize} x ${scan.gridSize}, ${scan.radiusMiles} mi`)}
        </span>
      </button>
      <Badge tone={status.tone} dot className="shrink-0">
        {status.label}
      </Badge>
      {canEdit && scan.status !== "running" && (
        <>
          <IconButton aria-label="Delete scan" className="size-8 shrink-0" onClick={() => setConfirming(true)} disabled={remove.isPending}>
            <Trash2 className="size-4" />
          </IconButton>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Delete this scan?"
            description="Its points and numbers go away. Other scans stay."
            confirmLabel="Delete"
            danger
            onConfirm={() => remove.mutate({ projectId, scanId: scan.id })}
          />
        </>
      )}
    </li>
  );
}
