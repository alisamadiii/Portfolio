"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Share, TrendingUp } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Spinner } from "@workspace/ui/components/spinner";
import { cn } from "@workspace/ui/lib/utils";

import { GoogleLogo } from "@/components/ds/brand-logos";
import { Button, ButtonAnchor } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState, IconTile } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";

import { CompareListings } from "./compare-listings";
import { CONNECT_PARAM, GooglePicker } from "./google-connect";
import { Ring, ago, type RankingData, type RankingStepData } from "./shared";
import { SectionsNav, TaskCard } from "./task-card";

const BANNER_KEY = "ranking-google-banner-later";

/**
 * Ranking (Business + Managed): the Local SEO checklist the agency works
 * through for this project. Admins tick steps and write notes (Agency view);
 * everyone else gets the same page read-only (Client view). Design:
 * client-hub-design/ranking-handoff/.
 */
export function RankingPage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.ranking.get.queryOptions({ projectId }));
  const [view, setView] = useState<"agency" | "client">("agency");
  const [section, setSection] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [connect, setConnect] = useQueryState(CONNECT_PARAM, parseAsString);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: trpc.ranking.get.queryKey({ projectId }) });
  const toggle = useMutation(trpc.ranking.step.toggle.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(e.message) }));
  const setNote = useMutation(trpc.ranking.step.setNote.mutationOptions({ onError: (e) => toast.error(e.message) }));
  const sync = useMutation(
    trpc.ranking.google.syncNow.mutationOptions({
      onSuccess: async () => {
        await invalidate();
        toast.success("Synced with Google.");
      },
      onError: (e) => toast.error(e.message),
    })
  );
  const disconnect = useMutation(trpc.ranking.google.disconnect.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(e.message) }));

  const data = query.data;
  // Open on the section of the Next up step.
  useEffect(() => {
    if (data && !section) setSection(data.next?.sectionId ?? data.sections[0]!.id);
  }, [data, section]);

  if (query.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-dim" />
      </div>
    );
  }
  if (query.error || !data) {
    return (
      <Card>
        <EmptyState
          icon={<TrendingUp className="size-5" />}
          title="Couldn't load Ranking"
          text={query.error?.message ?? "Try again in a moment."}
        />
      </Card>
    );
  }

  const canEdit = data.canEdit && view === "agency";
  const active = data.sections.find((s) => s.id === section) ?? data.sections[0]!;
  const onToggle = (step: RankingStepData) => {
    if (step.source !== "manual" || !canEdit) return;
    toggle.mutate({ projectId, stepId: step.id, done: !step.done });
  };

  return (
    <div className="flex flex-col gap-6">
      <Header
        data={data}
        view={view}
        setView={setView}
        onSync={() => sync.mutate({ projectId })}
        syncing={sync.isPending}
        onDisconnect={() => disconnect.mutate({ projectId })}
      />

      {!data.google.connected && <GoogleBanner onConnect={() => void setConnect("pick")} />}

      <div className="flex flex-wrap gap-4">
        {data.next && (
          <NextUp
            next={data.next}
            canEdit={canEdit}
            busy={toggle.isPending}
            onDone={() => toggle.mutate({ projectId, stepId: data.next!.stepId, done: true })}
          />
        )}
        <ProgressCard data={data} />
      </div>

      {data.google.connected && data.google.performance && <GoogleMonth perf={data.google.performance} />}

      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <SectionsNav sections={data.sections} active={active.id} onPick={setSection} />
        <TaskCard
          key={active.id}
          section={active}
          data={data}
          canEdit={canEdit}
          onToggle={onToggle}
          savingNote={setNote.isPending}
          onSaveNote={(stepId, note, done) =>
            setNote.mutate(
              { projectId, stepId, note },
              {
                onSuccess: async () => {
                  await invalidate();
                  done();
                },
              }
            )
          }
          onCompare={() => setComparing(true)}
        />
      </div>

      {comparing && <CompareListings data={data} canEdit={canEdit} onClose={() => setComparing(false)} />}
      {connect && <GooglePicker onClose={() => void setConnect(null)} />}
    </div>
  );
}

function Header({
  data,
  view,
  setView,
  onSync,
  syncing,
  onDisconnect,
}: {
  data: RankingData;
  view: "agency" | "client";
  setView: (v: "agency" | "client") => void;
  onSync: () => void;
  syncing: boolean;
  onDisconnect: () => void;
}) {
  const name = data.master.name || "your business";
  const share = async () => {
    await navigator.clipboard.writeText(window.location.href.split("?")[0]!);
    toast.success("Link copied. Anyone on this project sees the Client view.");
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <IconTile size={48}>
            <TrendingUp className="size-5" />
          </IconTile>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Ranking</h1>
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-dim">
              <span>Steps to help {name} show up higher on Google</span>
              <span aria-hidden>·</span>
              {data.google.connected ? (
                <>
                  <span className="flex items-center gap-1.5 text-success-text">
                    <span className="size-2 rounded-full bg-success" /> Google connected
                  </span>
                  <span className="text-faint">· synced {ago(data.google.syncedAt)}</span>
                  <button type="button" disabled={syncing} onClick={onSync} className="font-medium text-coral-text hover:underline disabled:opacity-50">
                    {syncing ? "Syncing…" : "Sync now"}
                  </button>
                  {data.canEdit && view === "agency" && (
                    <button type="button" onClick={onDisconnect} className="text-faint hover:text-ink hover:underline">
                      Disconnect
                    </button>
                  )}
                </>
              ) : (
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-faint" /> Google not connected
                </span>
              )}
            </p>
            {data.google.connected && data.google.lastError && (
              <p className="text-[13px] text-danger-text">Last sync failed: {data.google.lastError}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.canEdit && (
            <SegmentedTabs
              label="View"
              value={view}
              onChange={(v) => setView(v as "agency" | "client")}
              items={[
                { id: "agency", label: "Agency view" },
                { id: "client", label: "Client view" },
              ]}
            />
          )}
          <Button size="sm" icon={<Share className="size-3.5" />} onClick={() => void share()}>
            Share report
          </Button>
        </div>
      </div>
      <div role="tablist" aria-label="Ranking" className="flex gap-6 border-b border-line">
        <span role="tab" aria-selected className="-mb-px flex h-10 items-center border-b-2 border-coral text-sm font-medium text-ink">
          Local SEO
        </span>
        {["Website SEO", "Content"].map((t) => (
          <span key={t} role="tab" aria-selected={false} aria-disabled className="flex h-10 items-center gap-2 text-sm text-dim">
            {t}
            <span className="rounded bg-badge-neutral px-1.5 py-0.5 text-xs text-ink-3">Soon</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function GoogleBanner({ onConnect }: { onConnect: () => void }) {
  const [later, setLater] = useState(false);
  useEffect(() => {
    try {
      setLater(localStorage.getItem(BANNER_KEY) === "1");
    } catch {}
  }, []);
  if (later) return null;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-card border border-coral-line bg-next-row px-5 py-4">
      <span className="flex size-10 items-center justify-center rounded-[9px] border border-line bg-surface">
        <GoogleLogo className="size-5" />
      </span>
      <div className="flex min-w-[220px] flex-1 flex-col">
        <span className="text-sm font-semibold">Connect your Google Business Profile</span>
        <span className="text-[13px] text-dim">
          We&apos;ll check 13 steps for you straight from Google and show your calls, clicks and reviews every month.
        </span>
      </div>
      <div className="flex gap-2">
        <Button variant="dark" onClick={onConnect}>
          Connect Google
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setLater(true);
            try {
              localStorage.setItem(BANNER_KEY, "1");
            } catch {}
          }}
        >
          Later
        </Button>
      </div>
    </div>
  );
}

function NextUp({
  next,
  canEdit,
  busy,
  onDone,
}: {
  next: NonNullable<RankingData["next"]>;
  canEdit: boolean;
  busy: boolean;
  onDone: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-[999_1_520px] flex-wrap items-center justify-between gap-4 rounded-[12px] border border-coral-line bg-gradient-to-r from-next-row to-surface px-5 py-[18px]">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[11px] font-bold tracking-[0.08em] text-coral-text uppercase">
          Next up · <span className="normal-case">{next.sectionShort}</span>
        </span>
        <span className="text-lg font-semibold">{next.title}</span>
        {next.why && <span className="text-[13px] text-dim">{next.why}</span>}
      </div>
      {next.source === "manual" ? (
        canEdit && (
          <Button variant="dark" className="h-10" disabled={busy} icon={<Check className="size-4" />} onClick={onDone}>
            Mark done
          </Button>
        )
      ) : (
        <div className="flex flex-col items-end gap-1">
          <ButtonAnchor
            variant="dark"
            className="h-10"
            href="https://business.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            trailingIcon={<ArrowUpRight className="size-4" />}
          >
            Open Google profile
          </ButtonAnchor>
          <span className="text-xs text-dim">Ticks itself once Google shows it</span>
        </div>
      )}
    </div>
  );
}

function ProgressCard({ data }: { data: RankingData }) {
  const { done, total } = data.progress;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const { current, previous } = data.mapRank;
  // Lower is better on the map.
  const improved = current !== null && previous !== null && current < previous;
  const worse = current !== null && previous !== null && current > previous;
  return (
    <Card className="flex min-w-0 flex-[1_1_260px] items-center gap-4 px-5 py-4">
      <Ring done={done} total={total} size={64} stroke={9}>
        <span className="text-sm font-semibold tabular-nums">{pct}%</span>
      </Ring>
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold">
          {done} of {total} steps done
        </span>
        <span className="flex items-center gap-1 text-[13px] text-dim">
          Map rank {current ?? "—"}
          {previous !== null && current !== null && previous !== current && (
            <span className={cn("flex items-center gap-0.5", improved ? "text-success-text" : worse && "text-danger-text")}>
              · {improved ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />} from {previous}
            </span>
          )}
        </span>
      </div>
    </Card>
  );
}

function GoogleMonth({ perf }: { perf: NonNullable<Extract<RankingData["google"], { connected: true }>["performance"]> }) {
  const items = [
    { label: "Views on Google", now: perf.views, before: perf.prevViews },
    { label: "Calls", now: perf.calls, before: perf.prevCalls },
    { label: "Website clicks", now: perf.clicks, before: perf.prevClicks },
  ];
  return (
    <Card className="flex flex-col gap-3 px-5 py-4">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <GoogleLogo className="size-4" /> Google this month
        <span className="font-normal text-dim">· vs the same days last month</span>
      </span>
      <div className="grid gap-4 sm:grid-cols-3">
        {items.map((i) => {
          const diff = i.now - i.before;
          return (
            <div key={i.label} className="flex flex-col">
              <span className="text-[13px] text-dim">{i.label}</span>
              <span className="flex items-baseline gap-2">
                <span className="text-xl font-semibold tabular-nums">{i.now.toLocaleString()}</span>
                {diff !== 0 && (
                  <span className={cn("text-[13px]", diff > 0 ? "text-success-text" : "text-danger-text")}>
                    {diff > 0 ? "+" : ""}
                    {diff.toLocaleString()}
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
