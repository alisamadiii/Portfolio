"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, FileText, Hand, Megaphone, MessageCircle, Search, Sparkles } from "lucide-react";
import { parseAsInteger, useQueryState } from "nuqs";

import { useTRPC } from "@workspace/trpc/client";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@workspace/ui/components/dropdown-menu";
import { cn } from "@workspace/ui/lib/utils";

import { Button, ButtonLink } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { IconTile, KpiGrid } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { InboxBar, InboxBody } from "./inbox-shell";
import { formatMoney } from "./shared";

// Insights: leads and AI chat numbers for the range, where leads come from,
// the lead → paying job funnel, and what the AI couldn't answer. Real data
// only; unknowns read "—".

const RANGES = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
] as const;

const fmtMs = (ms: number) => {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "< 1 min";
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 6) / 10;
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
};

export function InsightsTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [days, setDays] = useQueryState("days", parseAsInteger.withDefault(30));
  const q = useQuery(trpc.inbox.insights.queryOptions({ projectId, days }, { placeholderData: keepPreviousData }));
  const d = q.data;
  const n = (v: number | null | undefined) => (d && v != null ? String(v) : "—");
  const sources = d
    ? ([
        { key: "chat", label: "AI chat", icon: <MessageCircle className="size-3.5" />, count: d.bySource.chat },
        { key: "organic", label: "Organic search", icon: <Search className="size-3.5" />, count: d.bySource.organic },
        { key: "ads", label: "Ads", icon: <Megaphone className="size-3.5" />, count: d.bySource.ads },
        { key: "forms", label: "Website forms & direct", icon: <FileText className="size-3.5" />, count: d.bySource.forms },
        { key: "manual", label: "Added by hand", icon: <Hand className="size-3.5" />, count: d.bySource.manual },
      ] as const).filter((s) => s.count > 0)
    : [];
  const max = Math.max(1, ...sources.map((s) => s.count));
  const funnel = d
    ? [
        { label: "Leads", value: d.funnel.leads, tone: "bg-coral" },
        { label: "Contacted", value: d.funnel.contacted, tone: "bg-coral" },
        { label: "Booked", value: d.funnel.booked, tone: "bg-coral" },
        { label: "Won", value: d.funnel.won, tone: "bg-success" },
      ]
    : [];
  const funnelMax = Math.max(1, d?.funnel.leads ?? 0);

  return (
    <>
      <InboxBar
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" trailingIcon={<ChevronDown className="size-3.5" />}>{RANGES.find((r) => r.days === days)?.label ?? `Last ${days} days`}</Button>} />
            <DropdownMenuContent align="end">
              {RANGES.map((r) => (
                <DropdownMenuItem key={r.days} onClick={() => void setDays(r.days)}>{r.label}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      <InboxBody className={cn("transition-opacity", q.isPlaceholderData && "opacity-60")}>
        {q.isError && <p className="text-[13px] text-dim">{handleCmsError(q.error, "Couldn't load insights.")}</p>}
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-dim">Leads</span>
          <KpiGrid
            dim={!d}
            items={[
              { label: "Leads", value: n(d?.leads) },
              { label: "From AI chat", value: n(d?.fromChat) },
              { label: "Organic", value: n(d?.organic) },
              { label: "Won revenue", value: d ? formatMoney(d.wonCents) : "—" },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-dim">AI chat</span>
          <KpiGrid
            dim={!d}
            items={[
              { label: "Conversations", value: n(d?.conversations) },
              { label: "Answered by AI", value: n(d?.answeredByAi) },
              { label: "Handed to you", value: n(d?.handed) },
              { label: "Avg. time to reply", value: d?.avgReplyMs != null ? fmtMs(d.avgReplyMs) : "—" },
            ]}
          />
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card>
            <CardHeader title="Where leads come from" />
            <div className="flex flex-col gap-4 px-6 pb-6">
              {!sources.length && <p className="text-[13px] text-dim">{d ? "No leads in this range yet." : "—"}</p>}
              {sources.map((s) => (
                <div key={s.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="inline-flex items-center gap-2 text-ink-3">{s.icon} {s.label}</span>
                    <span className="font-semibold">{s.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                    <div className={cn("h-full rounded-full", s.key === "chat" ? "bg-coral" : s.key === "organic" ? "bg-coral/70" : "bg-ink/25")} style={{ width: `${(s.count / max) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="From lead to paying job" />
            <div className="flex flex-col gap-4 px-6 pb-6">
              <div className="grid grid-cols-4 gap-4">
                {(funnel.length ? funnel : ["Leads", "Contacted", "Booked", "Won"].map((label) => ({ label, value: null, tone: "bg-coral" }))).map((f) => (
                  <div key={f.label} className="flex flex-col gap-1.5">
                    <span className="text-[13px] text-dim">{f.label}</span>
                    <span className={cn("text-2xl font-semibold tracking-[-0.01em]", f.value == null && "text-faint")}>{f.value == null ? "—" : f.value}</span>
                    <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div className={cn("h-full rounded-full", f.tone)} style={{ width: `${f.value ? Math.max(4, (f.value / funnelMax) * 100) : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[13px] text-dim">Mark people as Contacted, Booked and Won in Contacts to see this fill in.</p>
            </div>
          </Card>
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-4">
            <IconTile><Sparkles className="size-[18px]" /></IconTile>
            <div className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{d ? `${d.unanswered} ${d.unanswered === 1 ? "question" : "questions"} the AI couldn't answer` : "Questions the AI couldn't answer"}</span>
              <span className="text-[13px] text-dim">Add the answers once and it will handle them next time.</span>
            </div>
          </div>
          <ButtonLink href="/inbox/setup/knowledge#unanswered">Teach the AI</ButtonLink>
        </Card>
      </InboxBody>
    </>
  );
}
