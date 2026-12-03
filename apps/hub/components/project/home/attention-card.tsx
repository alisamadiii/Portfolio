"use client";

import { ArrowRight, ArrowUpRight, TriangleAlert } from "@/components/icon";
import { Badge } from "@/components/ds/ui/badge";
import { ButtonAnchor, ButtonLink } from "@/components/ds/ui/button";
import { useAttention } from "@/hooks/use-attention";

/**
 * "Needs your attention": what the client still has to finish (billing, open
 * Updates, business info). No dismiss; it goes away once the work is done.
 */
export function AttentionCard() {
  const { items } = useAttention();
  if (!items.length) return null;

  return (
    <section className="rounded-card border-warning/45 bg-warning-soft overflow-hidden border">
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <span className="bg-warning text-ink flex size-8 shrink-0 items-center justify-center rounded-lg">
          <TriangleAlert className="size-4" />
        </span>
        <h2 className="text-ink text-base font-semibold">Needs your attention</h2>
        <span className="border-warning bg-surface text-ink ring-warning/25 ring-offset-warning-soft inline-flex h-5 min-w-5 items-center justify-center rounded border px-1.5 text-xs font-semibold tabular-nums ring-2 ring-offset-1">
          {items.length}
        </span>
      </div>
      <ul className="flex flex-col gap-2 px-3 pb-3">
        {items.map((item, i) => {
          const variant = i === 0 ? "primary" : "outline";
          return (
            <li
              key={item.id}
              className="bg-surface border-line rounded-inner flex flex-wrap items-center gap-x-4 gap-y-3 border px-4 py-3"
            >
              <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
                <p className="text-ink flex flex-wrap items-center gap-2 text-sm font-medium">
                  {item.title}
                  {item.urgent && <Badge tone="coral">Urgent</Badge>}
                </p>
                <p className="text-dim text-[13px]">{item.detail}</p>
              </div>
              {item.external ? (
                <ButtonAnchor
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  size="sm"
                  variant={variant}
                  className="w-full sm:w-auto"
                >
                  {item.cta}
                  <ArrowUpRight className="size-3.5" />
                </ButtonAnchor>
              ) : (
                <ButtonLink href={item.href} size="sm" variant={variant} className="w-full sm:w-auto">
                  {item.cta}
                  <ArrowRight className="size-3.5" />
                </ButtonLink>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
