"use client";

import type { ReactNode } from "react";
import { Hand, MessageCircle, FileText, User } from "lucide-react";

import type { AgencyLeadStatus } from "@workspace/drizzle/schema";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { Badge, type BadgeTone } from "@/components/ds/ui/badge";

// Bits every Inbox tab shares: keys, stages, avatars with the source badge,
// status pills, relative times and the small part pills of a chat reply.

export type InboxItem = RouterOutputs["inbox"]["list"]["items"][number];
export type InboxSource = InboxItem["source"];
export type InboxStatus = InboxItem["status"];
export type Person = RouterOutputs["inbox"]["get"];
export type TimelineItem = Extract<Person, { kind: "lead" }>["timeline"][number];
export type Part = Extract<TimelineItem, { type: "message" }>["parts"][number];

export const STAGES: { value: AgencyLeadStatus; label: string; who: string }[] = [
  { value: "new", label: "New", who: "Set by the AI or a form" },
  { value: "contacted", label: "Contacted", who: "You" },
  { value: "qualified", label: "Booked", who: "You, when they book" },
  { value: "won", label: "Won", who: "You · asks for the job value" },
  { value: "lost", label: "Lost", who: "You" },
];
export const stageLabel = (s: AgencyLeadStatus) => STAGES.find((x) => x.value === s)?.label ?? (s === "spam" ? "Spam" : s);

export const STATUS: Record<InboxStatus, { label: string; tone: BadgeTone | "danger" }> = {
  needs_reply: { label: "Needs reply", tone: "danger" },
  new: { label: "New", tone: "info" },
  answered: { label: "Answered by AI", tone: "neutral" },
  contacted: { label: "Contacted", tone: "warning" },
  booked: { label: "Booked", tone: "success" },
  won: { label: "Won", tone: "success" },
  lost: { label: "Lost", tone: "neutral" },
  spam: { label: "Likely spam", tone: "neutral" },
};

/** Status pill; "danger" is the red-soft tone the design system reserves for Needs reply. */
export function StatusBadge({ status, className }: { status: InboxStatus; className?: string }) {
  const s = STATUS[status];
  if (s.tone === "danger") {
    return <span className={cn("inline-flex h-[22px] items-center rounded bg-danger-soft px-2 text-xs font-medium text-danger", className)}>{s.label}</span>;
  }
  return <Badge tone={s.tone} className={className}>{s.label}</Badge>;
}

export const relative = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/** "3 min ago", "just now", "Nov 30": for sentences; `relative` for the compact list column. */
export const ago = (iso: string) => {
  const r = relative(iso);
  return r === "now" ? "just now" : /^\d/.test(r) ? `${r} ago` : r;
};

export const initials = (name: string | null | undefined) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

export const SOURCE_LABEL: Record<InboxSource, string> = { chat: "AI chat", form: "Website form", manual: "Added by hand", wix: "Wix form", booking: "Booking" };

export function SourceIcon({ source, className }: { source: InboxSource; className?: string }) {
  const Icon = source === "chat" ? MessageCircle : source === "manual" ? Hand : FileText;
  return <Icon className={className ?? "size-3"} aria-label={SOURCE_LABEL[source]} />;
}

/** Initials on ink (or a person icon for anonymous visitors) with the source badge bottom-right. */
export function Avatar({ name, source, size = 36 }: { name: string | null | undefined; source?: InboxSource | null; size?: 36 | 40 | 44 | 48 }) {
  const text = initials(name);
  const badge = Math.round(size / 2);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn("flex items-center justify-center rounded-full font-semibold", text ? "bg-inverse text-on-inverse" : "bg-tile text-ink-3", size >= 44 ? "text-base" : "text-[13px]")}
        style={{ width: size, height: size }}
      >
        {text || <User className={size >= 44 ? "size-5" : "size-4"} />}
      </span>
      {source && (
        <span
          className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border border-line bg-surface text-ink-3"
          style={{ width: badge, height: badge }}
        >
          <SourceIcon source={source} className={size >= 44 ? "size-3" : "size-2.5"} />
        </span>
      )}
    </span>
  );
}

export const formatMoney = (cents: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const smsHref = (phone: string) => `sms:${phone.replace(/[^\d+]/g, "")}`;

export function PartPill({ part }: { part: Part }) {
  const text =
    part.type === "choices" ? `Buttons: ${part.options.join(" · ")}` :
    part.type === "links" ? `Link: ${part.items.map((i) => i.label).join(" · ")}` :
    part.type === "contact" ? `Contact buttons: ${[part.phone, part.email].filter(Boolean).join(" · ")}` :
    part.type === "products" ? `${part.items.length} products shown` :
    part.type === "product" ? `Product card: ${part.item.name}` :
    part.type === "meta" ? part.text :
    part.type === "handoff" ? (part.event === "requested" ? "Asked for a person" : null) : null;
  if (!text) return null;
  return <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-ink-3">{text}</span>;
}

/** The AI glyph (Ali's "ai-developer" icon): a small robot at a desk. Fills with currentColor. */
export function AiIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 18 18" className={className} fill="currentColor" aria-hidden>
      <path d="m1.9521,14.75c-.1426,0-.2861-.0405-.4141-.125-.3452-.2285-.4395-.6943-.2104-1.0396,1.4883-2.2451,3.9824-3.5854,6.6719-3.5854.4141,0,.75.3359.75.75s-.3359.75-.75.75c-2.1855,0-4.2119,1.0894-5.4219,2.9146-.144.2178-.3828.3354-.6255.3354Z" />
      <path d="m17.5288,11.5688c-.2319-.3564-.6235-.5688-1.0483-.5688h-5.4058c-.4951,0-.9443.2925-1.1426.7422l-1.6702,3.7578h-2.5124c-.4141,0-.75.3359-.75.75s.3359.75.75.75h9.1748c.4941,0,.9429-.2915,1.1426-.7422l1.5562-3.5005c.1724-.3882.1372-.8325-.0942-1.1885Z" />
      <path d="m13.5,4.5h-.5v-.75c0-1.5166-1.2334-2.75-2.75-2.75h-4.5c-1.5166,0-2.75,1.2334-2.75,2.75v.75h-.5c-.4141,0-.75.3359-.75.75s.3359.75.75.75h.5v.25c0,1.5166,1.2334,2.75,2.75,2.75h4.5c1.5166,0,2.75-1.2334,2.75-2.75v-.25h.5c.4141,0,.75-.3359.75-.75s-.3359-.75-.75-.75Zm-6.5,2.5c-.5522,0-1-.4478-1-1s.4478-1,1-1,1,.4478,1,1-.4477,1-1,1Zm3.5,0c-.5522,0-1-.4478-1-1s.4478-1,1-1,1,.4478,1,1-.4477,1-1,1Z" />
    </svg>
  );
}

/** The AI mark: ink tile, coral robot. Only on content the AI wrote. */
export function AiMark({ size = 18 }: { size?: 14 | 18 }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-[5px] bg-night text-coral", size === 18 ? "size-[18px]" : "size-3.5")} aria-hidden>
      <AiIcon className={size === 18 ? "size-3" : "size-2.5"} />
    </span>
  );
}

/** "✦ AI assistant" above an assistant bubble. */
export function AiLabel({ children = "AI assistant" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
      <AiMark size={14} /> {children}
    </span>
  );
}

/** AI surface: ivory, 1px ai-line, 8px radius. Summary cards and assistant bubbles share it. */
export function AiSurface({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[8px] border border-ai-line bg-ai-soft", className)}>{children}</div>;
}

/** AI summary card used by the timeline and the details pane. */
export function AiSummaryCard({
  summary,
  nextStep,
  at,
  pending,
  error,
  newer,
  onRegenerate,
  compact,
}: {
  summary: string | null;
  nextStep: string | null;
  at?: string | null;
  pending: boolean;
  error?: boolean;
  newer?: boolean;
  onRegenerate: () => void;
  compact?: boolean;
}) {
  return (
    <AiSurface className={cn("flex flex-col gap-1.5", compact ? "px-3.5 py-3" : "px-4 py-3")}>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
          <AiMark /> AI summary
        </span>
        <button type="button" onClick={onRegenerate} disabled={pending} className="text-xs text-dim hover:text-ink disabled:opacity-50">
          {pending ? "Updating…" : summary ? (newer ? "Regenerate · new activity" : "Regenerate") : "Summarize"}
        </button>
      </div>
      {summary ? (
        <>
          <p className={cn("leading-relaxed", compact ? "text-[13px]" : "text-sm")}>{summary}</p>
          {nextStep && (
            <p className="text-[13px] text-ink-3">
              <span className="font-semibold text-ink">Next step:</span> {nextStep}
            </p>
          )}
          {compact && at && <span className="text-[11px] text-faint">{new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
        </>
      ) : error ? (
        <p className="text-[13px] text-dim">Summary unavailable right now.</p>
      ) : pending ? (
        <div className="flex flex-col gap-1.5 py-0.5" aria-label="Reading the timeline">
          <span className="block h-3.5 w-[92%] animate-pulse rounded bg-ai-line" />
          <span className="block h-3.5 w-[70%] animate-pulse rounded bg-ai-line" />
        </div>
      ) : (
        <p className="text-[13px] text-dim">No summary yet.</p>
      )}
    </AiSurface>
  );
}

export const safePath = (url: string | null | undefined) => {
  if (!url) return null;
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};

export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
