"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, ChevronDown, Download, Kanban, List, Plus, Search } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";

import type { AgencyLeadStatus } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@workspace/ui/components/dropdown-menu";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { Input, Select } from "@/components/ds/ui/field";
import { EmptyState } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { AddLeadDialog } from "./add-lead-dialog";
import { InboxBar, InboxBody } from "./inbox-shell";
import { ago, formatMoney, SourceIcon, STAGES, stageLabel } from "./shared";
import { MarkWonDialog } from "./stage-dialogs";

// Contacts tab: every contact as a board (drag between stages) or a list
// (sort, bulk select, export). A card or row opens the person in the Inbox.

type Contact = RouterOutputs["inbox"]["contacts"][number];
const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "0", label: "All time" },
] as const;
const LANE_HINT: Record<string, string> = {
  contacted: "Drag here after you call or text them.",
  qualified: "Move people here when they book.",
  won: "Add the job value when you win it.",
  lost: "Didn't work out. Keep for follow-up.",
};

export function ContactsTab() {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [view, setView] = useQueryState("view", parseAsStringLiteral(["board", "list"] as const).withDefault("board"));
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<"all" | "chat" | "form" | "manual">("all");
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("30");
  const [spam, setSpam] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [won, setWon] = useState<Contact | null>(null);
  const days = Number(range) || undefined;
  const q = useQuery(trpc.inbox.contacts.queryOptions({ projectId, search: search.trim() || undefined, source, days, spam }, { placeholderData: (p) => p, refetchInterval: 15_000 }));
  const spamCount = useQuery(trpc.inbox.list.queryOptions({ projectId, filter: "spam", limit: 1 }, { staleTime: 30_000 }));
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
  const update = useMutation(trpc.inbox.update.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't move the contact.")) }));

  const move = (c: Contact, status: AgencyLeadStatus) => {
    if (c.status === status) return;
    if (status === "won" && c.valueCents == null) return setWon(c);
    update.mutate({ projectId, leadId: c.id, status });
  };
  const open = (c: Contact) => router.push(`/inbox?c=${c.key}`);

  const exportCsv = async () => {
    try {
      const r = await queryClient.fetchQuery(trpc.inbox.export.queryOptions({ projectId }));
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${r.count} contacts.`);
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't export."));
    }
  };

  return (
    <>
      <InboxBar
        actions={
          <>
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={exportCsv} className="max-sm:hidden">Export</Button>
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setAddOpen(true)}>Add lead</Button>
          </>
        }
      />
      <InboxBody>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabs
            label="View"
            value={view}
            onChange={(id) => void setView(id as "board" | "list")}
            items={[
              { id: "board", label: "Board" },
              { id: "list", label: "List" },
            ]}
          />
          <label className="relative block w-[260px] max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts" className="pl-8" aria-label="Search contacts" />
          </label>
          <Select value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Source" className="w-auto">
            <option value="all">Source: All</option>
            <option value="chat">Source: AI chat</option>
            <option value="form">Source: Website forms</option>
            <option value="manual">Source: Added by hand</option>
          </Select>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button trailingIcon={<ChevronDown className="size-3.5" />}>{RANGES.find((r) => r.value === range)?.label}</Button>} />
            <DropdownMenuContent align="start">
              {RANGES.map((r) => (
                <DropdownMenuItem key={r.value} onClick={() => setRange(r.value)}>{r.label}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="flex-1" />
          {(spam || (spamCount.data?.counts.spam ?? 0) > 0) && (
            <button type="button" onClick={() => setSpam((s) => !s)} className="inline-flex items-center gap-1.5 text-[13px] text-dim hover:text-ink">
              <Ban className="size-3.5" /> {spam ? "Back to contacts" : `${spamCount.data?.counts.spam} likely spam hidden · Review`}
            </button>
          )}
        </div>

        {q.isPending ? (
          <p className="py-10 text-center text-[13px] text-dim">Loading…</p>
        ) : q.isError ? (
          <p className="py-10 text-center text-[13px] text-dim">{handleCmsError(q.error, "Couldn't load contacts.")}</p>
        ) : spam ? (
          <SpamList rows={rows} onRestore={(c) => update.mutate({ projectId, leadId: c.id, status: "new" })} />
        ) : view === "board" ? (
          <Board rows={rows} onMove={move} onOpen={open} />
        ) : (
          <ContactList rows={rows} onOpen={open} />
        )}
      </InboxBody>
      <AddLeadDialog open={addOpen} onOpenChange={setAddOpen} onDone={(key) => router.push(`/inbox?c=${key}`)} />
      {won && <MarkWonDialog lead={{ id: won.id, valueCents: won.valueCents, currency: won.currency }} onClose={() => setWon(null)} />}
    </>
  );
}

function Board({ rows, onMove, onOpen }: { rows: Contact[]; onMove: (c: Contact, status: AgencyLeadStatus) => void; onOpen: (c: Contact) => void }) {
  const [over, setOver] = useState<string | null>(null);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-7 sm:px-7">
      <div className="grid min-w-[1100px] grid-cols-5 gap-4 p-1">
        {STAGES.map((s) => {
          const cards = rows.filter((r) => r.status === s.value);
          const total = s.value === "won" ? cards.reduce((n, c) => n + (c.valueCents ?? 0), 0) : null;
          return (
            <section
              key={s.value}
              aria-label={s.label}
              onDragOver={(e) => { e.preventDefault(); setOver(s.value); }}
              onDragLeave={() => setOver((o) => (o === s.value ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const c = byId.get(Number(e.dataTransfer.getData("text/plain")));
                if (c) onMove(c, s.value);
              }}
              className={cn("flex min-h-[420px] flex-col gap-2 rounded-[10px] bg-subtle p-2.5 transition-colors", over === s.value && "ring-2 ring-coral")}
            >
              <div className="flex items-baseline justify-between px-1 pb-1 pt-0.5">
                <span className="text-sm font-semibold">
                  {s.label} <span className="ml-1 font-normal text-dim">{cards.length}</span>
                </span>
                {total !== null && <span className="text-xs text-dim">{formatMoney(total)}</span>}
              </div>
              {cards.map((c) => (
                <article
                  key={c.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", String(c.id))}
                  onClick={() => onOpen(c)}
                  className="flex cursor-pointer flex-col gap-1.5 rounded-[8px] border border-line bg-surface p-3 hover:border-line-hover"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold">{c.name ?? c.email ?? c.phone ?? "Contact"}</span>
                    <SourceIcon source={c.source} className="mt-1 size-3.5 shrink-0 text-ink-3" />
                  </div>
                  <span className="line-clamp-2 text-[13px] text-dim">{c.preview}</span>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-xs text-faint">{ago(c.lastActivityAt)}</span>
                    {c.needsReply ? (
                      <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger">Needs reply</span>
                    ) : c.notContacted ? (
                      <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-ink-3">Not contacted</span>
                    ) : c.status === "won" && c.valueCents != null ? (
                      <span className="text-xs font-medium text-success-text">{formatMoney(c.valueCents, c.currency)}</span>
                    ) : null}
                  </div>
                </article>
              ))}
              {!cards.length && LANE_HINT[s.value] && (
                <div className="flex min-h-[72px] items-center justify-center rounded-[8px] border border-dashed border-line-strong px-4 text-center text-[13px] text-dim">{LANE_HINT[s.value]}</div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ContactList({ rows, onOpen }: { rows: Contact[]; onOpen: (c: Contact) => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [sort, setSort] = useState<"activity" | "name" | "created" | "value">("activity");
  const bulk = useMutation(
    trpc.inbox.bulk.mutationOptions({
      onSuccess: (r) => {
        toast.success(r.skipped ? `${r.changed} updated, ${r.skipped} skipped (won needs a value).` : `${r.changed} updated.`);
        setPicked(new Set());
        void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't update.")),
    })
  );
  const sorted = useMemo(() => {
    const r = [...rows];
    if (sort === "name") r.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    else if (sort === "created") r.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (sort === "value") r.sort((a, b) => (b.valueCents ?? -1) - (a.valueCents ?? -1));
    return r;
  }, [rows, sort]);
  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const all = sorted.length > 0 && sorted.every((r) => picked.has(r.id));
  const header = (label: string, key: typeof sort) => (
    <button type="button" onClick={() => setSort(key)} className={cn("text-left hover:text-ink", sort === key && "text-ink")}>
      {label}
      {sort === key ? " ↓" : ""}
    </button>
  );
  const columns: Column<Contact>[] = [
    {
      key: "pick",
      header: <input type="checkbox" aria-label="Select all" checked={all} onChange={() => setPicked(all ? new Set() : new Set(sorted.map((r) => r.id)))} className="size-4 accent-coral" />,
      width: "36px",
      cell: (c) => <input type="checkbox" aria-label={`Select ${c.name ?? "contact"}`} checked={picked.has(c.id)} onChange={() => toggle(c.id)} onClick={(e) => e.stopPropagation()} className="size-4 accent-coral" />,
    },
    {
      key: "name",
      header: header("Name", "name"),
      width: "minmax(200px, 2fr)",
      cell: (c) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{c.name ?? c.email ?? c.phone ?? "Contact"}</span>
          <span className="line-clamp-1 text-xs text-dim">{c.preview}</span>
        </span>
      ),
    },
    { key: "phone", header: "Phone", width: "minmax(130px, 1fr)", cell: (c) => <span className="text-[13px]">{c.phone ?? "—"}</span> },
    { key: "source", header: "Source", width: "minmax(130px, 1fr)", cell: (c) => <span className="inline-flex items-center gap-1.5 text-[13px]"><SourceIcon source={c.source} className="size-3.5 text-ink-3" /> {c.source === "chat" ? "AI chat" : c.source === "manual" ? "By hand" : "Website form"}</span> },
    {
      key: "stage",
      header: "Stage",
      width: "minmax(110px, 1fr)",
      cell: (c) => (
        <span className="flex items-center gap-2">
          <span className="text-[13px]">{stageLabel(c.status)}</span>
          {c.needsReply && <span className="rounded bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger">Needs reply</span>}
        </span>
      ),
    },
    { key: "value", header: header("Value", "value"), width: "minmax(90px, 0.7fr)", cell: (c) => <span className="text-[13px]">{c.valueCents == null ? "—" : formatMoney(c.valueCents, c.currency)}</span> },
    { key: "activity", header: header("Last activity", "activity"), width: "minmax(110px, 0.8fr)", align: "end", cell: (c) => <span className="text-[13px] text-dim">{ago(c.lastActivityAt)}</span> },
  ];
  return (
    <div className="flex flex-col gap-3">
      {picked.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[8px] border border-line bg-sidebar px-4 py-2.5 text-[13px]">
          <span className="font-medium">{picked.size} selected</span>
          <Select
            aria-label="Change stage"
            value=""
            onChange={(e) => e.target.value && bulk.mutate({ projectId, leadIds: [...picked], status: e.target.value as AgencyLeadStatus })}
            className="h-8 w-auto text-[13px]"
          >
            <option value="">Change stage…</option>
            {STAGES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" className="text-dim hover:text-danger" onClick={() => bulk.mutate({ projectId, leadIds: [...picked], status: "spam" })} disabled={bulk.isPending}>
            Mark spam
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>Clear</Button>
        </div>
      )}
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <DataTable
          columns={columns}
          rows={sorted}
          rowKey={(c) => String(c.id)}
          onRowClick={onOpen}
          minWidth={820}
          empty={<EmptyState icon={<List className="size-5" />} title="No contacts yet" text="Chats and form leads become contacts as they come in." />}
        />
      </div>
    </div>
  );
}

function SpamList({ rows, onRestore }: { rows: Contact[]; onRestore: (c: Contact) => void }) {
  if (!rows.length) return <EmptyState icon={<Ban className="size-5" />} title="No spam hidden" text="Sales pitches to your business land here, out of the way." />;
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface">
      {rows.map((c) => (
        <div key={c.id} className="flex items-center gap-4 border-b border-divider px-5 py-3.5 last:border-b-0">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{c.name ?? c.email ?? c.phone ?? "Unknown"}</span>
            <span className="line-clamp-1 text-xs text-dim">{c.preview}</span>
            {c.spamReason && <span className="text-xs text-faint">{c.spamReason}</span>}
          </span>
          <span className="text-xs text-faint">{ago(c.createdAt)}</span>
          <Button size="sm" onClick={() => onRestore(c)}>Not spam</Button>
        </div>
      ))}
    </div>
  );
}

export { Kanban };
