"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, PencilLine, Star } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import { GoogleLogo } from "@/components/ds/brand-logos";
import { Button, ButtonAnchor } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Textarea } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";

import { Listings } from "./listings";
import { Ring, StepBox, ago, shortDate, type RankingData, type RankingSectionData, type RankingStepData } from "./shared";

const JAVABLY_URL = "https://www.javably.com/";

/** Left column: one button per section with its ring and n/t, then the legend. */
export function SectionsNav({
  sections,
  active,
  onPick,
}: {
  sections: RankingSectionData[];
  active: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav aria-label="Sections" className="flex w-full shrink-0 flex-col gap-1 md:w-[272px]">
      <span className="px-3 pb-1 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Sections</span>
      <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] md:flex-col [&::-webkit-scrollbar]:hidden">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.id)}
            aria-current={s.id === active ? "true" : undefined}
            className={cn(
              "flex h-12 shrink-0 items-center gap-3 rounded-card px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral max-md:h-10",
              s.id === active ? "bg-selected font-semibold text-ink" : "text-ink-2 hover:bg-hover"
            )}
          >
            <Ring done={s.done} total={s.total} />
            <span className="flex-1 whitespace-nowrap">{s.short}</span>
            <span className="text-[13px] font-normal text-dim tabular-nums">
              {s.done}/{s.total}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-2.5 rounded-card bg-subtle p-3.5 max-md:hidden">
        <span className="text-[11px] font-semibold tracking-[0.08em] text-dim uppercase">How to read this</span>
        <Legend box={<span className="size-5 rounded-[5px] border-[1.5px] border-ring-idle bg-surface" />}>You tick it when it&apos;s done</Legend>
        <Legend
          box={
            <span className="flex size-5 items-center justify-center rounded-[5px] bg-coral text-on-coral">
              <svg viewBox="0 0 24 24" className="size-[13px]" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
          }
        >
          Done
        </Legend>
        <Legend
          box={
            <span className="flex size-5 items-center justify-center rounded-[5px] bg-google-tint">
              <GoogleLogo className="size-3" />
            </span>
          }
        >
          Google checks it for you
        </Legend>
      </div>
    </nav>
  );
}

function Legend({ box, children }: { box: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 text-[13px] text-ink-3">
      {box}
      {children}
    </span>
  );
}

type Filter = "all" | "todo" | "done";

/** Right column: the chosen section's steps, To do first then Done, one row open at a time. */
export function TaskCard({
  section,
  data,
  canEdit,
  onToggle,
  onSaveNote,
  savingNote,
  onCompare,
}: {
  section: RankingSectionData;
  data: RankingData;
  canEdit: boolean;
  onToggle: (step: RankingStepData) => void;
  onSaveNote: (stepId: string, note: string, done: () => void) => void;
  savingNote: boolean;
  onCompare: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const todo = section.steps.filter((s) => !s.done);
  const done = section.steps.filter((s) => s.done);
  const groups =
    filter === "all"
      ? [
          { label: "To do", items: todo },
          { label: "Done", items: done },
        ]
      : [{ label: null, items: filter === "todo" ? todo : done }];

  return (
    <Card className="min-w-0 flex-1 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-divider px-5 py-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
            {section.title}
            {section.repeatsMonthly && (
              <span className="rounded bg-badge-neutral px-2 py-0.5 text-xs font-medium text-ink-3">Resets on the 1st</span>
            )}
          </h2>
          <p className="text-[13px] text-dim">
            {section.repeatsMonthly ? `${new Date().toLocaleDateString("en-US", { month: "long" })} · ` : ""}
            {section.sub}
          </p>
        </div>
        <SegmentedTabs
          label="Filter steps"
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
          items={[
            { id: "all", label: "All", count: section.steps.length },
            { id: "todo", label: "To do", count: todo.length },
            { id: "done", label: "Done", count: done.length },
          ]}
        />
      </div>

      {section.hasReviewsStrip && <ReviewsStrip google={data.google} />}

      {groups.map((g, gi) => (
        <div key={gi}>
          {g.label && (
            <div className="px-5 pt-4 pb-2 text-[11px] font-semibold tracking-[0.08em] text-dim uppercase">
              {g.label} · {g.items.length}
            </div>
          )}
          {g.items.length === 0 && !g.label && (
            <p className="px-5 py-8 text-center text-sm text-dim">
              {filter === "todo" ? "Nothing left to do here." : "Nothing done yet."}
            </p>
          )}
          {g.items.map((step) => (
            <StepRow
              key={step.id}
              step={step}
              canEdit={canEdit}
              open={open === step.id}
              onOpen={() => setOpen((o) => (o === step.id ? null : step.id))}
              onToggle={() => onToggle(step)}
              onSaveNote={onSaveNote}
              savingNote={savingNote}
              google={data.google}
            />
          ))}
        </div>
      ))}

      {section.hasListings && <Listings data={data} canEdit={canEdit} onCompare={onCompare} />}
    </Card>
  );
}

function statusOf(step: RankingStepData): { text: string; className: string } {
  switch (step.status) {
    case "todo":
      return { text: "To do", className: "text-coral-text" };
    case "done":
      return { text: `Done ${shortDate(step.doneAt)}`.trim(), className: "text-faint" };
    case "google-done":
      return { text: "Google ✓", className: "text-faint" };
    case "google-waiting":
      return { text: "Waiting on Google", className: "text-warning-text" };
    case "google-unknown":
      return { text: "Not checked yet", className: "text-faint" };
    case "google-disconnected":
      return { text: "Connect Google to check this", className: "text-faint" };
  }
}

function StepRow({
  step,
  canEdit,
  open,
  onOpen,
  onToggle,
  onSaveNote,
  savingNote,
  google,
}: {
  step: RankingStepData;
  canEdit: boolean;
  open: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onSaveNote: (stepId: string, note: string, done: () => void) => void;
  savingNote: boolean;
  google: RankingData["google"];
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(step.note ?? "");
  const status = statusOf(step);
  const greyed = step.status === "google-disconnected";
  const note = step.note ?? (step.source === "google" ? step.googleNote : null);

  return (
    <div className="border-t border-divider">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        className="flex min-h-[52px] cursor-pointer items-center gap-4 px-5 py-2 hover:bg-sidebar focus-visible:bg-sidebar focus-visible:outline-none"
      >
        <StepBox step={step} canEdit={canEdit} onToggle={onToggle} />
        <span className={cn("min-w-0 flex-1 text-sm font-medium", step.done || greyed ? "text-faint" : "text-ink")}>{step.title}</span>
        {step.note && <PencilLine className="size-4 shrink-0 text-faint" aria-label="Has a note" />}
        <span className={cn("min-w-[92px] text-right text-[13px] max-sm:hidden", status.className)}>{status.text}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-faint transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </div>
      {open && (
        <div className="flex flex-col gap-3 pr-5 pb-4 pl-[56px] text-[13px]">
          <span className={cn("sm:hidden", status.className)}>{status.text}</span>
          {step.why && <p className="text-dim">{step.why}</p>}
          {step.source === "google" &&
            (google.connected ? (
              <p className="text-faint">Checked automatically from your Google profile · synced {ago(google.syncedAt)}</p>
            ) : (
              <p className="text-faint">Connect Google to check this.</p>
            ))}
          {editing ? (
            <div className="flex flex-col gap-2">
              <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} autoFocus maxLength={1000} placeholder="What happened, what's next" />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="dark"
                  disabled={savingNote}
                  onClick={() => onSaveNote(step.id, draft, () => setEditing(false))}
                >
                  Save note
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              {note && <p className="rounded-card bg-subtle px-3 py-2.5 whitespace-pre-wrap text-ink-3">{note}</p>}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(step.note ?? "");
                    setEditing(true);
                  }}
                  className="w-fit font-medium text-coral-text hover:underline"
                >
                  {step.note ? "Edit note" : "Add note"}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Reviews section: rating, count, waiting pill and the hand-off to Javably (no replies in the hub). */
function ReviewsStrip({ google }: { google: RankingData["google"] }) {
  const reviews = google.connected ? google.reviews : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider bg-sidebar px-5 py-3">
      {reviews ? (
        <span className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
          <span className="flex items-center gap-1 font-semibold text-ink">
            {reviews.rating?.toFixed(1) ?? "—"}
            <Star className="size-3.5 fill-warning text-warning" aria-label="stars" />
          </span>
          · {reviews.total} review{reviews.total === 1 ? "" : "s"}
          {reviews.waiting > 0 && (
            <span className="rounded bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-text">
              {reviews.waiting} waiting for a reply
            </span>
          )}
        </span>
      ) : (
        <span className="text-[13px] text-dim">
          {google.connected
            ? "Reviews show here after the next Google sync."
            : "Connect Google to see your rating, new reviews and the ones waiting for a reply."}
        </span>
      )}
      <ButtonAnchor size="sm" href={JAVABLY_URL} target="_blank" rel="noopener noreferrer" trailingIcon={<ArrowUpRight className="size-3.5" />}>
        Reply in Javably
      </ButtonAnchor>
    </div>
  );
}
