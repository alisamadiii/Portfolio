"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Lock,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { isNewNav, type NavGroup, type NavItem } from "@/lib/apps";

// Every row: same 34px box, same 20px icon slot, same hover. shrink-0 because
// the nav is a fixed-height flex column: without it rows squash before the
// nav scrolls.
const linkClass = (active?: boolean, muted?: boolean) =>
  cn(
    "flex h-[34px] w-full shrink-0 items-center gap-2.5 rounded-control px-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
    active
      ? "bg-selected font-medium text-ink"
      : muted
        ? "text-dim hover:bg-hover"
        : "text-ink-2 hover:bg-hover hover:text-ink"
  );

/**
 * 264px sidebar on sidebar tint. Items 34px, 14px text, 16px icons (stroke 1.8).
 * Active item: selected bg + 500 weight + CORAL icon. No left border bars.
 * Desktop: sticky under the 56px top bar, full viewport height; the panel
 * inside scrolls. Phones: rendered inside AppShell's left drawer.
 */
export function SidebarLink({
  item,
  href,
  active,
  muted,
  count,
}: {
  item: NavItem;
  href: string;
  active?: boolean;
  muted?: boolean;
  /** Things left to do on this page (Updates, Business info, Billing). */
  count?: number;
}) {
  const Icon = item.icon;
  const Logo = item.logo;
  return (
    <Link
      href={href}
      target={item.external ? "_blank" : undefined}
      rel={item.external ? "noopener noreferrer" : undefined}
      aria-current={active ? "page" : undefined}
      className={linkClass(active, muted)}
    >
      <span
        className="flex size-5 shrink-0 items-center justify-center"
        aria-hidden
      >
        {Logo ? (
          // Single-colour marks (Google's G) follow the icon colours: row text, coral when active.
          <Logo className={cn("size-[15px]", active && "text-coral")} />
        ) : item.tile && Icon ? (
          <span className="bg-coral flex size-[19px] items-center justify-center rounded-[5px] text-white">
            <Icon className="size-3.5" strokeWidth={2.2} />
          </span>
        ) : (
          Icon && (
            <Icon
              className={cn("size-4", active && "text-coral")}
              strokeWidth={active ? 2 : 1.8}
            />
          )
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {count ? (
        <span
          aria-label={`${count} to do`}
          className="border-warning bg-warning-soft text-ink ring-warning/25 ring-offset-surface inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded border px-1 text-[11px] font-semibold tabular-nums ring-2 ring-offset-1"
        >
          {count}
        </span>
      ) : (
        isNewNav(item.addedAt) && (
          <span className="bg-coral-soft text-coral-deep shrink-0 rounded px-1.5 py-px text-[11px] font-medium">
            New
          </span>
        )
      )}
      {item.external && (
        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      )}
      {item.adminOnly && (
        <Lock className="text-faint size-3.5 shrink-0" aria-label="Admins only">
          <title>Admins only</title>
        </Lock>
      )}
    </Link>
  );
}

/**
 * A labelled group (Grow, Sell, Tools, Settings) on the root panel: same 34px
 * row as a link, chevron on the right, click opens the group's own panel.
 * `active` while the current page lives inside the group, so after backing
 * out the viewer still sees where they are.
 */
export function SidebarGroupRow({
  group,
  active,
  count,
  newCount = 0,
  onOpen,
}: {
  group: NavGroup;
  active?: boolean;
  /** Things left to do across the group's pages. */
  count?: number;
  /** Pages in this group still marked "New". */
  newCount?: number;
  onOpen: () => void;
}) {
  const Icon = group.icon;
  return (
    <button type="button" onClick={onOpen} className={linkClass(active)}>
      <span
        className="flex size-5 shrink-0 items-center justify-center"
        aria-hidden
      >
        {Icon && (
          <Icon
            className={cn("size-4", active && "text-coral")}
            strokeWidth={active ? 2 : 1.8}
          />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">{group.label}</span>
      {count ? (
        <span
          aria-label={`${count} to do`}
          className="border-warning bg-warning-soft text-ink ring-warning/25 ring-offset-surface inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded border px-1 text-[11px] font-semibold tabular-nums ring-2 ring-offset-1"
        >
          {count}
        </span>
      ) : (
        newCount > 0 && (
          <span className="bg-coral-soft text-coral-deep shrink-0 rounded px-1.5 py-px text-[11px] font-medium">
            {newCount} new
          </span>
        )
      )}
      <ChevronRight className="text-faint size-3.5 shrink-0" aria-hidden />
    </button>
  );
}

/** Indented sub-page row right under a core item (Inbox › Contacts). 30px, no icon. */
export function SidebarChildLink({ label, href, active, onClick }: { label: string; href: string; active?: boolean; onClick?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-[30px] w-full shrink-0 items-center rounded-control pl-[38px] pr-2.5 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
        active ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink"
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </Link>
  );
}

/**
 * Desktop group row: hovering (or clicking / Enter) opens the group's pages
 * in a popover to the right, so picking a page is one move instead of a
 * slide in and a slide back. Phones keep the sliding panel (no hover there).
 */
export function SidebarGroupPopover({
  group,
  active,
  count,
  newCount = 0,
  children,
}: {
  group: NavGroup;
  active?: boolean;
  count?: number;
  newCount?: number;
  /** The group's SidebarLink rows. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon = group.icon;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={0}
        closeDelay={0}
        aria-label={`${group.label} pages`}
        className={cn(linkClass(active), "data-popup-open:bg-hover")}
      >
        <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
          {Icon && <Icon className={cn("size-4", active && "text-coral")} strokeWidth={active ? 2 : 1.8} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {count ? (
          <span
            aria-label={`${count} to do`}
            className="border-warning bg-warning-soft text-ink ring-warning/25 ring-offset-surface inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded border px-1 text-[11px] font-semibold tabular-nums ring-2 ring-offset-1"
          >
            {count}
          </span>
        ) : (
          newCount > 0 && (
            <span className="bg-coral-soft text-coral-deep shrink-0 rounded px-1.5 py-px text-[11px] font-medium">
              {newCount} new
            </span>
          )
        )}
        <ChevronRight className="text-faint size-3.5 shrink-0" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={14}
        className="w-[232px] gap-0.5 rounded-card border border-line bg-surface p-1.5 text-ink shadow-sm ring-0"
      >
        <span className="px-2.5 pt-1 pb-1.5 text-xs font-medium text-dim">{group.label}</span>
        <div className="flex flex-col gap-0.5" onClick={() => setOpen(false)}>
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Top row of a group panel: back arrow + the group's name. */
export function SidebarBackRow({
  label,
  onBack,
}: {
  label: string;
  onBack: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onBack}
      aria-label={`Back to all pages (${label})`}
      className={cn(linkClass(), "text-ink mb-1.5 font-medium")}
    >
      <span
        className="flex size-5 shrink-0 items-center justify-center"
        aria-hidden
      >
        <ChevronLeft className="size-4" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

const slide = {
  enter: (dir: number) => ({ x: dir > 0 ? "100%" : "-100%" }),
  center: { x: 0 },
  exit: (dir: number) => ({ x: dir > 0 ? "-100%" : "100%" }),
};

/**
 * The sliding area of the sidebar. One panel shows at a time, keyed by
 * `panelKey`; changing the key slides the old panel out and the new one in
 * (`dir` 1 = deeper, from the right; -1 = back, from the left). Each panel
 * scrolls on its own, so the footer under it stays put.
 */
export function SidebarPanels({
  panelKey,
  dir,
  children,
}: {
  panelKey: string;
  dir: 1 | -1;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <AnimatePresence initial={false} custom={dir} mode="popLayout">
        <motion.div
          key={panelKey}
          custom={dir}
          variants={slide}
          initial="enter"
          animate="center"
          exit="exit"
          transition={
            reduced
              ? { duration: 0 }
              : { type: "spring", duration: 0.3, bounce: 0 }
          }
          className="absolute inset-0 flex flex-col gap-0.5 overflow-y-auto px-3 py-4"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export const SidebarDivider = () => (
  <div className="bg-line mx-2.5 my-3 h-px shrink-0" />
);

/** Bottom "Contact support" row: opens the support request dialog (which renders the <button>). */
function SupportLink() {
  return (
    <RequestDialog>
      <span className={linkClass()}>
        <span
          className="flex size-5 shrink-0 items-center justify-center"
          aria-hidden
        >
          <CircleHelp className="size-4" strokeWidth={1.8} />
        </span>
        <span className="min-w-0 flex-1 truncate">Contact support</span>
      </span>
    </RequestDialog>
  );
}

export function Sidebar({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className="border-line bg-surface flex w-full flex-col self-start border-r md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)]"
    >
      {children}
      <div className="border-line shrink-0 border-t px-3 py-2">
        <SupportLink />
      </div>
    </nav>
  );
}

/** Helper: is this path the current page? Home ("" path) must match exactly. */
export function useIsActive() {
  const pathname = usePathname() ?? "";
  return (href: string, exact = false) => {
    const path = href.split("?")[0] ?? href;
    return exact
      ? pathname === path
      : pathname === path || pathname.startsWith(path + "/");
  };
}
