"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, FileText, Hand, Headphones, Info, MessageCircle, Phone, Sparkles, Stamp, StickyNote, Zap } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Sheet, SheetContent, SheetTitle } from "@workspace/ui/components/sheet";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { Input } from "@/components/ds/ui/field";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { DetailsPane } from "./details-pane";
import { ago, AiLabel, AiSummaryCard, PartPill, safePath, smsHref, stageLabel, STAGES, telHref, type Person, type TimelineItem } from "./shared";

// Middle pane: who this is, the AI summary, the merged timeline (chats,
// forms, notes, events) oldest → newest, and the composer pinned at the bottom.

type Loaded = Exclude<Person, { kind: "redirect" }>;
const isLoaded = (p: Person | undefined): p is Loaded => !!p && p.kind !== "redirect";

export function PersonPane({ personKey, onBack, onNavigate }: { personKey: string; onBack?: () => void; onNavigate: (key: string | null) => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const narrow = useMediaQuery("(max-width: 1023px)");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const q = useQuery(trpc.inbox.get.queryOptions({ projectId, key: personKey }, { refetchInterval: 4000, retry: false }));
  const data = q.data;

  useEffect(() => {
    if (data?.kind === "redirect") onNavigate(data.key);
  }, [data, onNavigate]);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
  const err = (msg: string) => (e: unknown) => toast.error(handleCmsError(e, msg));
  const takeOver = useMutation(trpc.inbox.takeOver.mutationOptions({ onSuccess: invalidate, onError: err("Couldn't take over.") }));
  const handBack = useMutation(trpc.inbox.handBack.mutationOptions({ onSuccess: invalidate, onError: err("Couldn't hand back.") }));
  const markReplied = useMutation(trpc.inbox.markReplied.mutationOptions({ onSuccess: () => { toast.success("Marked replied."); invalidate(); }, onError: err("Couldn't mark replied.") }));

  const person = isLoaded(data) ? data : null;
  const openChat = useMemo(() => [...(person?.conversations ?? [])].reverse().find((c) => c.status !== "closed") ?? null, [person]);

  if (q.isPending) return <section className="flex min-h-0 flex-1 flex-col p-6 text-[13px] text-dim">Loading…</section>;
  if (q.isError || !person) return <section className="flex min-h-0 flex-1 flex-col p-6 text-[13px] text-dim">{handleCmsError(q.error, "Couldn't load this person.")}</section>;

  const name = person.contact.name ?? "Website visitor";
  const chats = person.conversations.length;
  const forms = person.kind === "lead" ? person.contact.counts.forms : 0;
  const aiState = openChat?.status === "human" ? "AI paused for this person" : openChat ? "AI is replying" : chats ? "Chat ended" : null;
  const summaryLine = [
    person.kind === "lead" ? `${chats} ${chats === 1 ? "chat" : "chats"}` : "Website chat",
    person.kind === "lead" ? `${forms} ${forms === 1 ? "form" : "forms"}` : `${person.timeline.filter((t: TimelineItem) => t.type === "message" && t.role !== "system").length} messages`,
    aiState,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={name}>
      <header className="flex flex-col gap-2.5 border-b border-divider px-4 py-3.5 sm:px-6">
        <div className="flex items-start gap-2">
          {onBack && (
            <button type="button" onClick={onBack} className="-ml-1 mt-0.5 flex items-center text-sm text-coral-text" aria-label="Back to Inbox">
              <ChevronLeft className="size-4" /> Inbox
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[15px] font-semibold">{name}</span>
            <span className="text-xs text-dim">{summaryLine}</span>
          </div>
          {narrow && (
            <Button size="sm" variant="ghost" icon={<Info className="size-3.5" />} onClick={() => setDetailsOpen(true)}>
              Details
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {openChat &&
            (openChat.status === "human" ? (
              <Button size="sm" onClick={() => handBack.mutate({ projectId, conversationId: openChat.id })} disabled={handBack.isPending}>
                Hand back to AI
              </Button>
            ) : (
              <Button size="sm" icon={<Headphones className="size-3.5" />} onClick={() => takeOver.mutate({ projectId, conversationId: openChat.id })} disabled={takeOver.isPending}>
                Take over chat
              </Button>
            ))}
          {person.needsReply && (
            <Button size="sm" onClick={() => markReplied.mutate({ projectId, key: personKey })} disabled={markReplied.isPending}>
              Mark replied
            </Button>
          )}
        </div>
      </header>

      {onBack && person.kind === "lead" && <PhoneActions person={person} />}

      <Timeline person={person} personKey={personKey} />

      <Composer person={person} openChat={openChat} personKey={personKey} />

      {narrow && (
        <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
          <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[360px]">
            <SheetTitle className="sr-only">Contact details</SheetTitle>
            <DetailsPane personKey={personKey} onNavigate={(k) => { setDetailsOpen(false); onNavigate(k); }} className="h-full" />
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}

/** Phones: 44px Call / Text and the stage chips (one tap to change), per the phone spec. */
function PhoneActions({ person }: { person: Extract<Loaded, { kind: "lead" }> }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const c = person.contact;
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
  const update = useMutation(trpc.inbox.update.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't change the stage.")) }));
  const logCall = useMutation(trpc.inbox.logCall.mutationOptions({ onSuccess: invalidate }));
  const logText = useMutation(trpc.inbox.logText.mutationOptions({ onSuccess: invalidate }));
  return (
    <div className="flex flex-col gap-2.5 border-b border-divider px-4 py-3">
      <div className="grid grid-cols-2 gap-2">
        {c.phone ? (
          <a href={telHref(c.phone)} onClick={() => logCall.mutate({ projectId, leadId: c.id })} className="inline-flex h-11 items-center justify-center gap-2 rounded-control bg-coral text-[15px] font-semibold text-on-coral">
            <Phone className="size-4" /> Call
          </a>
        ) : (
          <Button disabled className="h-11" icon={<Phone className="size-4" />}>Call</Button>
        )}
        {c.phone ? (
          <a href={smsHref(c.phone)} onClick={() => logText.mutate({ projectId, leadId: c.id })} className="inline-flex h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface text-[15px] font-medium text-ink">
            <MessageCircle className="size-4" /> Text
          </a>
        ) : (
          <Button disabled className="h-11" icon={<MessageCircle className="size-4" />}>Text</Button>
        )}
      </div>
      {c.status !== "spam" && (
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Stage">
          {STAGES.map((s) => {
            const on = c.status === s.value;
            return (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={update.isPending || (s.value === "won" && c.valueCents == null)}
                onClick={() => !on && update.mutate({ projectId, leadId: c.id, status: s.value })}
                className={cn("h-8 shrink-0 rounded-full border px-3 text-[13px] disabled:opacity-50", on ? "border-inverse bg-inverse text-on-inverse" : "border-line-strong bg-surface text-ink")}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Timeline({ person, personKey }: { person: Loaded; personKey: string }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const logRef = useRef<HTMLDivElement>(null);
  const items = person.timeline;
  const hasContent = items.some((i) => i.type === "message" || i.type === "form");

  // AI summary: generated once when nothing is stored, then only on Regenerate.
  const queryClient = useQueryClient();
  const summarize = useMutation(
    trpc.inbox.summary.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.inbox.get.queryKey({ projectId, key: personKey }) }),
    })
  );
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (!hasContent || !person.ai.missing || requested.current === personKey || summarize.isPending) return;
    requested.current = personKey;
    summarize.mutate({ projectId, key: personKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personKey, hasContent, person.ai.missing]);
  const ai = person.ai;

  const last = items.at(-1)?.id;
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last, personKey]);

  return (
    <div ref={logRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
      {hasContent && (
        <AiSummaryCard
          summary={ai.summary}
          nextStep={ai.nextStep}
          at={ai.at}
          newer={ai.newer}
          pending={summarize.isPending}
          error={summarize.isError}
          onRegenerate={() => summarize.mutate({ projectId, key: personKey, force: true })}
        />
      )}
      {!items.length && <p className="py-10 text-center text-[13px] text-dim">Nothing here yet.</p>}
      {items.map((it) => (
        <TimelineRow key={it.id} item={it} />
      ))}
    </div>
  );
}

function TimelineRow({ item }: { item: TimelineItem }) {
  switch (item.type) {
    case "chat_start":
      return (
        <div className="flex items-center gap-3 py-1 text-xs text-dim">
          <span className="h-px flex-1 bg-divider" />
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle className="size-3" /> Website chat · {ago(item.at)}{item.page ? ` · started on ${safePath(item.page) ?? item.page}` : ""}
          </span>
          <span className="h-px flex-1 bg-divider" />
        </div>
      );
    case "message":
      if (item.role === "system") return <Pill icon={<Headphones className="size-3" />}>{item.text}</Pill>;
      if (item.role === "visitor") return <div dir="auto" className="max-w-[74%] self-start whitespace-pre-wrap rounded-[14px] rounded-bl-[4px] bg-subtle px-3.5 py-2.5 text-sm [unicode-bidi:plaintext]">{item.text}</div>;
      if (item.role === "human") {
        return (
          <div className="flex max-w-[74%] flex-col items-end gap-1 self-end">
            <span className="text-[11px] text-dim">{item.name ?? "You"}</span>
            <div dir="auto" className="whitespace-pre-wrap rounded-[14px] rounded-br-[4px] bg-inverse px-3.5 py-2.5 text-sm text-on-inverse [unicode-bidi:plaintext]">{item.text}</div>
          </div>
        );
      }
      return (
        <div className="flex max-w-[74%] flex-col items-end gap-1 self-end">
          <AiLabel />
          {item.text && <div dir="auto" className="whitespace-pre-wrap rounded-[14px] rounded-br-[4px] border border-ai-line bg-ai-soft px-3.5 py-2.5 text-sm [unicode-bidi:plaintext]">{item.text}</div>}
          {item.parts.map((p, i) => (
            <PartPill key={i} part={p} />
          ))}
        </div>
      );
    case "form": {
      const rows: [string, string][] = [
        ...(item.name ? [["Name", item.name] as [string, string]] : []),
        ...(item.phone ? [["Phone", item.phone] as [string, string]] : []),
        ...(item.email ? [["Email", item.email] as [string, string]] : []),
        ...(item.message ? [["Message", item.message] as [string, string]] : []),
        ...Object.entries(item.fields ?? {}),
      ];
      return (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 py-1 text-xs text-dim">
            <span className="h-px flex-1 bg-divider" />
            <span className="inline-flex items-center gap-1.5">
              <FileText className="size-3" /> Website form{item.formName ? ` · ${item.formName}` : ""} · {ago(item.at)}{item.page ? ` · ${safePath(item.page) ?? item.page}` : ""}
            </span>
            <span className="h-px flex-1 bg-divider" />
          </div>
          <dl className="grid max-w-[560px] grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 self-start rounded-[8px] border border-line bg-surface px-4 py-3 text-[13px]">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-dim">{k}</dt>
                <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{v}</dd>
              </div>
            ))}
            {!rows.length && <dd className="col-span-2 text-dim">Empty submission</dd>}
          </dl>
        </div>
      );
    }
    case "event":
      if (item.kind === "note") {
        return (
          <div className="max-w-[560px] self-start rounded-[8px] bg-warning-soft px-4 py-3 text-sm">
            <span className="mr-1.5 inline-flex items-center gap-1 text-xs font-semibold text-ink-3">
              <StickyNote className="size-3" /> {item.actorName ? `${item.actorName}'s note` : "Your note"} ·
            </span>
            <span className="whitespace-pre-wrap">{item.data.text}</span>
          </div>
        );
      }
      return <Pill icon={eventIcon(item.kind)}>{eventLabel(item)}</Pill>;
  }
}

const eventIcon = (kind: Extract<TimelineItem, { type: "event" }>["kind"]) =>
  kind === "call" ? <Phone className="size-3" /> : kind === "chat_need" || kind === "chat_linked" ? <Zap className="size-3" /> : kind === "replied" ? <Headphones className="size-3" /> : kind === "stage" || kind === "value" ? <Sparkles className="size-3" /> : kind === "loyalty_joined" ? <Stamp className="size-3" /> : <Hand className="size-3" />;

export const eventLabel = (e: Extract<TimelineItem, { type: "event" }>): string => {
  const by = e.actorName ? ` by ${e.actorName}` : "";
  const d = e.data;
  switch (e.kind) {
    case "stage":
      return `Stage changed to ${stageLabel((d.to ?? "new") as never)}${by}`;
    case "value":
      return `Job value set to $${((d.valueCents ?? 0) / 100).toLocaleString("en-US")}${by}`;
    case "call":
      return `Called${by}`;
    case "text":
      return `Texted${by}`;
    case "replied":
      return `Marked replied${by}`;
    case "spam":
      return `Marked as spam${by}`;
    case "not_spam":
      return `Marked not spam${by}`;
    case "chat_linked":
      return d.how === "manual" ? `Chat added to this contact${by}` : `Merged by ${d.how === "phone" ? "phone number" : "email"}`;
    case "chat_need":
      return `Saved to contact · ${d.need ?? ""}`;
    case "note":
      return d.text ?? "";
    case "form":
      return "Website form";
    case "loyalty_joined":
      return "Joined the loyalty card";
  }
};

function Pill({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex max-w-[90%] items-center gap-1.5 self-center rounded-full border border-line bg-surface px-3 py-1 text-center text-xs text-ink-3">
      {icon} <span className="truncate">{children}</span>
    </span>
  );
}

function Composer({ person, openChat, personKey }: { person: Loaded; openChat: Loaded["conversations"][number] | null; personKey: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const canNote = person.kind === "lead";
  const [mode, setMode] = useState<"chat" | "note">(openChat || !canNote ? "chat" : "note");
  const [text, setText] = useState("");
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
  const reply = useMutation(trpc.inbox.reply.mutationOptions({ onSuccess: () => { setText(""); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't send.")) }));
  const note = useMutation(trpc.inbox.note.mutationOptions({ onSuccess: () => { setText(""); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't save the note.")) }));
  const chatDisabled = !openChat;
  const active = mode === "chat" && chatDisabled && canNote ? "note" : mode;
  const pending = reply.isPending || note.isPending;

  return (
    <form
      className="flex shrink-0 flex-col gap-2.5 border-t border-divider px-4 pb-4 pt-3 sm:px-6"
      onSubmit={(e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        if (active === "chat" && openChat) reply.mutate({ projectId, conversationId: openChat.id, text: t });
        else if (active === "note" && person.kind === "lead") note.mutate({ projectId, leadId: person.contact.id, text: t });
      }}
    >
      <div className="flex items-center gap-3">
        <div role="tablist" aria-label="Reply mode" className="flex gap-0.5 rounded-[7px] bg-subtle p-[3px]">
          <SegButton on={active === "chat"} onClick={() => setMode("chat")} disabled={chatDisabled && canNote} icon={<MessageCircle className="size-3.5" />}>
            Reply in chat
          </SegButton>
          {canNote && (
            <SegButton on={active === "note"} onClick={() => setMode("note")} icon={<StickyNote className="size-3.5" />}>
              Note
            </SegButton>
          )}
        </div>
        {chatDisabled && <span className="text-xs text-dim">{person.conversations.length ? "Chat ended, call or text them instead." : "No chat yet."}</span>}
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={active === "chat" && chatDisabled}
          placeholder={active === "note" ? "Add a note only your team sees" : "Reply as yourself. The AI pauses while you're in the chat."}
          aria-label={active === "note" ? "Note" : "Reply"}
        />
        <Button type="submit" variant="primary" disabled={!text.trim() || pending || (active === "chat" && chatDisabled)}>
          {active === "note" ? "Save" : "Send"}
        </Button>
      </div>
      <span className="sr-only">{personKey}</span>
    </form>
  );
}

function SegButton({ on, onClick, disabled, icon, children }: { on: boolean; onClick: () => void; disabled?: boolean; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-[30px] items-center gap-1.5 rounded-[5px] px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:opacity-50",
        on ? "bg-surface font-medium text-ink shadow-tab" : "text-ink-3"
      )}
    >
      {icon}
      {children}
    </button>
  );
}
