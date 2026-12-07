"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";

// The Inbox app frame. The Inbox tab owns its own three panes; the other
// tabs share one slim 60px bar (title + badge + tabs + actions, all centered)
// and a scrolling body. Tabs are real routes.

export const INBOX_TABS = [
  { id: "inbox", label: "Inbox", href: "/inbox" },
  { id: "contacts", label: "Contacts", href: "/inbox/contacts" },
  { id: "insights", label: "Insights", href: "/inbox/insights" },
  { id: "setup", label: "Setup", href: "/inbox/setup" },
] as const;
export type InboxTabId = (typeof INBOX_TABS)[number]["id"];

export const useInboxTab = (): InboxTabId => {
  const pathname = usePathname() ?? "/inbox";
  if (pathname.startsWith("/inbox/contacts")) return "contacts";
  if (pathname.startsWith("/inbox/insights")) return "insights";
  if (pathname.startsWith("/inbox/setup")) return "setup";
  return "inbox";
};

/** Contacts and visitor chats waiting for a person (same query as the sidebar badge). */
export const useNeedsReply = () => {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const q = useQuery(trpc.inbox.attention.queryOptions({ projectId }, { enabled: !!projectId, retry: false, refetchInterval: 60_000 }));
  return q.data?.needsReply ?? 0;
};

export function NeedsReplyBadge({ count, compact }: { count: number; compact?: boolean }) {
  if (!count) return null;
  return (
    <span className={cn("inline-flex h-[22px] items-center rounded bg-danger-soft px-2 text-xs font-medium text-danger", compact && "h-5 min-w-5 justify-center rounded-full px-1.5 text-[11px]")}>
      {compact ? count : `${count} need${count === 1 ? "s" : ""} a reply`}
    </span>
  );
}

/** Inbox · Contacts · Insights · Setup as links. `compact` = the 13px version in the Inbox tab's left column. */
export function InboxTabs({ compact, className }: { compact?: boolean; className?: string }) {
  const active = useInboxTab();
  return (
    <nav aria-label="Inbox sections" className={cn("flex items-center", compact ? "gap-4" : "gap-5", className)}>
      {INBOX_TABS.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center border-b-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              compact ? "h-8 text-[13px]" : "h-[60px] text-sm",
              on ? "border-coral font-semibold text-ink" : "border-transparent text-dim hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Slim 60px bar for Contacts / Insights / Setup (and the Setup sub-pages). */
export function InboxBar({ actions, back, title }: { actions?: ReactNode; back?: { href: string; label: string }; title?: ReactNode }) {
  const needs = useNeedsReply();
  return (
    <header className="flex h-[60px] shrink-0 items-center gap-5 border-b border-line bg-surface px-4 sm:px-7">
      {back ? (
        <Link href={back.href} className="flex items-center gap-1 text-sm text-dim hover:text-ink">
          <span aria-hidden>‹</span> {back.label}
        </Link>
      ) : null}
      <div className="flex items-center gap-3">
        <h1 className="text-[20px] font-semibold tracking-[-0.01em]">{title ?? "Inbox"}</h1>
        {!title && <NeedsReplyBadge count={needs} />}
      </div>
      <div className="flex-1" />
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Scrolling body under the bar: 24px vertical, 28px horizontal. `top` renders under the phone tabs (the Setup sub-nav tabs). */
export function InboxBody({ children, className, top }: { children: ReactNode; className?: string; top?: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <InboxTabs compact className="border-b border-line px-4 md:hidden" />
      {top}
      <div className={cn("flex flex-col gap-5 px-4 py-5 sm:px-7 sm:py-6", className)}>{children}</div>
    </div>
  );
}
