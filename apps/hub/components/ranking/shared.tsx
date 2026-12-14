"use client";

import { Check } from "lucide-react";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { GoogleLogo } from "@/components/ds/brand-logos";

export type RankingData = RouterOutputs["ranking"]["get"];
export type RankingSectionData = RankingData["sections"][number];
export type RankingStepData = RankingSectionData["steps"][number];
export type RankingListingData = RankingData["listings"][number];

/** Progress ring: coral, green when complete. Size 28 (sections nav) or 64 (progress card). */
export function Ring({ done, total, size = 28, stroke = 3.5, children }: { done: number; total: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  const complete = total > 0 && done >= total;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-divider" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className={cn("transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none", complete ? "stroke-success" : "stroke-coral")}
        />
      </svg>
      {children && <span className="absolute inset-0 flex items-center justify-center">{children}</span>}
    </span>
  );
}

/**
 * The box at the start of every step row. Manual: empty (you tick it) or coral
 * with a check (done). Google: grey with a G, green check badge when Google
 * shows it done, dashed when Google isn't connected. Never clickable for Google.
 */
export function StepBox({
  step,
  canEdit,
  onToggle,
}: {
  step: RankingStepData;
  canEdit: boolean;
  onToggle?: () => void;
}) {
  if (step.source === "google") {
    const disconnected = step.status === "google-disconnected";
    const label = disconnected
      ? "Google checks this once it's connected"
      : step.done
        ? "Done, checked by Google"
        : "Not done yet, Google checks this for you";
    return (
      <span
        role="img"
        aria-label={label}
        title="Google checks this for you"
        className={cn(
          "relative flex size-5 shrink-0 items-center justify-center rounded-[5px]",
          disconnected ? "border-[1.5px] border-dashed border-ring-idle" : step.done ? "bg-success-tint" : "bg-google-tint"
        )}
      >
        {!disconnected && <GoogleLogo className="size-3" />}
        {step.done && (
          <span className="absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-success ring-2 ring-surface">
            <Check className="size-2 text-white" strokeWidth={3.5} />
          </span>
        )}
      </span>
    );
  }
  const box = (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-[5px]",
        step.done ? "bg-coral text-on-coral" : "border-[1.5px] border-ring-idle bg-surface"
      )}
    >
      {step.done && <Check className="size-[13px]" strokeWidth={3} />}
    </span>
  );
  if (!canEdit) return <span aria-label={step.done ? "Done" : "To do"}>{box}</span>;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={step.done}
      aria-label={step.title}
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      className="-m-1.5 rounded-[7px] p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
    >
      {box}
    </button>
  );
}

/** "Dec 7" */
export const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";

/** "3 hours ago" */
export function ago(iso: string | null) {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Logo square of a listing site (brand colors come from lib/ranking/compare). */
export function SiteLogo({ mono, bg, fg, size = 28 }: { mono: string; bg: string; fg: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-[6px] text-[10px] font-bold"
      style={{ width: size, height: size, background: bg, color: fg }}
    >
      {mono}
    </span>
  );
}
