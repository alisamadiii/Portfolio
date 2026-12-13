import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

/** Rounded icon square. coral = included/active app, neutral = locked/empty states. */
export function IconTile({
  children,
  tone = "coral",
  size = 40,
}: {
  children: ReactNode;
  /**
   * solid = white icon on coral, our own apps. brand = white tile with a line
   * border, for full-color third-party logos.
   */
  tone?: "coral" | "solid" | "neutral" | "brand";
  size?: 32 | 36 | 40 | 48 | 56;
}) {
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[9px]",
        tone === "coral" && "bg-coral-soft text-coral-deep",
        tone === "solid" && "bg-coral text-white",
        tone === "neutral" && "bg-tile text-ink-3",
        tone === "brand" && "border border-line bg-surface text-ink"
      )}
    >
      {children}
    </span>
  );
}

/** 6px track, coral fill. */
export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div
      className={cn("h-1.5 overflow-hidden rounded-full bg-divider", className)}
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-coral"
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/** Centered empty state inside a card or table. */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-6 py-12 text-center">
      <IconTile tone="neutral">{icon}</IconTile>
      <span className="mt-1 text-[15px] font-semibold">{title}</span>
      <p className="max-w-[420px] text-[13px] leading-normal text-dim">{text}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Thin card of "fact + link" cells separated by dividers (plan · domain · status …). */
export function InfoStrip({
  items,
  trailing,
}: {
  items: { label: ReactNode; value: ReactNode }[];
  trailing?: ReactNode;
}) {
  return (
    <section className="flex flex-wrap items-stretch gap-px overflow-hidden rounded-card border border-line bg-divider">
      {items.map((it, i) => (
        <div
          key={i}
          className="flex min-w-0 max-w-full flex-[0_1_auto] flex-col gap-0.5 bg-surface px-4 py-3 whitespace-nowrap"
        >
          <span className="truncate text-[13px] text-ink">{it.label}</span>
          <span className="min-w-0 truncate text-[13px]">{it.value}</span>
        </div>
      ))}
      {trailing && (
        <div className="flex flex-[999] items-center justify-end bg-surface px-2 py-1">
          {trailing}
        </div>
      )}
    </section>
  );
}

/** KPI row: label 13 muted, value 24/600. Use "—" for unknown, never invent numbers. `dim` = not connected yet. */
export function KpiGrid({
  items,
  dim,
  bare,
}: {
  items: { label: string; value: string; sub?: ReactNode }[];
  dim?: boolean;
  /** No card border (when nested inside another card). */
  bare?: boolean;
}) {
  return (
    <section
      className={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px overflow-hidden bg-divider",
        !bare ? "rounded-card border border-line" : "rounded-[6px]",
        dim && "opacity-60"
      )}
    >
      {items.map((k) => (
        <div key={k.label} className="flex flex-col gap-1 bg-surface px-6 py-5">
          <span className="text-[13px] text-dim">{k.label}</span>
          <span className={cn("text-2xl font-semibold tracking-[-0.01em]", k.value === "—" && "text-faint")}>
            {k.value}
          </span>
          {k.sub && <span className="text-xs text-faint">{k.sub}</span>}
        </div>
      ))}
    </section>
  );
}

/** Small "A" tile with the first letter of a name (sites table, project switcher). */
export function LetterTile({
  name,
  size = 36,
  tone = "neutral",
  src,
}: {
  name: string;
  size?: 24 | 28 | 36 | 64;
  tone?: "neutral" | "ink";
  /** The business logo; replaces the letter when set. */
  src?: string | null;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small R2 logo, already optimized
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={cn(
          "shrink-0 border border-line bg-white object-contain",
          size <= 28 ? "rounded-[5px]" : size >= 64 ? "rounded-[12px]" : "rounded-[8px]"
        )}
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[8px] font-semibold",
        size <= 28 ? "rounded-[5px] text-xs" : size >= 64 ? "rounded-[12px] text-2xl" : "text-sm",
        tone === "ink" ? "bg-inverse text-on-inverse" : "bg-tile text-ink-3"
      )}
    >
      {(name.trim().replace(/^www\./i, "")[0] ?? "?").toUpperCase()}
    </span>
  );
}
