"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Headphones, Search, Sparkles, User, Zap } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { Badge, type BadgeTone } from "@/components/ds/ui/badge";
import { Button, ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Input } from "@/components/ds/ui/field";
import { EmptyState, KpiGrid } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { FaqDialog } from "./knowledge-tab";

type Conversation = RouterOutputs["aiChat"]["conversations"]["get"];
type Part = Conversation["messages"][number]["parts"][number];

const FILTERS = ["all", "needs_reply", "leads"] as const;

const OUTCOME: Record<string, { label: string; tone: BadgeTone }> = {
  lead: { label: "Lead", tone: "info" },
  needs_reply: { label: "Needs reply", tone: "coral" },
  answered: { label: "Answered", tone: "neutral" },
  human: { label: "You replied", tone: "success" },
};

const relative = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Yesterday" : `${d} d`;
};

/** KPI row + 3-pane history: list, transcript (with reply), details. */
export function ConversationsTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useQueryState("c", parseAsString);

  const stats = useQuery(trpc.aiChat.conversations.stats.queryOptions({ projectId, days: 30 }));
  const list = useQuery(
    trpc.aiChat.conversations.list.queryOptions({ projectId, filter, search: search || undefined }, { refetchInterval: 5000 })
  );

  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  // The card fills the viewport from where it starts, so the panes scroll instead of the page.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState<number | undefined>();
  useEffect(() => {
    const measure = () => {
      const top = cardRef.current?.getBoundingClientRect().top ?? 0;
      setCardHeight(Math.max(420, window.innerHeight - top - 24));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stats.data]);
  useEffect(() => {
    if (!selected && items[0]) void setSelected(items[0].id);
  }, [items, selected, setSelected]);

  const kpis = [
    { label: "Conversations", value: stats.data ? String(stats.data.total || "—") : "—" },
    { label: "Questions answered", value: stats.data?.answered ? String(stats.data.answered) : "—" },
    { label: "Leads captured", value: stats.data?.leads ? String(stats.data.leads) : "—" },
    { label: "Handed to you", value: stats.data?.handed ? String(stats.data.handed) : "—" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <span className="text-[13px] text-dim">Last 30 days</span>
      <KpiGrid items={kpis} dim={!stats.data?.total} />
      <div ref={cardRef} style={{ height: cardHeight }} className="min-h-[420px] max-md:!h-auto">
      <Card className="grid h-full grid-cols-[320px_minmax(0,1fr)_260px] grid-rows-[minmax(0,1fr)] overflow-hidden max-lg:grid-cols-[300px_minmax(0,1fr)] max-md:h-auto max-md:grid-cols-1 max-md:grid-rows-none">
        <div className="flex min-h-0 flex-col border-r border-divider max-md:border-r-0 max-md:border-b">
          <div className="flex flex-col gap-2.5 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations" className="pl-8" />
            </div>
            <SegmentedTabs
              items={[
                { id: "all", label: "All" },
                { id: "needs_reply", label: "Needs reply", count: list.data?.needsReply || undefined },
                { id: "leads", label: "Leads" },
              ]}
              value={filter}
              onChange={(id) => setFilter(id as (typeof FILTERS)[number])}
              label="Filter conversations"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain max-md:max-h-[320px]">
            {items.length === 0 && !list.isPending && (
              <EmptyState icon={<User className="size-5" />} title="No conversations yet" text="Chats from your website show up here as they happen." />
            )}
            {items.map((c) => {
              const tone = c.status === "human" ? OUTCOME.human! : OUTCOME[c.outcome ?? ""] ?? null;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void setSelected(c.id)}
                  className={cn(
                    "flex w-full items-start gap-3 border-b border-divider px-4 py-3.5 text-left transition-colors hover:bg-canvas",
                    selected === c.id && "bg-selected"
                  )}
                >
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", c.name ? "bg-ink text-white" : "bg-tile text-ink-3")}>
                    {c.name ? initials(c.name) : <User className="size-4" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{c.name ?? "Website visitor"}</span>
                      <span className="shrink-0 text-xs text-faint">{relative(c.lastMessageAt)}</span>
                    </span>
                    <span className="truncate text-[13px] text-dim">{c.preview || "—"}</span>
                    {tone && (
                      <span>
                        <Badge tone={tone.tone}>{tone.label}</Badge>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {selected ? (
          <Transcript id={selected} key={selected} />
        ) : (
          <div className="flex items-center justify-center text-sm text-dim max-md:hidden">Pick a conversation</div>
        )}
      </Card>
      </div>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

function Transcript({ id }: { id: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [reply, setReply] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [improve, setImprove] = useState<{ question: string; answer: string } | null>(null);
  const q = useQuery(trpc.aiChat.conversations.get.queryOptions({ projectId, id }, { refetchInterval: 4000 }));
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.conversations.pathKey() });
  const send = useMutation(trpc.aiChat.conversations.reply.mutationOptions({ onSuccess: () => { setReply(""); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't send.")) }));
  const takeOver = useMutation(trpc.aiChat.conversations.takeOver.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't take over.")) }));
  const handBack = useMutation(trpc.aiChat.conversations.handBack.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't hand back.")) }));
  const remove = useMutation(trpc.aiChat.conversations.delete.mutationOptions({ onSuccess: () => { toast.success("Conversation deleted."); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't delete.")) }));

  const c = q.data;
  const logRef = useRef<HTMLDivElement>(null);
  const lastSeq = c?.messages.at(-1)?.seq;
  // Newest message in view: on open and whenever a message lands (visitor, AI or you).
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastSeq, id]);
  const startLine = useMemo(() => {
    if (!c) return "";
    const d = new Date(c.createdAt);
    return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}${c.startPage ? ` · started on ${c.startPage}` : ""}`;
  }, [c]);

  if (q.isPending) return <div className="p-6 text-sm text-dim">Loading…</div>;
  if (q.isError || !c) return <div className="p-6 text-sm text-dim">{handleCmsError(q.error, "Couldn't load this conversation.")}</div>;

  const outcome = c.status === "human" ? OUTCOME.human! : OUTCOME[c.outcome ?? ""] ?? null;
  const lastAssistant = [...c.messages].reverse().find((m) => m.role === "assistant");
  const questionFor = (answerId: string) => {
    const idx = c.messages.findIndex((m) => m.id === answerId);
    return [...c.messages.slice(0, idx)].reverse().find((m) => m.role === "visitor")?.text ?? "";
  };

  return (
    <>
      <div className="flex min-h-0 flex-col max-lg:col-span-1 max-md:h-[70dvh]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-5 py-3.5">
          <div className="flex flex-col">
            <span className="text-sm font-semibold">{c.contact.name ?? "Website visitor"}</span>
            <span className="text-xs text-dim">Website chat · {c.messageCount} messages</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.leadId && <ButtonLink size="sm" href={`/leads/${c.leadId}`}>Open in Leads</ButtonLink>}
            {c.status === "human" ? (
              <Button size="sm" onClick={() => handBack.mutate({ projectId, id })} disabled={handBack.isPending}>Hand back to AI</Button>
            ) : (
              <Button size="sm" icon={<Headphones className="size-3.5" />} onClick={() => takeOver.mutate({ projectId, id })} disabled={takeOver.isPending}>Take over chat</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete</Button>
          </div>
        </div>
        <div ref={logRef} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-5 py-4">
          <span className="self-center text-xs text-faint">{startLine}</span>
          {c.messages.map((m) => (
            <MessageRow key={m.id} m={m} onImprove={m.role === "assistant" ? () => setImprove({ question: questionFor(m.id), answer: m.text }) : undefined} />
          ))}
        </div>
        <form
          className="flex items-center gap-2 border-t border-divider p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (reply.trim()) send.mutate({ projectId, id, text: reply.trim() });
          }}
        >
          <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply as yourself… the AI pauses while you're in the chat" />
          <Button type="submit" variant="primary" disabled={!reply.trim() || send.isPending}>Send</Button>
        </form>
      </div>
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-l border-divider bg-sidebar px-5 py-4 text-[13px] max-lg:hidden">
        <DetailRow label="Visitor" value={c.contact.name ?? "Website visitor"} strong />
        {c.contact.phone && <DetailRow label="Phone" value={c.contact.phone} />}
        {c.contact.email && <DetailRow label="Email" value={c.contact.email} />}
        <DetailRow label="Outcome" value={outcome ? <Badge tone={outcome.tone}>{outcome.label}</Badge> : "—"} />
        {c.humanName && <DetailRow label="Replying" value={c.humanName} />}
        <DetailRow label="Started on" value={c.startPage ?? "—"} />
        <DetailRow label="Messages" value={String(c.messageCount)} />
        <DetailRow label="Skills used" value={c.skillsUsed.length ? c.skillsUsed.join(", ") : "—"} />
        <DetailRow label="Model" value={c.model === "claude-sonnet-5-5" ? "Smart" : c.model === "claude-haiku-5-5" ? "Fast" : "—"} />
        {lastAssistant && (
          <button type="button" onClick={() => setImprove({ question: questionFor(lastAssistant.id), answer: lastAssistant.text })} className="mt-1 text-left text-[13px] font-medium text-coral-text hover:text-coral-deep">
            Improve this answer
          </button>
        )}
      </aside>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this conversation?"
        description="The transcript and any unanswered questions from it are removed. Leads stay in Leads."
        confirmLabel="Delete"
        danger
        onConfirm={() => remove.mutate({ projectId, id })}
      />
      {improve && <FaqDialog initial={{ question: improve.question, answer: "" }} hint={`The assistant said: "${improve.answer}"`} onClose={() => setImprove(null)} />}
    </>
  );
}

function DetailRow({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-divider pb-2.5 last:border-b-0">
      <span className="text-dim">{label}</span>
      <span className={cn("min-w-0 text-right [overflow-wrap:anywhere]", strong && "font-semibold")}>{value}</span>
    </div>
  );
}

function MessageRow({ m, onImprove }: { m: Conversation["messages"][number]; onImprove?: () => void }) {
  if (m.role === "tool") {
    return (
      <span className="inline-flex items-center gap-1.5 self-center rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-3">
        <Zap className="size-3" /> {m.text ? `Skill: ${m.text}` : "Tool"} · {toolLabel(m.toolName)}
      </span>
    );
  }
  if (m.role === "system") return <span className="self-center text-xs text-dim">{m.text}</span>;
  if (m.role === "visitor") {
    return <div className="max-w-[78%] self-start rounded-[14px] rounded-bl-[4px] bg-subtle px-3.5 py-2.5 text-sm whitespace-pre-wrap">{m.text}</div>;
  }
  if (m.role === "human") {
    return (
      <div className="flex max-w-[78%] flex-col items-end gap-1 self-end">
        <span className="text-[11px] text-dim">{m.authorName ?? "You"}</span>
        <div className="rounded-[14px] rounded-br-[4px] bg-ink px-3.5 py-2.5 text-sm whitespace-pre-wrap text-white">{m.text}</div>
      </div>
    );
  }
  return (
    <div className="group flex max-w-[78%] flex-col items-end gap-1 self-end">
      <span className="inline-flex items-center gap-1 text-[11px] text-dim"><Sparkles className="size-3" /> AI assistant</span>
      {m.text && <div className="rounded-[14px] rounded-br-[4px] bg-coral-soft px-3.5 py-2.5 text-sm whitespace-pre-wrap">{m.text}</div>}
      {m.parts.map((p, i) => <PartPill key={i} part={p} />)}
      {onImprove && (
        <button type="button" onClick={onImprove} className="text-[11px] text-faint opacity-0 transition-opacity group-hover:opacity-100 hover:text-coral-text">
          Improve this answer
        </button>
      )}
    </div>
  );
}

function PartPill({ part }: { part: Part }) {
  const text =
    part.type === "choices" ? `Buttons: ${part.options.join(" · ")}` :
    part.type === "links" ? `Links: ${part.items.map((i) => i.label).join(" · ")}` :
    part.type === "products" ? `${part.items.length} products shown` :
    part.type === "product" ? `Product card: ${part.item.name}` :
    part.type === "meta" ? part.text :
    part.type === "handoff" ? "Asked for a person" : null;
  if (!text) return null;
  return <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-ink-3">{text}</span>;
}

const toolLabel = (name: string | null) =>
  ({ save_lead: "saved lead", handoff: "handed off", search_products: "searched products", get_product: "showed product", show_links: "sent links", show_choices: "showed buttons", report_unknown: "recorded question" })[name ?? ""] ?? name ?? "";
