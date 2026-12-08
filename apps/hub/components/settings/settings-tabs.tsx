"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@workspace/ui/lib/utils";

import { useAttention } from "@/hooks/use-attention";
import { useProject } from "@/hooks/use-project";
import { settingsNav, settingsTabFor } from "@/lib/apps";

/**
 * The Settings tabs above every /settings page (General, Business info,
 * Updates, Templates, Members, Speed, Plan). Real routes; roles hide tabs the
 * same way they used to hide sidebar rows. Counts match the sidebar badge.
 */
export function SettingsTabs() {
  const pathname = usePathname() ?? "/settings";
  const project = useProject();
  const { counts } = useAttention();
  const items = settingsNav({
    members: project?.role == null || project.role === "full-access",
    projectSettings: project?.ownerOrAdmin ?? false,
  });
  const active = settingsTabFor(pathname, items)?.id;

  return (
    <nav
      aria-label="Settings"
      className="flex gap-6 border-b border-line max-md:overflow-x-auto max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
    >
      {items.map((t) => {
        const on = t.id === active;
        const count = counts?.[t.id];
        return (
          <Link
            key={t.id}
            href={`/${t.path}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "-mb-px flex h-10 shrink-0 items-center whitespace-nowrap border-b-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              on ? "border-coral font-medium text-ink" : "border-transparent text-dim hover:text-ink"
            )}
          >
            {t.label}
            {count ? <span className="ml-1.5 text-faint">{count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
