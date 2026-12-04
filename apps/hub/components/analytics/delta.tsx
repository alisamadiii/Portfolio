import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { pctChange } from "@workspace/trpc/lib/analytics-shared";
import { cn } from "@workspace/ui/lib/utils";

/** "+12%" / "-4.5%"; under 10% keeps one decimal so small moves don't read as 0. */
export const formatPct = (pct: number) => {
  const abs = Math.abs(pct);
  const text = abs >= 10 || abs === 0 ? Math.round(abs).toString() : abs.toFixed(1);
  return `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${text}%`;
};

/**
 * Change against the previous period. Green up, red down; `invert` flips that
 * for numbers where lower is better (bounce rate, search position). Nothing to
 * compare with (previous = 0) renders "—", never a made-up percentage.
 */
export function Delta({
  current,
  previous,
  invert,
  className,
}: {
  current: number;
  previous: number | null | undefined;
  invert?: boolean;
  className?: string;
}) {
  const pct = previous == null ? null : pctChange(current, previous);
  if (pct === null) return <span className={cn("text-xs text-faint", className)}>—</span>;
  const good = invert ? pct < 0 : pct > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
        pct === 0 ? "text-faint" : good ? "text-success-text" : "text-danger",
        className
      )}
    >
      {pct > 0 && <ArrowUpRight className="size-3.5" aria-hidden />}
      {pct < 0 && <ArrowDownRight className="size-3.5" aria-hidden />}
      {formatPct(pct)}
    </span>
  );
}
