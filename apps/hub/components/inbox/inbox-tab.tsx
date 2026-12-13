"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Plus, Search } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";

import { useTRPC } from "@workspace/trpc/client";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@workspace/ui/components/resizable";
import { cn } from "@workspace/ui/lib/utils";

import { DocsLink } from "@/components/ds/ui/docs-link";
import { Input } from "@/components/ds/ui/field";
import { EmptyState } from "@/components/ds/ui/misc";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { AddLeadDialog } from "./add-lead-dialog";
import { DetailsPane } from "./details-pane";
import { InboxTabs, NeedsReplyBadge } from "./inbox-shell";
import { PersonPane } from "./person-pane";
import { Avatar, relative, StatusBadge, type InboxItem } from "./shared";

// The Inbox tab: full width, full height, three panes that each scroll on
// their own. Left = people (contacts + visitor chats), middle = the person's
// timeline with the composer pinned, right = contact details. Under lg the
// details move into a sheet; under md one pane shows at a time.

const FILTERS = ["needs_reply", "new", "booked", "all", "spam"] as const;
type Filter = (typeof FILTERS)[number];

export function InboxTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [selected, setSelected] = useQueryState("c", parseAsString);
  const [filterParam, setFilterParam] = useQueryState("f", parseAsStringLiteral(FILTERS));
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const phone = useMediaQuery("(max-width: 767px)");
  // Under lg the details pane lives in a sheet (PersonPane opens it).
  const narrow = useMediaQuery("(max-width: 1023px)");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Default filter: Needs reply when there is any, else All (decided once, from the first load).
  const counts = useQuery(trpc.inbox.attention.queryOptions({ projectId }, { refetchInterval: 60_000, retry: false }));
  const filter: Filter = filterParam ?? (counts.data ? (counts.data.needsReply > 0 ? "needs_reply" : "all") : "all");

  const list = useQuery(
    trpc.inbox.list.queryOptions({ projectId, filter, search: debounced || undefined }, { refetchInterval: 5000, placeholderData: (prev) => prev })
  );
  const items = useMemo(() => list.data?.items ?? [], [list.data]);

  // Desktop opens the first person; phones show the list first.
  useEffect(() => {
    if (!selected && !phone && items.length && list.data) void setSelected(items[0]!.key);
  }, [selected, phone, items, list.data, setSelected]);

  const showList = !phone || !selected;
  const showPerson = !phone || !!selected;

  const listPane = (
    <section className="flex h-full min-h-0 flex-col" aria-label="People">
      <div className="flex flex-col gap-3 border-b border-divider p-4">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Inbox</h1>
          <NeedsReplyBadge count={counts.data?.needsReply ?? 0} compact />
          <div className="flex-1" />
          <button
            type="button"
            aria-label="Add lead"
            onClick={() => setAddOpen(true)}
            className="flex size-8 items-center justify-center rounded-control bg-coral text-on-coral hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2"
          >
            <Plus className="size-4" />
          </button>
        </div>
        <p className="-mt-1 text-[13px] text-dim">Leads and AI chats, in one place. <DocsLink path="client-hub/inbox" /></p>
        <InboxTabs compact className="md:hidden" />
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people, phone, message" className="h-[34px] pl-8" aria-label="Search people" />
        </label>
        <div role="tablist" aria-label="Filter" className="grid grid-cols-[auto_1fr_1fr_1fr] gap-0.5 rounded-[7px] bg-subtle p-[3px]">
          {(
            [
              ["needs_reply", "Needs reply"],
              ["new", "New"],
              ["booked", "Booked"],
              ["all", "All"],
            ] as const
          ).map(([id, label]) => {
            const on = filter === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => void setFilterParam(id)}
                className={cn(
                  "flex h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                  on ? "bg-surface font-medium text-ink shadow-tab" : "text-ink-3"
                )}
              >
                {label}
                {id === "needs_reply" && (counts.data?.needsReply ?? 0) > 0 && <span className="text-xs font-semibold text-danger">{counts.data!.needsReply}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="list" aria-busy={list.isPending || list.isPlaceholderData}>
        {list.isPending || list.isPlaceholderData ? (
          // A new filter or search: skeleton rows until its own data lands (the 5 s
          // poll of the same filter is not placeholder data and swaps in silently).
          <RowSkeletons />
        ) : list.isError ? (
          <div className="px-4 py-10 text-center text-[13px] text-dim">{handleCmsError(list.error, "Couldn't load the Inbox.")}</div>
        ) : !items.length ? (
          <div className="px-4 py-6">
            <EmptyState
              icon={<Search className="size-5" />}
              title={filter === "needs_reply" ? "Nobody is waiting" : filter === "spam" ? "No spam hidden" : "No one here yet"}
              text={filter === "needs_reply" ? "Everyone has been answered. New chats and form leads land here." : "Website chats and form leads show up here as they come in."}
            />
          </div>
        ) : (
          items.map((it) => <InboxRow key={it.key} item={it} selected={it.key === selected} onSelect={() => void setSelected(it.key)} />)
        )}
      </div>
      {(list.data?.counts.spam ?? 0) > 0 && (
        <button
          type="button"
          onClick={() => void setFilterParam(filter === "spam" ? "all" : "spam")}
          className="flex h-11 shrink-0 items-center gap-2 border-t border-divider bg-sidebar px-4 text-left text-[13px] text-dim hover:text-ink"
        >
          <Ban className="size-3.5" />
          {filter === "spam" ? "Back to your inbox" : `${list.data!.counts.spam} likely spam hidden · Review`}
        </button>
      )}
    </section>
  );

  const person = selected ? (
    <PersonPane key={selected} personKey={selected} onBack={phone ? () => void setSelected(null) : undefined} onNavigate={(k) => void setSelected(k)} />
  ) : (
    <section className="flex h-full min-h-0 items-center justify-center p-8 text-[13px] text-dim">{items.length ? "Pick someone on the left." : ""}</section>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface">
      {phone ? (
        <div className="flex min-h-0 flex-1 flex-col">{selected ? person : listPane}</div>
      ) : (
        // Three panes with draggable dividers; widths are remembered per browser.
        <ResizablePanelGroup direction="horizontal" autoSaveId={narrow ? "inbox-panes-2" : "inbox-panes-3"} className="min-h-0 flex-1">
          <ResizablePanel defaultSize={narrow ? 36 : 25} minSize={18} maxSize={45} className="flex min-h-0 flex-col">
            {listPane}
          </ResizablePanel>
          <PaneHandle />
          <ResizablePanel defaultSize={narrow ? 64 : 52} minSize={30} className="flex min-h-0 flex-col">
            {person}
          </ResizablePanel>
          {!narrow && selected && (
            <>
              <PaneHandle />
              <ResizablePanel defaultSize={23} minSize={16} maxSize={36} className="flex min-h-0 flex-col">
                <DetailsPane personKey={selected} onNavigate={(k) => void setSelected(k)} className="h-full border-l-0" />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      )}
      <AddLeadDialog open={addOpen} onOpenChange={setAddOpen} onDone={(key) => void setSelected(key)} />
    </div>
  );
}

/** 1px divider that widens to a coral bar while dragging; the hit area is 8px. */
function PaneHandle() {
  return <ResizableHandle className="w-px bg-divider after:w-2 hover:bg-coral/60 data-[resize-handle-active]:bg-coral data-[resize-handle-state=drag]:bg-coral" />;
}

function RowSkeletons() {
  return (
    <div aria-label="Loading people" className="flex flex-col">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 border-b border-divider px-4 py-3.5">
          <span className="size-9 shrink-0 animate-pulse rounded-full bg-subtle" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
            <span className="flex justify-between">
              <span className="h-3.5 w-[40%] animate-pulse rounded bg-subtle" />
              <span className="h-3 w-8 animate-pulse rounded bg-subtle" />
            </span>
            <span className="h-3 w-[85%] animate-pulse rounded bg-subtle" />
            <span className="mt-0.5 h-[22px] w-20 animate-pulse rounded bg-subtle" />
          </span>
        </div>
      ))}
    </div>
  );
}

function InboxRow({ item, selected, onSelect }: { item: InboxItem; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="listitem"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn("flex w-full items-start gap-3 border-b border-divider px-4 py-3.5 text-left hover:bg-sidebar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral", selected && "bg-subtle hover:bg-subtle")}
    >
      <Avatar name={item.name} source={item.source} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-semibold">{item.name ?? "Website visitor"}</span>
          <span className="shrink-0 text-xs text-faint">{relative(item.at)}</span>
        </span>
        <span className="line-clamp-1 text-[13px] text-dim">{item.preview || "No messages yet"}</span>
        <span className="mt-0.5 flex items-center gap-2">
          <StatusBadge status={item.status} />
          {item.chatStatus === "human" && item.status !== "needs_reply" && <span className="text-[11px] text-dim">You are in the chat</span>}
        </span>
      </span>
    </button>
  );
}
