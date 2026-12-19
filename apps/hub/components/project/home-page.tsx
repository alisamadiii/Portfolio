"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import { useTRPC } from "@workspace/trpc/client";
import { isAdminUser } from "@workspace/trpc/lib/authz-shared";
import { useCurrentUser } from "@workspace/auth/hooks/use-user";

import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";

import { useAgencyOptional } from "@/components/agency/use-agency";

import { AddWebsiteCard } from "./add-website";
import { GithubRepoDialog } from "./github-repo-dialog";
import { AnnouncementCard, CriticalBanner, TodoCard } from "./home/alerts-ui";
import { LatestLeadsCard, VisitorsCard } from "./home/detail-cards";
import { RangeMenu } from "./home/range-menu";
import { ReplyChip, Sparkline, StatCards, UptimeBars } from "./home/stat-cards";
import { useHomeAlerts } from "./home/use-home-alerts";
import { useHomeRange } from "./home/use-home-range";
import { WebsiteRow, YourTools } from "./home/website-row";
import { ReplaceSourceDialog } from "./replace-source-dialog";

// Home (spec: client-hub-design/home-handoff/): what needs me (banner, To do,
// one new app), how the business is doing (4 number cards), then details.

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const formatDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
};

const DASH = <span className="text-faint">—</span>;

export function HomePage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const project = useProject();
  const agency = useAgencyOptional();
  const user = useCurrentUser().data?.user ?? null;
  const { range, setRange, leadsRange } = useHomeRange();

  // A just-created upload or placeholder site is hosted in the background
  // (org repo + Vercel). Until the row says hosted, re-read it every 3 s.
  const projects = useQuery(
    trpc.cms.repos.listMine.queryOptions(undefined, {
      enabled: !!projectId,
      refetchInterval: (query) => {
        const row = query.state.data?.find((p) => p.projectId === projectId);
        return row?.source === "upload" && !row.hosted ? 3000 : false;
      },
    })
  );
  const row = projects.data?.find((p) => p.projectId === projectId);
  const publishing = row?.source === "upload" && !row.hosted;
  const noWebsite = project?.source === "none";
  const agencyHosted = project?.source === "upload" || (row?.hosted ?? false);
  const websiteUrl = project?.websiteUrl ?? null;

  // Analytics: the selected period, plus 90 days for "Best week yet".
  const gaStatus = useQuery(trpc.analytics.status.queryOptions({ projectId }, { staleTime: 60_000 }));
  const gaConnected = gaStatus.data?.connected === true;
  const overview = useQuery(
    trpc.analytics.overview.queryOptions(
      { projectId, range },
      { enabled: gaConnected, retry: false, placeholderData: keepPreviousData, staleTime: 5 * 60_000 }
    )
  );
  const ninety = useQuery(
    trpc.analytics.overview.queryOptions(
      { projectId, range: "90d" },
      { enabled: gaConnected && overview.isSuccess, retry: false, staleTime: 30 * 60_000 }
    )
  );
  const gaCode = (overview.error as { data?: { code?: string } } | null)?.data?.code;
  const gaState = gaStatus.isPending || (gaConnected && overview.isPending)
    ? "loading"
    : !gaConnected
      ? "not-connected"
      : overview.isError
        ? gaCode === "PAYMENT_REQUIRED"
          ? "not-in-plan"
          : "reconnect"
        : "ready";

  const alerts = useHomeAlerts({ ninetyDay: ninety.data?.daily.map((d) => d.activeUsers) });

  // Leads: who's waiting, the latest 4, and the period's count once everyone's answered.
  const inboxOn = alerts.inboxAllowed;
  const attention = useQuery(trpc.inbox.attention.queryOptions({ projectId }, { enabled: inboxOn, retry: false }));
  const latest = useQuery(trpc.inbox.list.queryOptions({ projectId, filter: "all", limit: 4 }, { enabled: inboxOn, retry: false }));
  const leadStats = useQuery(
    trpc.agency.leads.stats.queryOptions(
      { projectId, ...leadsRange },
      { enabled: agency != null && attention.data?.needsReply === 0, retry: false, staleTime: 5 * 60_000 }
    )
  );

  const needsReply = attention.data?.needsReply ?? null;
  const k = overview.data?.kpis;
  const current = overview.data ? overview.data.daily.filter((d) => d.date >= overview.data.range.from) : [];
  const monitor = alerts.monitor;
  const fallback = alerts.site ? { up: alerts.site.status.up, checkedAt: alerts.site.status.checkedAt } : null;
  const down = monitor ? monitor.site.uptimeStatus === "down" : fallback ? !fallback.up : false;
  const firstName = user?.name?.split(" ")[0];

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5">
      {alerts.banner && <CriticalBanner alert={alerts.banner} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-dim">{format(new Date(), "EEEE, MMMM d")}</span>
          <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <RangeMenu range={range} onChange={setRange} />
      </div>

      {alerts.ready && <TodoCard todo={alerts.todo} setup={alerts.setup} onSnooze={alerts.snooze} />}

      {alerts.announcement && (
        <AnnouncementCard alert={alerts.announcement} onDismiss={() => alerts.dismiss(alerts.announcement!.id)} />
      )}

      <StatCards
        badges={alerts.badges}
        data={{
          leads: !inboxOn || needsReply == null
            ? { value: DASH }
            : needsReply > 0
              ? { value: needsReply, sub: <span className="text-warning-text">need a reply</span>, extra: <ReplyChip /> }
              : { value: leadStats.data?.leads ?? 0, sub: <span className="text-success-text">all answered</span> },
          visitors: k
            ? {
                value: k.activeUsers.current,
                sub: <span className="text-dim">{k.sessions.current} visits</span>,
                extra: <Sparkline values={current.map((d) => d.activeUsers)} />,
              }
            : { value: DASH },
          time: k
            ? {
                value: formatDuration(k.averageSessionDuration.current),
                sub: (
                  <span className="text-dim">
                    {k.sessions.current ? (k.screenPageViews.current / k.sessions.current).toFixed(1) : "—"} pages per visit
                  </span>
                ),
              }
            : { value: DASH },
          website: !websiteUrl
            ? { value: DASH, sub: <span className="text-dim">No domain yet</span> }
            : monitor
              ? {
                  value: down ? "Down" : monitor.site.uptimeStatus === "up" ? "Up" : DASH,
                  sub: down ? (
                    <span className="text-danger-text">
                      {monitor.uptime.downSince
                        ? `since ${new Date(monitor.uptime.downSince).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                        : "right now"}
                    </span>
                  ) : (
                    <span className="text-success-text">
                      {monitor.uptime.pct24h != null ? `${Math.round(monitor.uptime.pct24h * 10) / 10}%` : "—"}
                      {monitor.uptime.avgResponseMs != null && ` · ${Math.round(monitor.uptime.avgResponseMs)} ms`}
                    </span>
                  ),
                  extra: <UptimeBars slots={monitor.uptime.bar24h} />,
                }
              : fallback
                ? {
                    value: fallback.up ? "Up" : "Down",
                    sub: fallback.up ? (
                      <span className="text-success-text">
                        {alerts.site?.status.responseTimeMs != null ? `${alerts.site.status.responseTimeMs} ms` : "Online"}
                      </span>
                    ) : (
                      <span className="text-danger-text">Not reachable</span>
                    ),
                  }
                : { value: DASH },
        }}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <LatestLeadsCard
          items={latest.data?.items ?? []}
          state={!alerts.ready || (inboxOn && latest.isPending) ? "loading" : inboxOn && !latest.isError ? "ready" : "off"}
        />
        <VisitorsCard overview={overview.data} state={gaState} />
      </div>

      {noWebsite ? (
        <AddWebsiteCard projectId={projectId} />
      ) : (
        <WebsiteRow
          websiteUrl={websiteUrl}
          monitor={monitor}
          fallback={fallback}
          publishing={publishing}
          actions={
            <>
              {agencyHosted && (project?.role == null || project.role === "full-access") && (
                <ReplaceSourceDialog projectId={projectId} />
              )}
              {agencyHosted && (isAdminUser(user) || project?.ownerOrAdmin) && <GithubRepoDialog projectId={projectId} />}
            </>
          }
        />
      )}

      <YourTools
        showLoyalty={alerts.announcementDismissed || alerts.loyaltyPublished}
        loyaltyPublished={alerts.loyaltyPublished}
      />
    </div>
  );
}
