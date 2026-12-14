"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeftRight, Check, Copy, ExternalLink, Minus, Star, X } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import {
  COMPARE_FIELDS,
  GOOGLE_SITE,
  compareSite,
  listingMono,
  listingSite,
  scoreTone,
  wordDiff,
  type CompareField,
  type CompareState,
  type CompareValues,
  type SiteComparison,
} from "@workspace/trpc/lib/ranking/compare";
import { Dialog, DialogContent, DialogTitle } from "@workspace/ui/components/dialog";
import { Switch } from "@workspace/ui/components/switch";
import { cn } from "@workspace/ui/lib/utils";

import { Button, ButtonAnchor } from "@/components/ds/ui/button";
import { IconTile } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";

import { SiteLogo, shortDate, type RankingData } from "./shared";

/** One column: Google (from the sync) or a pasted listing. */
type Column = {
  key: string;
  listingId: string | null;
  name: string;
  mono: string;
  bg: string;
  fg: string;
  values: CompareValues;
  comparison: SiteComparison;
  listed: boolean;
  sub: string;
  url: string | null;
};

const STATE: Record<CompareState, { label: string; className: string; icon: typeof Check | null }> = {
  same: { label: "Same", className: "text-success-text", icon: Check },
  different: { label: "Different", className: "text-warning-text", icon: AlertTriangle },
  wrong: { label: "Wrong", className: "text-danger-text", icon: X },
  missing: { label: "Missing", className: "text-faint", icon: Minus },
  na: { label: "Not on this site", className: "text-faint", icon: null },
};

const TONE_BAR = { good: "bg-success", warn: "bg-warning", bad: "bg-danger-text" } as const;

/** Container width → layout (SPEC-compare-listings: > 1100 modal, 641–1100 full screen grid, ≤ 640 chips + sheet). */
function useLayout() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w > 1100 ? "desktop" : w > 640 ? "tablet" : "phone";
}

export function CompareListings({ data, canEdit, onClose }: { data: RankingData; canEdit: boolean; onClose: () => void }) {
  const layout = useLayout();
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [selected, setSelected] = useState<{ col: string; field: CompareField } | null>(null);
  const [phoneSite, setPhoneSite] = useState<string | null>(null);

  const columns = useMemo<Column[]>(() => {
    const cols: Column[] = [];
    if (data.google.connected) {
      cols.push({
        key: "google",
        listingId: null,
        name: "Google",
        mono: GOOGLE_SITE.mono,
        bg: GOOGLE_SITE.logoBg,
        fg: GOOGLE_SITE.logoFg,
        values: data.google.values,
        comparison: data.google.comparison,
        listed: true,
        sub: "Synced from Google",
        url: GOOGLE_SITE.homeUrl ?? null,
      });
    }
    for (const l of data.listings) {
      const site = listingSite(l.site);
      cols.push({
        key: l.id,
        listingId: l.id,
        name: l.name,
        mono: listingMono(site, l.name),
        bg: site.logoBg,
        fg: site.logoFg,
        values: l.values,
        comparison: l.status === "not_started" ? compareSite(site, data.master, {}) : l.comparison,
        listed: l.status !== "not_started",
        sub: l.status === "not_started" ? "Not listed yet" : l.pastedAt ? `Pasted ${shortDate(l.pastedAt)}` : "Nothing pasted yet",
        url: l.url ?? site.homeUrl ?? null,
      });
    }
    return cols;
  }, [data]);

  const toFix = columns.filter((c) => c.listed).reduce((n, c) => n + c.comparison.toFix, 0);
  const rows = COMPARE_FIELDS.filter(
    (f) => !onlyDiff || columns.some((c) => c.listed && !["same", "na"].includes(c.comparison.states[f.id]))
  );
  const phoneCol = columns.find((c) => c.key === phoneSite) ?? columns[0] ?? null;
  const selCol = selected ? columns.find((c) => c.key === selected.col) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex flex-col gap-0 overflow-hidden bg-surface p-0 ring-line",
          layout === "desktop"
            ? "top-10 max-h-[calc(100dvh-80px)] w-[calc(100vw-80px)] max-w-[1340px] translate-y-0 rounded-[14px] shadow-2xl md:max-w-[1340px]"
            : "h-dvh max-h-dvh w-screen max-w-none rounded-none md:max-w-none"
        )}
      >
        <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
          <IconTile size={40}>
            <ArrowLeftRight className="size-5" />
          </IconTile>
          <div className="flex min-w-0 flex-1 flex-col">
            <DialogTitle className="text-lg font-semibold">Compare listings</DialogTitle>
            <p className="text-[13px] text-dim">
              Every site checked against your Business details. {toFix} thing{toFix === 1 ? "" : "s"} to fix.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-3 max-sm:hidden">
            <Switch checked={onlyDiff} onCheckedChange={setOnlyDiff} />
            Only show differences
          </label>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-9 items-center justify-center rounded-control text-dim hover:bg-hover">
            <X className="size-5" />
          </button>
        </div>

        {columns.length === 0 ? (
          <p className="p-10 text-center text-sm text-dim">Connect Google or add a listing to compare.</p>
        ) : layout === "phone" ? (
          <PhoneView
            columns={columns}
            col={phoneCol!}
            onPick={setPhoneSite}
            onlyDiff={onlyDiff}
            setOnlyDiff={setOnlyDiff}
            master={data.master}
            onSelect={(field) => setSelected({ col: phoneCol!.key, field })}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className="sticky left-0 z-10 w-[132px] min-w-[132px] border-b border-line bg-surface px-3 py-3 text-left align-bottom text-xs font-normal text-dim">
                    Field
                  </th>
                  <th className="sticky left-[132px] z-10 w-[250px] min-w-[250px] border-b border-l border-line bg-next-row px-4 py-3 text-left align-top font-normal shadow-[4px_0_6px_-4px_rgb(0_0_0/0.12)]">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      <Star className="size-4 text-coral" /> Your details
                    </span>
                    <span className="text-xs text-dim">The master. Edit in Business info</span>
                  </th>
                  {columns.map((c) => (
                    <th key={c.key} className="w-[190px] min-w-[190px] border-b border-l border-line bg-surface px-3 py-3 text-left align-top font-normal">
                      <ColumnHead col={c} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id}>
                    <td className="sticky left-0 z-10 border-b border-divider bg-surface px-3 py-3 align-top">
                      <span className="font-semibold text-ink">{f.label}</span>
                      {"limit" in f && <span className="block text-[11px] text-dim">{f.limit}</span>}
                    </td>
                    <td className="sticky left-[132px] z-10 border-b border-l border-divider bg-next-row px-4 py-3 align-top text-ink shadow-[4px_0_6px_-4px_rgb(0_0_0/0.12)]">
                      <span className="line-clamp-2">{f.id === "logo" ? (data.master.logo ? "Your logo" : "—") : data.master[f.id] || "—"}</span>
                    </td>
                    {columns.map((c) => {
                      const state = c.listed ? c.comparison.states[f.id] : c.comparison.states[f.id] === "na" ? "na" : "missing";
                      const isSel = selected?.col === c.key && selected.field === f.id;
                      return (
                        <td key={c.key} className={cn("border-b border-l border-divider p-0 align-top", state === "wrong" && "bg-danger-tint")}>
                          <button
                            type="button"
                            disabled={state === "na"}
                            onClick={() => setSelected(isSel ? null : { col: c.key, field: f.id })}
                            className={cn(
                              "flex h-full min-h-[58px] w-full flex-col gap-0.5 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-inset",
                              isSel && "ring-2 ring-coral ring-inset"
                            )}
                          >
                            <StateLabel state={state} />
                            {state !== "na" && state !== "missing" && f.id !== "logo" && (
                              <span className={cn("line-clamp-2 text-[13px]", state === "wrong" ? "text-danger-text" : "text-ink-3")}>{c.values[f.id]}</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selected && selCol && (
          <Detail
            layout={layout}
            col={selCol}
            field={selected.field}
            master={data.master}
            canEdit={canEdit}
            onClose={() => setSelected(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ColumnHead({ col }: { col: Column }) {
  const pct = col.comparison.score === null ? 0 : Math.round(col.comparison.score * 100);
  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2 font-semibold text-ink">
        <SiteLogo mono={col.mono} bg={col.bg} fg={col.fg} size={22} />
        <span className="truncate">{col.name}</span>
      </span>
      {col.listed ? (
        <>
          <span className="flex items-center gap-2">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-divider">
              <span className={cn("block h-full rounded-full", TONE_BAR[scoreTone(col.comparison.score)])} style={{ width: `${pct}%` }} />
            </span>
            <span className="text-xs font-medium text-ink-3 tabular-nums">
              {col.comparison.same}/{col.comparison.counted} match
            </span>
          </span>
          <span className="text-xs text-dim">{col.sub}</span>
        </>
      ) : (
        <span className="text-xs text-dim">{col.sub}</span>
      )}
    </span>
  );
}

function StateLabel({ state }: { state: CompareState }) {
  const s = STATE[state];
  const Icon = s.icon;
  return (
    <span className={cn("flex items-center gap-1 text-[13px] font-medium", s.className, state === "na" && "font-normal")}>
      {Icon && <Icon className="size-3.5" />}
      {s.label}
    </span>
  );
}

/** ≤ 640px: swipe chips per site, then the fields for the chosen site. */
function PhoneView({
  columns,
  col,
  onPick,
  onlyDiff,
  setOnlyDiff,
  master,
  onSelect,
}: {
  columns: Column[];
  col: Column;
  onPick: (key: string) => void;
  onlyDiff: boolean;
  setOnlyDiff: (v: boolean) => void;
  master: CompareValues;
  onSelect: (field: CompareField) => void;
}) {
  const fields = COMPARE_FIELDS.filter((f) => !onlyDiff || !["same", "na"].includes(col.comparison.states[f.id]));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {columns.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onPick(c.key)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-control border px-3 py-2 text-sm",
              c.key === col.key ? "border-ink bg-surface font-semibold" : "border-line bg-subtle text-ink-3"
            )}
          >
            <SiteLogo mono={c.mono} bg={c.bg} fg={c.fg} size={20} />
            {c.name}
            <span className="text-xs text-dim">{c.listed && c.comparison.score !== null ? `${Math.round(c.comparison.score * 100)}%` : "—"}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 border-b border-line px-4 pb-3 text-sm text-ink-3">
        <Switch checked={onlyDiff} onCheckedChange={setOnlyDiff} />
        Only show differences
      </label>
      <div className="min-h-0 flex-1 overflow-auto">
        {fields.map((f) => {
          const state = col.comparison.states[f.id];
          return (
            <button
              key={f.id}
              type="button"
              disabled={state === "na"}
              onClick={() => onSelect(f.id)}
              className="flex w-full flex-col gap-1.5 border-b border-divider px-4 py-3 text-left"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{f.label}</span>
                <StateLabel state={state} />
              </span>
              {f.id !== "logo" && state !== "na" && (
                <>
                  <span className="line-clamp-2 text-[13px] text-ink-3">
                    <span className="text-dim">Yours </span>
                    {master[f.id] || "—"}
                  </span>
                  <span className="line-clamp-2 text-[13px] text-ink-3">
                    <span className="text-dim">{col.name} </span>
                    {col.values[f.id] || "—"}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The chosen cell: both texts with a word diff, Copy master, Open site, Mark as fixed. */
function Detail({
  layout,
  col,
  field,
  master,
  canEdit,
  onClose,
}: {
  layout: "desktop" | "tablet" | "phone";
  col: Column;
  field: CompareField;
  master: CompareValues;
  canEdit: boolean;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const queryClient = useQueryClient();
  const markFixed = useMutation(
    trpc.ranking.listing.markFixed.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.ranking.get.queryKey({ projectId }) });
        toast.success("Marked as fixed.");
        onClose();
      },
      onError: (e) => toast.error(e.message),
    })
  );
  const label = COMPARE_FIELDS.find((f) => f.id === field)!.label;
  const state = col.listed ? col.comparison.states[field] : "missing";
  const mine = field === "logo" ? (master.logo ? "Your logo" : "") : (master[field] ?? "");
  const theirs = field === "logo" ? (col.values.logo === "same" ? "Same logo" : col.values.logo ? "Another logo" : "") : (col.values[field] ?? "");
  const diff = wordDiff(mine, theirs);
  const sheet = layout !== "desktop";

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t border-line bg-surface px-5 py-4 sm:px-6",
        sheet && "absolute inset-x-0 bottom-0 z-30 max-h-[80%] overflow-auto rounded-t-[18px] shadow-[0_-8px_30px_rgb(0_0_0/0.18)]"
      )}
    >
      {sheet && <span className="mx-auto -mt-1 mb-1 h-1 w-10 rounded-full bg-line-strong" aria-hidden />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold">
          {col.name} · {label} <StateLabel state={state} />
        </span>
        <div className={cn("flex flex-wrap gap-2", layout === "phone" && "w-full")}>
          {mine && (
            <Button
              size="sm"
              icon={<Copy className="size-3.5" />}
              onClick={() => void navigator.clipboard.writeText(mine).then(() => toast.success("Copied."))}
            >
              Copy master text
            </Button>
          )}
          {col.url && (
            <ButtonAnchor size="sm" href={col.url} target="_blank" rel="noopener noreferrer" icon={<ExternalLink className="size-3.5" />}>
              Open on {col.name}
            </ButtonAnchor>
          )}
          {canEdit && col.listingId && state !== "same" && (
            <Button
              size="sm"
              variant="dark"
              icon={<Check className="size-3.5" />}
              disabled={markFixed.isPending}
              className={cn(layout === "phone" && "h-11 w-full")}
              onClick={() => markFixed.mutate({ projectId, id: col.listingId!, field })}
            >
              Mark as fixed
            </Button>
          )}
          {sheet && (
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
      <div className={cn("grid gap-3", layout === "desktop" && "grid-cols-2")}>
        <DiffBox title="Your details" count={mine.length} parts={diff.master} tone="add" />
        <DiffBox title={`On ${col.name} now`} count={theirs.length} parts={diff.site} tone="del" />
      </div>
      <p className="text-xs text-dim">
        Green = only in your details. Red = only on {col.name}.{" "}
        {col.listingId ? `Paste the master text on ${col.name}, then mark it fixed.` : "Fix it on Google; the next sync picks it up."}
      </p>
    </div>
  );
}

function DiffBox({ title, count, parts, tone }: { title: string; count: number; parts: { text: string; changed: boolean }[]; tone: "add" | "del" }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-card border border-line p-3">
      <span className="flex justify-between text-xs text-dim">
        <span>{title}</span>
        <span className="tabular-nums">{count} characters</span>
      </span>
      <p className="text-sm leading-relaxed text-ink">
        {parts.length === 0 || (parts.length === 1 && !parts[0]!.text) ? (
          <span className="text-faint">—</span>
        ) : (
          parts.map((p, i) =>
            p.changed ? (
              <mark
                key={i}
                className={cn(
                  "rounded-[3px] px-0.5",
                  tone === "add" ? "bg-diff-add text-diff-add-text" : "bg-diff-del text-diff-del-text line-through"
                )}
              >
                {p.text}
              </mark>
            ) : (
              <span key={i}>{p.text}</span>
            )
          )
        )}
      </p>
    </div>
  );
}
