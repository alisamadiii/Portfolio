"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { roleAtLeast } from "@workspace/trpc/lib/authz-shared";
import { bestWeek, buildHomeAlerts, type HomeSignals } from "@workspace/trpc/lib/home/alerts-shared";
import { siteHost } from "@workspace/trpc/lib/sitewatch-shared";

import { useAgencyOptional } from "@/components/agency/use-agency";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";

const BAD_STATUSES = new Set(["past_due", "unpaid", "incomplete"]);

/**
 * Home's alerts (client-hub-design/home-handoff/SPEC-alerts.md): every source
 * Home reads, turned into banner / To do / badges / announcement by the pure
 * builder in lib/home/alerts-shared.ts. Each item only shows to roles that
 * can act on it (same rules as useAttention). `ninetyDay` = visitors per day
 * over the last 180 days (analytics.overview 90d), for "Best week yet".
 */
export function useHomeAlerts({ ninetyDay }: { ninetyDay?: number[] }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const project = useProject();
  const agency = useAgencyOptional();
  const role = project?.role ?? null;
  const fullAccess = role == null || role === "full-access";
  const canAnswer = role == null || roleAtLeast(role, "content-editor");
  const canBill = project?.ownerOrAdmin ?? false;
  const on = Boolean(projectId && project);
  const websiteUrl = project?.websiteUrl ?? null;

  const state = useQuery(trpc.home.state.queryOptions({ projectId }, { enabled: on }));
  const signals = useQuery(trpc.home.signals.queryOptions({ projectId }, { enabled: on, refetchInterval: 60_000 }));
  const monitor = useQuery(
    trpc.siteMonitor.overview.queryOptions({ projectId }, { enabled: on && !!websiteUrl, retry: false, staleTime: 60_000 })
  );
  const sites = useQuery(trpc.websites.getMine.queryOptions(undefined, { enabled: on && !!websiteUrl }));
  const site = sites.data?.find((s) => s.id.toLowerCase() === `${project?.owner}/${project?.repo}`.toLowerCase());
  const updates = useQuery(trpc.clientUpdates.list.queryOptions({ projectId }, { enabled: on && canAnswer }));
  const offer = useQuery(trpc.cms.subscription.offer.queryOptions({ projectId }, { enabled: on && canBill }));
  const subscription = useQuery(trpc.cms.subscription.getProject.queryOptions({ projectId }, { enabled: on && canBill }));
  const installation = useQuery(
    trpc.cms.repos.installationStatus.queryOptions({ projectId }, { enabled: on && project?.source === "github" })
  );

  const m = monitor.data;
  const monitored = m?.state === "ok" ? { site: m.site, uptime: m.uptime } : null;
  const live = site?.status.up === true || monitored?.site.uptimeStatus === "up";
  const down = monitored?.site.uptimeStatus === "down";
  const host = websiteUrl ? siteHost(websiteUrl) : null;

  // Setup: the steps behind "Setup n of m done". Undone ones are To do rows.
  const setup: NonNullable<HomeSignals["setup"]> = [];
  if (installation.data?.status === "missing") {
    setup.push({
      id: "github",
      title: "Install the GitHub App on your repository",
      body: "The editor can't read or publish your site until the app is installed",
      href: installation.data.installUrl ?? "/sites",
      external: Boolean(installation.data.installUrl),
      cta: "Install",
      done: false,
    });
  }
  setup.push({
    id: "domain",
    title: "Connect your domain",
    body: "Add your website address so we can watch it and show your numbers",
    href: "/settings",
    done: Boolean(websiteUrl),
  });
  setup.push({
    id: "live",
    title: "Your website isn't reachable",
    body: host ? `We couldn't open ${host}` : "Your website isn't live yet",
    href: "/site-monitor",
    cta: "Check",
    // A down site already shows as the banner; don't say it twice.
    done: live || down || !websiteUrl || sites.isPending,
  });
  setup.push({
    id: "leads",
    title: "Start getting leads from your website",
    body: "Forms and chats from your site land in your Inbox",
    href: "/inbox/contacts",
    cta: "Open Inbox",
    done: agency != null,
  });

  const sub = subscription.data?.subscription;
  const built = buildHomeAlerts(
    {
      site: websiteUrl
        ? {
            down,
            downSince: monitored?.uptime.downSince ?? null,
            domainExpiry: monitored?.site.domainExpiry ?? null,
            host,
          }
        : undefined,
      paymentFailed: !offer.data && sub != null && BAD_STATUSES.has(sub.status),
      offer: offer.data ? { planLabel: offer.data.planLabel, url: offer.data.url } : null,
      waitingLeads: canAnswer ? signals.data?.waitingLeads : [],
      openUpdates: (updates.data ?? []).filter((u) => !u.done),
      setup,
      firstGoogleLeadAt: signals.data?.firstGoogleLeadAt ?? null,
      bestWeek: ninetyDay ? bestWeek(ninetyDay) : false,
      newApp:
        fullAccess && signals.data && !signals.data.loyaltyPublished
          ? {
              id: "loyalty",
              title: "Loyalty cards in Apple Wallet",
              body: "Give customers a stamp card they keep on their phone, so they come back more often.",
              href: "/loyalty",
            }
          : null,
    },
    state.data ?? {}
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.home.state.queryKey({ projectId }) });
  const snooze = useMutation(trpc.home.snooze.mutationOptions({ onSuccess: refresh }));
  const dismiss = useMutation(trpc.home.dismiss.mutationOptions({ onSuccess: refresh }));

  const setupShown = setup.filter((s) => s.id !== "github");
  return {
    ...built,
    /** "Setup n of m done"; hidden once everything is done. */
    setup: { done: setupShown.filter((s) => s.done).length, total: setupShown.length },
    /** Ready to show (avoids the To do card flashing "all caught up"). */
    ready: state.isFetched && signals.isFetched,
    /** The announcement was dismissed: the app then lives in Your tools. */
    announcementDismissed: Boolean(state.data?.["new_app:loyalty"]?.dismissedAt),
    loyaltyPublished: signals.data?.loyaltyPublished ?? false,
    inboxAllowed: signals.data?.inbox ?? false,
    monitor: monitored,
    site,
    sitesPending: sites.isPending,
    snooze: (alertId: string) => snooze.mutate({ projectId, alertId }),
    dismiss: (alertId: string) => dismiss.mutate({ projectId, alertId }),
  };
}
