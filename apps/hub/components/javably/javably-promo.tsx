"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ArrowRight } from "@/components/icon";
import { JavablyTile } from "@/components/ds/brand-logos";
import { useProjectId } from "@/hooks/use-repo";
import { track } from "@/lib/posthog";

/**
 * Javably promo card (Ali, 2026-12-13): Javably has no sidebar row; this card
 * at the bottom of the sidebar opens the hub's /javably page (Home has a quiet
 * tile in Your tools since 2026-12-19). Always shown (no close button), except
 * on /javably. Javably's gradient, the same in light and dark, dark text.
 */
type Surface = "home" | "sidebar";

function usePromo(surface: Surface) {
  const projectId = useProjectId();
  const onJavably = usePathname()?.startsWith("/javably") ?? false;
  const onClick = () => {
    if (projectId) track("javably_promo_clicked", { project_id: projectId, surface });
  };
  return { hidden: onJavably, onClick };
}

/** Small card pinned at the bottom of the sidebar, above Contact support. */
export function JavablySidebarCard() {
  const { hidden, onClick } = usePromo("sidebar");
  if (hidden) return null;

  return (
    <div className="shrink-0 px-3 pb-3">
      <div className="from-javably-glow to-javably-ember text-on-coral overflow-hidden rounded-card bg-linear-135">
        <Link
          href="/javably"
          onClick={onClick}
          className="flex items-center gap-2.5 p-3 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none focus-visible:ring-inset rounded-card"
        >
          <JavablyTile className="size-8 shrink-0 rounded-lg ring-2 ring-white/55" />
          <span className="flex min-w-0 flex-col">
            <span className="text-[13px] font-semibold">Javably</span>
            <span className="text-xs leading-snug opacity-80">Every review answered. Free with your plan.</span>
          </span>
        </Link>
      </div>
    </div>
  );
}
