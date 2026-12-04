"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ChevronDown, CircleHelp, Lock } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { isNewNav, type NavItem } from "@/lib/apps";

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
 * Desktop: sticky under the 56px top bar, full viewport height, scrolls on its
 * own. Phones: rendered inside AppShell's left drawer.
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
          <Logo className="size-[19px]" />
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

export function SidebarSection({
  label,
  children,
  open,
  onToggle,
  newCount = 0,
  animate = true,
}: {
  label?: string;
  children: ReactNode;
  /** Pages in this group still marked "New": shown as "N new" after the label. */
  newCount?: number;
  /** False while the saved open state is restored on load: no slide-in. */
  animate?: boolean;
  /** With onToggle: the label is a dropdown that shows or hides the rows. */
  open?: boolean;
  onToggle?: () => void;
}) {
  if (!label) return <>{children}</>;
  if (!onToggle) {
    return (
      <>
        <div className="text-dim shrink-0 px-2.5 pt-4 pb-1.5 text-xs font-medium">
          {label}
        </div>
        {children}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="rounded-control text-dim hover:bg-hover hover:text-ink-2 focus-visible:ring-coral mt-2.5 flex h-7 w-full shrink-0 items-center gap-1 px-2.5 text-left text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="min-w-0 truncate">{label}</span>
        {newCount > 0 && (
          <span className="bg-coral-soft text-coral-deep shrink-0 rounded px-1.5 py-px text-[11px] font-medium">
            {newCount} new
          </span>
        )}
        <span className="flex-1" />
        <ChevronDown
          className={cn(
            "size-3.5 transition-transform duration-200",
            !open && "-rotate-90"
          )}
          aria-hidden
        />
      </button>
      {!animate ? (
        open && <div className="flex shrink-0 flex-col gap-0.5">{children}</div>
      ) : (
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              // Clip only while the height animates (a settled wrapper can round
              // short of the 34px rows and shave the active row's corners).
              initial={{
                opacity: 0,
                height: 0,
                filter: "blur(4px)",
                overflow: "hidden",
              }}
              animate={{
                opacity: 1,
                height: "auto",
                filter: "blur(0px)",
                transitionEnd: { overflow: "visible", height: "auto" },
              }}
              exit={{
                opacity: 0,
                height: 0,
                filter: "blur(4px)",
                overflow: "hidden",
              }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              className="flex shrink-0 flex-col gap-0.5"
            >
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </>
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
      className="border-line bg-surface flex w-full flex-col gap-0.5 self-start overflow-y-auto border-r px-3 py-4 md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)]"
    >
      {children}
      <div className="min-h-6 flex-1" />
      <SupportLink />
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
