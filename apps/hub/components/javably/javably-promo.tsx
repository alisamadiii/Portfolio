"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ArrowRight } from "@/components/icon";
import { JavablyTile } from "@/components/ds/brand-logos";
import { useProjectId } from "@/hooks/use-repo";
import { track } from "@/lib/posthog";

/**
 * Javably promo cards (Ali, 2026-12-13): Javably has no sidebar row anymore;
 * a card on Home and one at the bottom of the sidebar open the hub's /javably
 * page. Always shown (no close button, Ali 2026-12-13), except on /javably. Both
 * use Javably's gradient, the same in light and dark, with dark text.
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

/** Home card, under the MCP promo. */
export function JavablyHomePromo() {
  const { hidden, onClick } = usePromo("home");
  if (hidden) return null;

  return (
    <section className="from-javably-glow to-javably-ember text-on-coral relative isolate overflow-hidden rounded-3xl bg-linear-135">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12]"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, white 1px, transparent 0)",
          backgroundSize: "18px 18px",
        }}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-6 py-5">
        <JavablyTile className="size-12 shrink-0 rounded-xl ring-[3px] ring-white/55" />
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <span className="text-[13px] font-medium opacity-75">Javably · Free with your plan</span>
          <p className="text-base font-semibold tracking-[-0.01em]">Every Google review, answered.</p>
          <p className="text-sm opacity-80">
            Replies in your voice to every review, old ones included, and your best reviews on your website.
          </p>
        </div>
        <Link
          href="/javably"
          onClick={onClick}
          className="bg-night text-on-night rounded-control inline-flex h-9 shrink-0 items-center gap-1.5 px-4 text-sm font-semibold transition hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          See how it works
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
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
