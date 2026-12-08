"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { differenceInMinutes, format, parseISO } from "date-fns";
import { ArrowUpRight, ChevronLeft, Clock, Eye, EyeOff, Loader2, MapPin, RefreshCw, Search, Send, Sparkles, Star } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Toggle } from "@/components/ai-chat/toggle";
import { Badge } from "@/components/ds/ui/badge";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ds/ui/button";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Input, Select, Textarea } from "@/components/ds/ui/field";
import { EmptyState } from "@/components/ds/ui/misc";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectId } from "@/hooks/use-repo";

import { ReviewAvatar, Stars, useInvalidateGoogle, type GoogleData, type ReviewItem } from "./shared";

const FILTERS = ["needs_ok", "not_replied", "replied", "all"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  needs_ok: "Needs OK",
  not_replied: "Unreplied",
  replied: "Replied",
  all: "All",
};
const STARS = ["all", "5", "low"] as const;
type StarsFilter = (typeof STARS)[number];

const shortDate = (iso: string) => format(parseISO(iso), "MMM d");

/** Reviews tab: stats strip + list | open review (each pane scrolls on its own). */
export function ReviewsTab({ data }: { data: GoogleData }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const connected = !!data.connection;
  const narrow = useMediaQuery("(max-width: 1023px)");
  const [selected, setSelected] = useQueryState("r", parseAsString);
  const [filterParam, setFilter] = useQueryState("f", parseAsStringLiteral(FILTERS));
  const filter: Filter = connected ? (filterParam ?? (data.stats.waiting > 0 ? "needs_ok" : "all")) : "all";
  const [starsParam, setStars] = useQueryState("s", parseAsStringLiteral(STARS));
  const stars: StarsFilter = starsParam ?? "all";
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const list = useInfiniteQuery(
    trpc.google.list.infiniteQueryOptions(
      { projectId, filter, stars, q },
      { getNextPageParam: (page) => page.nextCursor ?? undefined, placeholderData: (prev) => prev }
    )
  );
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const current = items.find((i) => i.id === selected) ?? null;

  // Desktop opens the first review; phones start on the list.
  useEffect(() => {
    if (!narrow && !current && items[0] && !list.isPlaceholderData) void setSelected(items[0].id);
  }, [narrow, current, items, list.isPlaceholderData, setSelected]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if ((e.target as HTMLElement).closest("input, textarea")) return;
    e.preventDefault();
    const at = items.findIndex((i) => i.id === selected);
    const next = items[Math.min(items.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      void setSelected(next.id);
      document.getElementById(`review-${next.id}`)?.scrollIntoView({ block: "nearest" });
    }
  };


  const listPane = (
    <div className="flex min-h-0 flex-col lg:w-[360px] lg:shrink-0 lg:border-r lg:border-line">
      <div className="flex flex-col gap-2.5 border-b border-line p-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reviews"
              aria-label="Search reviews"
              className="h-[34px] pl-8"
            />
          </div>
          <Select
            value={stars}
            onChange={(e) => void setStars(e.target.value as StarsFilter)}
            aria-label="Stars"
            className="h-[34px] w-[104px] text-[13px]"
          >
            <option value="all">All stars</option>
            <option value="5">5 stars</option>
            <option value="low">1–4 stars</option>
          </Select>
        </div>
        {connected && (
          <div role="tablist" aria-label="Filter reviews" className="grid grid-cols-[auto_1fr_1fr_1fr] gap-0.5 rounded-[7px] bg-subtle p-[3px]">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => void setFilter(f)}
                className={cn(
                  "flex h-[30px] items-center justify-center gap-1.5 rounded-[5px] px-2.5 text-[13px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                  filter === f ? "bg-surface font-medium text-ink shadow-tab" : "text-ink-3 hover:text-ink"
                )}
              >
                {FILTER_LABEL[f]}
                {f === "needs_ok" && data.stats.waiting > 0 && (
                  <span className="text-xs font-semibold text-coral-deep">{data.stats.waiting}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <div tabIndex={0} onKeyDown={onKey} aria-label="Reviews" className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-none">
        {/* A new tab, star filter or search shows the skeleton, not the last list. */}
        {list.isPending || list.isPlaceholderData ? (
          <div className="flex flex-col gap-3 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 rounded-inner" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Star className="size-5" />}
            title={data.stats.saved === 0 ? "No reviews yet" : "Nothing here"}
            text={
              data.stats.saved === 0
                ? "Your reviews will show up here after the first sync."
                : filter === "needs_ok"
                  ? "You're all caught up."
                  : "No reviews match."
            }
          />
        ) : (
          <ul>
            {items.map((item) => (
              <ReviewRow key={item.id} item={item} active={item.id === selected} onOpen={() => void setSelected(item.id)} />
            ))}
            {list.hasNextPage && (
              <li className="p-4">
                <Button size="sm" className="w-full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {list.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StatsStrip data={data} />
      {!connected && <ConnectBanner />}
      <div className="flex min-h-0 flex-1">
        {narrow ? (
          current ? (
            <ReviewDetail key={current.id} item={current} data={data} onBack={() => void setSelected(null)} />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">{listPane}</div>
          )
        ) : (
          <>
            {listPane}
            {current ? (
              <ReviewDetail key={current.id} item={current} data={data} />
            ) : (
              <div className="flex-1" />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StatsStrip({ data }: { data: GoogleData }) {
  const listing = data.connection ?? data.apify;
  const s = data.stats;
  const connected = !!data.connection;
  const cells = [
    { label: "Google rating", value: listing?.rating != null ? listing.rating.toFixed(1) : "—", sub: "out of 5" },
    { label: "Reviews on Google", value: listing?.total != null ? String(listing.total) : "—" },
    ...(connected
      ? [
          { label: "Waiting for you", value: s.waiting ? String(s.waiting) : "—", sub: s.waiting ? "Draft ready" : "Nothing to approve", accent: s.waiting > 0 },
          { label: "Replied", value: s.replied ? String(s.replied) : "—", sub: s.replied ? undefined : "No replies yet" },
        ]
      : []),
    { label: "On your website", value: String(s.onWebsite), sub: `of ${s.savedWithText} saved` },
  ];
  return (
    <section className="grid shrink-0 grid-cols-2 gap-px border-b border-line bg-divider sm:grid-cols-3 lg:grid-cols-5">
      {cells.map((c) => (
        <div key={c.label} className="flex flex-col gap-0.5 bg-surface px-4 py-3.5 sm:px-7">
          <span className="text-xs font-medium text-dim">{c.label}</span>
          <span
            className={cn(
              "text-[22px] font-semibold tracking-[-0.01em]",
              c.value === "—" && "text-faint",
              "accent" in c && c.accent && "text-coral-deep"
            )}
          >
            {c.value}
          </span>
          {c.sub && <span className="text-xs text-dim">{c.sub}</span>}
        </div>
      ))}
    </section>
  );
}

function ConnectBanner() {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-next-row px-4 py-3 sm:px-7">
      <MapPin className="size-4 shrink-0 text-coral-deep" aria-hidden />
      <p className="min-w-0 flex-1 text-[13px] text-ink-3">
        <span className="font-semibold text-ink">Connect your Google Business Profile</span> to reply to reviews with AI
        and get every review, not just the newest.
      </p>
      <ButtonLink href="/google/connect" size="sm" variant="primary">
        Connect Google
      </ButtonLink>
    </div>
  );
}

function ReplyTag({ item }: { item: ReviewItem }) {
  if (!item.canReply) return null;
  if (item.status === "replied") return <Badge tone="success">Replied</Badge>;
  if (item.status === "draft" || item.status === "scheduled") return <Badge tone="amber">Draft ready</Badge>;
  return <Badge tone="neutral">Not replied</Badge>;
}

function ReviewRow({ item, active, onOpen }: { item: ReviewItem; active: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        id={`review-${item.id}`}
        type="button"
        onClick={onOpen}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex w-full gap-2.5 border-b border-divider px-4 py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral",
          active ? "bg-subtle" : "hover:bg-canvas"
        )}
      >
        <ReviewAvatar name={item.author} photo={item.photo} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-ink">{item.author}</span>
            <span className="shrink-0 text-xs text-dim">{shortDate(item.publishedAt)}</span>
          </span>
          <Stars rating={item.rating} />
          {item.text && <span className="line-clamp-2 text-[13px] leading-snug text-ink-3">{item.text}</span>}
          <span className="mt-0.5 flex flex-wrap gap-1.5">
            <ReplyTag item={item} />
            {item.onWebsite ? (
              <Badge tone="success" icon={<Eye className="size-3" />}>
                On website
              </Badge>
            ) : item.showOnSite === false ? (
              <Badge tone="neutral" icon={<EyeOff className="size-3" />}>
                Hidden
              </Badge>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

function ReviewDetail({ item, data, onBack }: { item: ReviewItem; data: GoogleData; onBack?: () => void }) {
  const listing = data.connection ?? data.apify;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="flex max-w-[860px] flex-col gap-5 px-4 py-5 sm:px-8 sm:py-6">
        {onBack && (
          <button type="button" onClick={onBack} className="flex items-center gap-1 self-start text-sm text-coral-text">
            <ChevronLeft className="size-4" aria-hidden /> Reviews
          </button>
        )}
        <div className="flex items-start gap-3">
          <ReviewAvatar name={item.author} photo={item.photo} size={40} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-base font-semibold text-ink">{item.author}</span>
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-dim">
              <Stars rating={item.rating} size="md" />
              {format(parseISO(item.publishedAt), "MMM d, yyyy")} · Google
            </span>
          </div>
          {listing?.mapsUri && (
            <ButtonAnchor size="sm" href={listing.mapsUri} target="_blank" rel="noreferrer" icon={<ArrowUpRight className="size-3.5" />}>
              View on Google
            </ButtonAnchor>
          )}
        </div>
        <p className="text-[15px] leading-[1.65] whitespace-pre-wrap text-ink">
          {item.text ?? <span className="text-dim">No written review, just the rating.</span>}
        </p>
        {item.canReply ? (
          <ReplyBox item={item} data={data} />
        ) : (
          item.reply && (
            <div className="rounded-card border border-line bg-canvas p-4">
              <span className="text-[13px] font-semibold text-ink">Your reply</span>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink">{item.reply}</p>
            </div>
          )
        )}
        <WebsiteRow item={item} data={data} />
      </div>
    </div>
  );
}

function ReplyBox({ item, data }: { item: ReviewItem; data: GoogleData }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const replied = item.status === "replied";
  const [editing, setEditing] = useState(!replied);
  const [text, setText] = useState(replied ? (item.reply ?? "") : (item.draft ?? ""));
  const saved = useRef(item.draft ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const onError = (error: { message: string }) => toast.error(error.message);

  const saveDraft = useMutation(trpc.google.saveDraft.mutationOptions({ onSuccess: () => void invalidate(), onError }));
  const post = useMutation(
    trpc.google.post.mutationOptions({
      onSuccess: () => {
        toast.success("Reply posted on Google");
        setEditing(false);
        void invalidate();
      },
      onError,
    })
  );
  const draft = useMutation(
    trpc.google.draft.mutationOptions({
      onSuccess: (res) => {
        setText(res.draft);
        saved.current = res.draft;
        void invalidate();
      },
      onError,
    })
  );
  const skip = useMutation(trpc.google.skip.mutationOptions({ onSuccess: () => void invalidate(), onError }));
  const remove = useMutation(
    trpc.google.deleteReply.mutationOptions({
      onSuccess: () => {
        toast.success("Reply deleted from Google");
        setText("");
        setEditing(true);
        void invalidate();
      },
      onError,
    })
  );
  const busy = post.isPending || draft.isPending || skip.isPending || remove.isPending;
  const minutesLeft = item.status === "scheduled" && item.dueAt ? Math.max(0, differenceInMinutes(parseISO(item.dueAt), new Date())) : null;

  // Editing the draft cancels its auto-post timer (saved when they leave the box).
  const onBlur = () => {
    if (replied || text === saved.current) return;
    saved.current = text;
    saveDraft.mutate({ projectId, id: item.id, text });
  };

  if (replied && !editing) {
    return (
      <div className="rounded-card border border-line">
        <div className="flex items-center gap-2 border-b border-divider px-4 py-2.5">
          <span className="text-[13px] font-semibold text-success-text">Your reply on Google</span>
        </div>
        <p className="px-4 py-3.5 text-sm leading-relaxed whitespace-pre-wrap text-ink">{item.reply}</p>
        <div className="flex flex-wrap items-center gap-2 border-t border-divider px-4 py-3">
          <Button size="sm" onClick={() => setEditing(true)}>
            Edit reply
          </Button>
          <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setConfirmDelete(true)}>
            Delete reply
          </Button>
        </div>
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Delete your reply?"
          description="It comes off Google right away. The review stays."
          confirmLabel="Delete reply"
          danger
          onConfirm={() => remove.mutate({ projectId, id: item.id })}
        />
      </div>
    );
  }

  return (
    <div className="rounded-card border border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-divider bg-sidebar px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-coral-deep">
          <Sparkles className="size-3.5" aria-hidden />
          Your reply{item.draft && !replied ? " · AI draft" : ""}
        </span>
        <span className="flex-1" />
        {minutesLeft !== null && (
          <span className="inline-flex items-center gap-1 text-xs text-dim">
            <Clock className="size-3.5" aria-hidden />
            Posts on its own in {minutesLeft < 60 ? `${minutesLeft} min` : `${Math.round(minutesLeft / 60)} h`}
          </span>
        )}
      </div>
      {item.draftError && !replied && (
        <p className="border-b border-divider px-4 py-2 text-[13px] text-danger">Couldn&apos;t post on its own: {item.draftError}</p>
      )}
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={onBlur}
        rows={4}
        placeholder={data.aiReady ? "Write a reply, or let the AI write one." : "Write a reply…"}
        aria-label="Your reply"
        className="min-h-[110px] rounded-none border-0 px-4 py-3.5 focus-visible:ring-0"
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-divider px-4 py-3">
        <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={() => post.mutate({ projectId, id: item.id, text })}>
          {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {replied ? "Update reply" : "Post reply"}
        </Button>
        {data.aiReady && (
          <Button size="sm" disabled={busy || !item.canRegenerate} onClick={() => draft.mutate({ projectId, id: item.id })}>
            <RefreshCw className={cn("size-3.5", draft.isPending && "animate-spin")} />
            {draft.isPending ? "Writing…" : item.draft || text ? "Try another" : "Write with AI"}
          </Button>
        )}
        {replied ? (
          <Button size="sm" variant="ghost" className="text-ink-3" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        ) : (
          item.status !== "skipped" && (
            <Button size="sm" variant="ghost" className="text-ink-3 hover:text-ink" disabled={busy} onClick={() => skip.mutate({ projectId, id: item.id })}>
              Skip this review
            </Button>
          )
        )}
        <span className="ml-auto text-xs text-dim">Posts to Google as {data.connection?.name}</span>
      </div>
    </div>
  );
}

function WebsiteRow({ item, data }: { item: ReviewItem; data: GoogleData }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const set = useMutation(
    trpc.google.setShowOnSite.mutationOptions({ onSuccess: () => void invalidate(), onError: (e) => toast.error(e.message) })
  );
  const allowed = item.hasText && item.rating === 5;
  const where = data.domain ?? "your website";
  return (
    <div className="flex items-center gap-3.5 rounded-card border border-line p-4">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-[8px]",
          item.onWebsite ? "bg-success-soft text-success-text" : "bg-tile text-ink-3"
        )}
      >
        {item.onWebsite ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold text-ink">Show on my website</span>
        <span className="text-[13px] text-dim">
          {allowed
            ? item.onWebsite
              ? `Shown in the reviews section of ${where}.`
              : `Not shown on ${where}.`
            : !item.hasText
              ? "Only reviews with written text can show on your website."
              : "Only 5-star reviews show on your website."}
        </span>
      </span>
      <Toggle
        label="Show on my website"
        checked={item.onWebsite}
        disabled={(!allowed && !item.onWebsite) || set.isPending}
        onChange={(show) => set.mutate({ projectId, id: item.id, show })}
      />
    </div>
  );
}

export function ReviewsTabSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-7">
      <Skeleton className="h-20 rounded-card" />
      <Skeleton className="h-64 rounded-card" />
    </div>
  );
}
