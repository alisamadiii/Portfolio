"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Reply } from "lucide-react";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Avatar, relative } from "@/components/inbox/shared";

type InboxItem = RouterOutputs["inbox"]["list"]["items"][number];
type Overview = RouterOutputs["analytics"]["overview"];

function DetailCard({ title, href, linkLabel, children }: { title: string; href: string; linkLabel: string; children: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-divider px-5 py-3.5">
        <h2 className="text-base font-semibold">{title}</h2>
        <Link href={href} className="inline-flex items-center gap-1 text-[13px] font-medium text-coral-text hover:text-coral-deep">
          {linkLabel}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {children}
    </Card>
  );
}

const when = (iso: string) => {
  const r = relative(iso);
  return r === "now" ? "now" : r.replace(" min", "m").replace(" h", "h").replace(" d", "d");
};

/** Last 4 people from the Inbox, each with a Reply. */
export function LatestLeadsCard({ items, state }: { items: InboxItem[]; state: "ready" | "loading" | "off" }) {
  return (
    <DetailCard title="Latest leads" href="/inbox" linkLabel="Open Inbox">
      {state === "loading" ? (
        <div className="h-[240px]" />
      ) : state === "off" || items.length === 0 ? (
        <p className="px-5 py-12 text-center text-[13px] text-dim">
          {state === "off" ? "The Inbox isn't in this site's plan." : "No leads yet. Share your site to get the first one."}
        </p>
      ) : (
        <ul>
          {items.slice(0, 4).map((it) => (
            <li key={it.key} className="flex items-center gap-3 border-b border-divider px-5 py-3 last:border-b-0">
              <Avatar name={it.name} size={36} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-medium">{it.name?.trim() || "Visitor"}</span>
                  <span className="shrink-0 text-xs text-faint">{when(it.at)}</span>
                </span>
                <span className="truncate text-[13px] text-dim">{it.preview || "—"}</span>
              </div>
              {it.channelLabel && <span className="hidden shrink-0 text-xs text-dim sm:inline">{it.channelLabel}</span>}
              <ButtonLink
                href={`/inbox?c=${encodeURIComponent(it.key)}`}
                size="sm"
                icon={<Reply className="size-3.5" aria-hidden />}
                className="shrink-0"
              >
                Reply
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
    </DetailCard>
  );
}

/** Area chart: coral line, soft fill, day labels under it. */
function AreaChart({ points }: { points: { date: string; value: number }[] }) {
  const max = Math.max(...points.map((p) => p.value), 1);
  const n = points.length;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 92;
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  // Up to 7 day labels, evenly spread.
  const step = Math.max(1, Math.ceil(n / 7));
  const labels = points.map((p, i) => ({ i, day: Number(p.date.slice(8, 10)) })).filter(({ i }) => i % step === 0 || i === n - 1);
  return (
    <div className="flex flex-col gap-1.5">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-[104px] w-full" aria-hidden>
        <polygon points={`0,100 ${line} 100,100`} fill="var(--color-coral)" fillOpacity="0.16" />
        <polyline points={line} fill="none" stroke="var(--color-coral)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="relative h-4 text-[11px] text-faint">
        {labels.map(({ i, day }) => (
          <span
            key={i}
            className="absolute -translate-x-1/2 tabular-nums first:translate-x-0 last:-translate-x-full"
            style={{ left: `${x(i)}%` }}
          >
            {day}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Visitors in the period: totals, the daily line, top 3 pages. */
export function VisitorsCard({
  overview,
  state,
}: {
  overview?: Overview;
  state: "ready" | "loading" | "not-connected" | "not-in-plan" | "reconnect";
}) {
  const current = overview ? overview.daily.filter((d) => d.date >= overview.range.from) : [];
  const pages = overview?.topPages.slice(0, 3) ?? [];
  const empty: Record<string, { text: string; cta: string; href: string }> = {
    "not-connected": { text: "Connect Google Analytics to see your visitors here.", cta: "Connect", href: "/analytics" },
    "not-in-plan": { text: "Analytics isn't in this site's plan.", cta: "View plan", href: "/settings/plan" },
    reconnect: { text: "Google Analytics needs to be reconnected.", cta: "Reconnect", href: "/analytics" },
  };
  const e = empty[state];

  return (
    <DetailCard title="Visitors" href="/analytics" linkLabel="Open Analytics">
      {state === "loading" ? (
        <div className="h-[240px]" />
      ) : e ? (
        <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <p className="text-[13px] text-dim">{e.text}</p>
          <ButtonLink href={e.href} size="sm" variant="primary">
            {e.cta}
          </ButtonLink>
        </div>
      ) : (
        <div className="flex flex-col gap-4 px-5 py-4">
          <div className="flex gap-5 text-sm text-dim">
            <span>
              <b className="text-[15px] font-semibold text-ink tabular-nums">{overview?.kpis.activeUsers.current ?? 0}</b> visitors
            </span>
            <span>
              <b className="text-[15px] font-semibold text-ink tabular-nums">{overview?.kpis.sessions.current ?? 0}</b> visits
            </span>
          </div>
          {current.length > 0 && <AreaChart points={current.map((d) => ({ date: d.date, value: d.activeUsers }))} />}
          <div className="flex flex-col">
            <span className="pb-1.5 text-[13px] text-dim">Top pages</span>
            {pages.length === 0 ? (
              <p className="border-t border-divider py-4 text-center text-[13px] text-faint">No page views in this period.</p>
            ) : (
              pages.map((p) => (
                <span key={p.path} className="flex justify-between gap-4 border-t border-divider py-2.5 text-[13px]">
                  <span className="min-w-0 truncate">{p.path}</span>
                  <span className="shrink-0 text-dim tabular-nums">{p.views}</span>
                </span>
              ))
            )}
          </div>
        </div>
      )}
    </DetailCard>
  );
}

