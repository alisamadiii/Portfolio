"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowRight, Flag, GitCommitHorizontal, Plus, Rocket, StickyNote, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  groupMarkersByDay,
  markerImpact,
  type MarkerDay,
  type ResolvedRange,
} from "@workspace/trpc/lib/analytics-shared";
import { useTRPC } from "@workspace/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";

import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { EmptyState } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { formatPct } from "./delta";
import type { ChartMarker } from "./marker-chart";
import { dayLabel, formatNumber } from "./shared";

export type NumberedMarker = MarkerDay & { n: number };

/**
 * Website changes (commits pushed to the live branch, or production deploys
 * for sites without a repo, + notes) for a report window, one per
 * day in the report's timezone. `visible` are the ones inside the period on
 * screen, numbered oldest first: the same numbers sit on the chart.
 */
export function useChangeMarkers(range: ResolvedRange | undefined, timeZone: string | undefined) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const query = useQuery(
    trpc.analytics.markers.queryOptions(
      { projectId, from: range?.prevFrom ?? "", to: range?.to ?? "" },
      { enabled: !!projectId && !!range, staleTime: 5 * 60_000 }
    )
  );
  return useMemo(() => {
    const days = range && query.data
      ? groupMarkersByDay(query.data.deploys, query.data.notes, timeZone ?? "UTC").filter(
          (day) => day.date >= range.prevFrom && day.date <= range.to
        )
      : [];
    const visible: NumberedMarker[] = days
      .filter((day) => range && day.date >= range.from)
      .map((day, index) => ({ ...day, n: index + 1 }));
    return {
      visible,
      /** Every change day in the data window, to flag changes that crowd each other. */
      allDays: days.map((day) => day.date),
      chart: visible.map((day): ChartMarker => ({ date: day.date, n: day.n })),
      /** Day → titles of what went live, for the chart tooltips. */
      byDate: Object.fromEntries(visible.map((day) => [day.date, day.items.map((item) => item.title)])),
      canEdit: query.data?.canEdit === true,
      loading: query.isLoading,
    };
  }, [query.data, query.isLoading, range, timeZone]);
}

export type ChangeMarkers = ReturnType<typeof useChangeMarkers>;

/**
 * The changes on the chart with what happened around each: the same number of
 * days before and after, summed. Too little data says so instead of guessing.
 */
export function MarkersCard({
  markers,
  range,
  values,
  metricLabel,
}: {
  markers: ChangeMarkers;
  range: ResolvedRange | undefined;
  /** The metric per day over prevFrom..to; a count, never a rate. */
  values: Record<string, number>;
  metricLabel: string;
}) {
  const [adding, setAdding] = useState(false);
  const rows = [...markers.visible].reverse();
  return (
    <Card>
      <CardHeader
        title="Website changes"
        divided
        action={
          markers.canEdit && range ? (
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>
              Add a note
            </Button>
          ) : undefined
        }
      />
      {markers.loading || !range ? (
        <div className="p-6">
          <Skeleton className="h-16 w-full rounded-inner" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Flag className="size-5" />}
          title="No changes in this period"
          text="Everything pushed to the website shows up here on its own, on the day it went out. Add a note for anything else that could move the numbers: a new ad, a price change, a Google profile update."
        />
      ) : (
        <ul>
          {rows.map((marker) => (
            <MarkerRow
              key={marker.date}
              marker={marker}
              range={range}
              values={values}
              metricLabel={metricLabel}
              allDays={markers.allDays}
              canEdit={markers.canEdit}
            />
          ))}
        </ul>
      )}
      {range && <AddNoteDialog open={adding} onOpenChange={setAdding} defaultDate={range.to} />}
    </Card>
  );
}

function MarkerRow({
  marker,
  range,
  values,
  metricLabel,
  allDays,
  canEdit,
}: {
  marker: NumberedMarker;
  range: ResolvedRange;
  values: Record<string, number>;
  metricLabel: string;
  allDays: string[];
  canEdit: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [deleting, setDeleting] = useState<string | null>(null);
  const remove = useMutation(
    trpc.analytics.deleteNote.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.analytics.markers.pathKey() }),
      onError: (error) => toast.error(handleCmsError(error, "Couldn't delete the note.")),
    })
  );
  const impact = markerImpact(values, marker.date, { from: range.prevFrom, to: range.to }, allDays);

  return (
    <li className="flex flex-wrap items-start gap-x-6 gap-y-3 border-b border-divider px-6 py-4 last:border-b-0">
      <span className="flex size-6 shrink-0 items-center justify-center rounded bg-inverse text-xs font-semibold text-on-inverse">
        {marker.n}
      </span>
      <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
        <span className="text-[13px] text-dim">{dayLabel(marker.date, "EEE, MMM d, yyyy")}</span>
        {marker.items.map((item) => (
          <div key={`${item.kind}-${item.id}`} className="flex items-start gap-2 text-sm">
            {item.kind === "deploy" && item.source === "git" ? (
              <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-faint" aria-label="Published change" />
            ) : item.kind === "deploy" ? (
              <Rocket className="mt-0.5 size-4 shrink-0 text-faint" aria-label="Website update" />
            ) : (
              <StickyNote className="mt-0.5 size-4 shrink-0 text-faint" aria-label="Note" />
            )}
            <span className="min-w-0 flex-1">
              {item.kind === "deploy" && item.source === "git" && item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-ink hover:text-coral-text hover:underline"
                >
                  {item.title}
                </a>
              ) : (
                <span className="font-medium text-ink">{item.title}</span>
              )}
              {item.kind === "deploy" && item.source === "git" && (
                <span className="ml-2 text-xs text-faint">
                  {new Date(item.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                </span>
              )}
              {item.kind === "note" && item.detail && (
                <span className="block text-[13px] leading-relaxed text-dim">{item.detail}</span>
              )}
            </span>
            {item.kind === "note" && canEdit && (
              <button
                type="button"
                aria-label={`Delete note: ${item.title}`}
                disabled={remove.isPending}
                onClick={() => setDeleting(item.id)}
                className="flex size-7 shrink-0 items-center justify-center rounded-control text-faint hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:opacity-50"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="flex w-full flex-col gap-1 sm:w-[280px] sm:items-end sm:text-right">
        {impact.status === "pending" ? (
          <>
            <span className="text-sm font-medium text-faint">Not enough data yet</span>
            <span className="text-[13px] text-dim">
              {impact.readyOn
                ? `Needs 3 full days after the change. Check back ${dayLabel(impact.readyOn, "MMM d")}.`
                : "Pick a longer range to see the days before this change."}
            </span>
          </>
        ) : (
          <>
            <span className="flex items-center gap-2 text-sm tabular-nums">
              <span className="text-dim">{formatNumber(impact.before)}</span>
              <ArrowRight className="size-3.5 text-faint" aria-label="to" />
              <span className="font-semibold text-ink">{formatNumber(impact.after)}</span>
              {impact.pct === null ? (
                <span className="text-xs font-medium text-success-text">
                  {impact.after > 0 ? `+${formatNumber(impact.after)}` : "No change"}
                </span>
              ) : (
                <span
                  className={
                    impact.pct === 0
                      ? "text-xs font-medium text-faint"
                      : impact.pct > 0
                        ? "text-xs font-medium text-success-text"
                        : "text-xs font-medium text-danger"
                  }
                >
                  {formatPct(impact.pct)}
                </span>
              )}
            </span>
            <span className="text-[13px] text-dim">
              {metricLabel}, {impact.days} days before vs {impact.days} days after
            </span>
            {impact.partialWeek && (
              <span className="text-xs text-faint">Less than a week on each side: weekdays can skew this.</span>
            )}
            {impact.overlaps && (
              <span className="text-xs text-faint">Another change is close by, so they share the effect.</span>
            )}
          </>
        )}
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this note?"
        description="The note and its line on the charts are removed for everyone on this project."
        confirmLabel="Delete"
        danger
        onConfirm={() => deleting && remove.mutate({ projectId, id: deleting })}
      />
    </li>
  );
}

const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  title: z.string().trim().min(1, "Say what changed.").max(120, "Keep it under 120 characters."),
  detail: z.string().trim().max(500, "Keep it under 500 characters."),
});
type FormValues = z.infer<typeof schema>;

function AddNoteDialog({
  open,
  onOpenChange,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        {open && <NoteForm defaultDate={defaultDate} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({ defaultDate, onClose }: { defaultDate: string; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    // Same cast as local-rank/config-dialog.tsx: hoisted zod v4 types leak
    // into the resolver signature while the app itself is on zod v3.
    resolver: zodResolver(schema as unknown as Parameters<typeof zodResolver>[0]),
    defaultValues: { date: defaultDate, title: "", detail: "" },
  });
  const add = useMutation(
    trpc.analytics.addNote.mutationOptions({
      onSuccess: () => {
        toast.success("Note added.");
        void queryClient.invalidateQueries({ queryKey: trpc.analytics.markers.pathKey() });
        onClose();
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't save the note.")),
    })
  );

  return (
    <form onSubmit={handleSubmit((values) => add.mutate({ projectId, ...values }))} className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>Add a note</DialogTitle>
        <DialogDescription>
          Mark the day something changed. It gets a line on every chart and a before and after
          comparison.
        </DialogDescription>
      </DialogHeader>
      <Field label="Date" hint={errors.date?.message}>
        <Input type="date" max={format(new Date(), "yyyy-MM-dd")} {...register("date")} />
      </Field>
      <Field label="What changed" hint={errors.title?.message}>
        <Input placeholder="New homepage headline" autoFocus {...register("title")} />
      </Field>
      <Field label="Details" optional hint={errors.detail?.message}>
        <Textarea placeholder="Anything worth remembering about this change." {...register("detail")} />
      </Field>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={add.isPending}>
          {add.isPending && <Spinner className="size-4" />}
          Add note
        </Button>
      </DialogFooter>
    </form>
  );
}
