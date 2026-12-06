"use client";

import Link from "next/link";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";

type LeadRow = RouterOutputs["agency"]["leads"]["list"]["rows"][number];

/** Avatar initial + name, with the message or email under it (Home's latest leads). */
export function LeadNameCell({ lead, href }: { lead: LeadRow; href?: string }) {
  const label = lead.name || lead.email || lead.phone || `Lead #${lead.id}`;
  return (
    <span className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-tile text-[13px] font-semibold text-ink-3">{label.charAt(0).toUpperCase()}</span>
      <span className="flex min-w-0 flex-col">
        {href ? (
          <Link href={href} className="truncate text-sm font-medium text-ink" onClick={(e) => e.stopPropagation()}>
            {label}
          </Link>
        ) : (
          <span className="truncate text-sm font-medium text-ink">{label}</span>
        )}
        {lead.message ? <span className="line-clamp-1 max-w-[320px] text-xs text-dim">{lead.message}</span> : lead.email ? <span className="truncate text-xs text-dim">{lead.email}</span> : null}
      </span>
    </span>
  );
}
