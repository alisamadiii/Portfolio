"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ChevronDown, CircleHelp, Lock } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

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
  locked,
}: {
  item: NavItem;
  href: string;
  active?: boolean;
  muted?: boolean;
  /** Things left to do on this page (Updates, Business info, Billing). */
  count?: number;
  /** Paid page on a project without a monthly plan: a lock at the end of the row. */
  locked?: boolean;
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
      {item.adminOnly ? (
        <Lock className="text-faint size-3.5 shrink-0" aria-label="Admins only">
          <title>Admins only</title>
        </Lock>
      ) : (
        locked && (
          <Lock className="text-faint size-3.5 shrink-0" aria-label="Needs a plan">
            <title>Needs a plan</title>
          </Lock>
        )
      )}
    </Link>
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
 * A labelled group (Sell, SEO): same 34px row as a link with a chevron; a
 * click expands its pages inline under it (height animation). Shut, the row
 * carries the group's to-do count or "N new"; open, the rows carry their own.
 * `active` while the current page lives inside the group. `animate` is off
 * until the saved open groups are restored, so a reload doesn't animate.
 */
export function SidebarGroup({
  group,
  open,
  onToggle,
  active,
  count,
  newCount = 0,
  animate = true,
  children,
}: {
  group: NavGroup;
  open: boolean;
  onToggle: () => void;
  active?: boolean;
  /** Things left to do across the group's pages. */
  count?: number;
  /** Pages in this group still marked "New". */
  newCount?: number;
  animate?: boolean;
  /** The group's SidebarLink rows. */
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const Icon = group.icon;
  const rows = <div className="flex flex-col gap-0.5 pl-3">{children}</div>;
  return (
    <div className="flex shrink-0 flex-col gap-0.5">
      <button type="button" onClick={onToggle} aria-expanded={open} className={linkClass(active && !open)}>
        <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
          {Icon && <Icon className={cn("size-4", active && "text-coral")} strokeWidth={active ? 2 : 1.8} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {!open &&
          (count ? (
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
          ))}
        <ChevronDown
          className={cn("text-faint size-3.5 shrink-0 transition-transform duration-200", !open && "-rotate-90")}
          aria-hidden
        />
      </button>
      {!animate ? (
        open && rows
      ) : (
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              // Clip only while the height animates (a settled wrapper can round
              // short of the 34px rows and shave the active row's corners).
              initial={{ opacity: 0, height: 0, filter: "blur(4px)", overflow: "hidden" }}
              animate={{ opacity: 1, height: "auto", filter: "blur(0px)", transitionEnd: { overflow: "visible", height: "auto" } }}
              exit={{ opacity: 0, height: 0, filter: "blur(4px)", overflow: "hidden" }}
              transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.3, bounce: 0 }}
            >
              {rows}
            </motion.div>
          )}
        </AnimatePresence>
      )}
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

/**
 * The nav: `children` scroll, `footer` (a promo card) and Contact support stay
 * pinned under them.
 */
export function Sidebar({
  label,
  footer,
  children,
}: {
  label: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className="border-line bg-surface flex w-full flex-col self-start border-r md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)]"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-4">{children}</div>
      {footer}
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
