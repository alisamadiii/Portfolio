"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowUpRight, Building2, Sparkles } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { isAdminUser } from "@workspace/trpc/lib/authz-shared";
import { useCurrentUser } from "@workspace/auth/hooks/use-user";

import { APPS, appState } from "@/lib/apps";
import { useInstalledApps } from "@/hooks/use-installed-apps";
import { useEntitlement } from "@/hooks/use-plans";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";

import { BUSINESS_STEPS } from "@/components/agency/business-info-config";
import {
  doneCount,
  stepStatuses,
} from "@/components/agency/business-info/status";
import { useAgencyOptional } from "@/components/agency/use-agency";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ds/ui/button";
import { Card, TextLink } from "@/components/ds/ui/card";
import {
  SetupChecklist,
  type ChecklistItem,
} from "@/components/ds/ui/checklist";
import { IconTile, InfoStrip } from "@/components/ds/ui/misc";
import { installedDeliveryApps } from "@/components/orders/providers";
import { UptimeSummary } from "@/components/site-monitor/uptime-cards";

import { AddWebsiteCard } from "./add-website";
import { GithubRepoDialog } from "./github-repo-dialog";
import { AnalyticsSection } from "./home/analytics-section";
import { AttentionCard } from "./home/attention-card";
import { LeadsSection } from "./home/leads-section";
import { LocalRankSection } from "./home/local-rank-section";
import { McpPromo } from "./home/mcp-promo";
import { OrdersSection } from "./home/orders-section";
import { RangeMenu } from "./home/range-menu";
import { ReviewsSection } from "./home/reviews-section";
import { useHomeRange } from "./home/use-home-range";
import { ReplaceSourceDialog } from "./replace-source-dialog";
import { hostOf, SitePreview } from "./site-preview";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function HomePage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const project = useProject();
  const agency = useAgencyOptional();
  const user = useCurrentUser().data?.user ?? null;
  const { entitlement } = useEntitlement(projectId || undefined);
  const { installed, install, isPending } = useInstalledApps(projectId);
  const router = useRouter();
  // A just-created upload or placeholder site is hosted in the background
  // (org repo + Vercel). Until the row says hosted, re-read it every 3 s so
  // the preview appears without a refresh; polling stops on its own after.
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
  // Remember that this visit watched a publish: the first deploy can still be
  // building after hosting is set up, so the preview keeps waiting for it.
  const [sawPublishing, setSawPublishing] = useState(false);
  useEffect(() => {
    if (publishing) setSawPublishing(true);
  }, [publishing]);
  // Agency-hosted (our GitHub org + Vercel), or an upload not moved there yet:
  // Import a new version and the GitHub dialog.
  // Workspace without a site yet (source "none"): Home asks for one.
  const noWebsite = project?.source === "none";
  const agencyHosted =
    project?.source === "upload" ||
    (row?.hosted ?? false);

  const websiteUrl = project?.websiteUrl ?? null;
  // Site Monitor status inside the website card, once the site is monitored.
  const monitor = useQuery(
    trpc.siteMonitor.overview.queryOptions(
      { projectId },
      { enabled: !!websiteUrl, retry: false, staleTime: 60_000 }
    )
  );
  const sites = useQuery(
    trpc.websites.getMine.queryOptions(undefined, { enabled: !!websiteUrl })
  );
  // Local Rank is a core page: its Home section shows once a grid is set up.
  const localRank = useQuery(
    trpc.localRank.get.queryOptions(
      { projectId },
      { retry: false, staleTime: 5 * 60_000 }
    )
  );
  const site = sites.data?.find(
    (s) =>
      s.id.toLowerCase() === `${project?.owner}/${project?.repo}`.toLowerCase()
  );

  // Business info is free on every project.
  const info = useQuery(
    trpc.agency.businessInfo.get.queryOptions({ projectId })
  );
  const campaigns = useQuery(
    trpc.agency.campaigns.list.queryOptions({ projectId })
  );
  const infoDone = doneCount(
    stepStatuses(info.data ?? {}, campaigns.data ?? [], project?.name)
  );

  // GitHub projects without the App installed can't be edited: surface the
  // install link here (the editor shows its own overlay).
  const installation = useQuery(
    trpc.cms.repos.installationStatus.queryOptions(
      { projectId },
      { enabled: !!projectId && project?.source === "github" }
    )
  );

  const base = "";
  const firstName = user?.name?.split(" ")[0];

  const live = site?.status.up === true;
  const domainSet = Boolean(websiteUrl);
  const items: ChecklistItem[] = [
    {
      id: "live",
      title: "Your website is live",
      state: live ? "done" : "todo",
      href: noWebsite ? undefined : domainSet ? undefined : `${base}/settings`,
      meta:
        domainSet && !live
          ? sites.isPending
            ? "Checking…"
            : "Not reachable"
          : undefined,
    },
    {
      id: "domain",
      title: "Connect your domain",
      state: domainSet ? "done" : "todo",
      href: `${base}/settings`,
    },
    {
      id: "business-info",
      title: "Complete your business info",
      state: infoDone >= BUSINESS_STEPS.length ? "done" : "todo",
      meta: agency
        ? `${infoDone} of ${BUSINESS_STEPS.length} sections`
        : undefined,
      href: `${base}/business-info`,
    },
    {
      id: "leads",
      title: "Start getting leads from your website",
      state: installed.includes("leads") ? "done" : "todo",
      linkLabel: "Add Leads app",
      href: `${base}/apps`,
    },
  ];
  if (installation.data?.status === "missing") {
    items.unshift({
      id: "github",
      title: "Install the GitHub App on your repository",
      state: "active",
      description:
        "The editor can't read or publish your site until the app is installed.",
      action: installation.data.installUrl ? (
        <ButtonAnchor
          variant="primary"
          size="sm"
          href={installation.data.installUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Install GitHub App
        </ButtonAnchor>
      ) : (
        <span className="text-dim text-[13px]">
          Ask the repository owner to install it.
        </span>
      ),
    });
  } else {
    const firstTodo = items.find((i) => i.state === "todo");
    if (firstTodo) {
      firstTodo.state = "active";
      firstTodo.action = firstTodo.href ? (
        <ButtonLink variant="primary" size="sm" href={firstTodo.href}>
          {firstTodo.linkLabel ?? "Continue"}
        </ButtonLink>
      ) : undefined;
    }
  }

  // Dashboard sections, one per installed app that has numbers to show.
  const { range, setRange, days, leadsRange } = useHomeRange();
  const has = (id: (typeof installed)[number]) => installed.includes(id);
  const deliveryApps = installedDeliveryApps(installed);
  const showLeads = has("leads") && agency != null;
  const showReviews = has("google-reviews");
  const showLocalRank = Boolean(localRank.data?.config);
  const hasDashboard =
    showLeads ||
    has("analytics") ||
    deliveryApps.length > 0 ||
    showReviews ||
    showLocalRank;
  const allDone = items.every((i) => i.state === "done");

  const recommended = APPS.filter((a) => !installed.includes(a.id));
  const appsLabel = `${installed.length} ${installed.length === 1 ? "app" : "apps"} installed`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-dim text-[13px]">
            {format(new Date(), "EEEE, MMMM d")}
          </span>
          <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        {hasDashboard && <RangeMenu range={range} onChange={setRange} />}
      </div>

      <InfoStrip
        items={[
          {
            label: entitlement?.label ?? "—",
            value: (
              <Link
                href={`${base}/billing`}
                className="text-coral-text font-medium"
              >
                View plan
              </Link>
            ),
          },
          {
            label: websiteUrl
              ? hostOf(websiteUrl)
              : publishing
                ? "Publishing…"
                : "No domain yet",
            value: publishing && !websiteUrl ? (
              <span className="text-faint">—</span>
            ) : !websiteUrl ? (
              <Link
                href={`${base}/settings`}
                className="text-coral-text font-medium"
              >
                Add your domain
              </Link>
            ) : sites.isPending ? (
              <span className="text-faint">—</span>
            ) : live ? (
              <span className="text-success-text inline-flex items-center gap-1.5">
                <span className="bg-success size-[7px] rounded-full" />
                Online
                {site?.status.responseTimeMs != null &&
                  ` · ${site.status.responseTimeMs} ms`}
              </span>
            ) : (
              <span className="text-danger inline-flex items-center gap-1.5">
                <span className="bg-danger size-[7px] rounded-full" />
                Offline
              </span>
            ),
          },
          {
            label: appsLabel,
            value: (
              <Link
                href={`${base}/apps`}
                className="text-coral-text font-medium"
              >
                Browse apps
              </Link>
            ),
          },
        ]}
        trailing={
          <ButtonLink
            variant="ghost"
            href={`${base}/business-info`}
            icon={<Building2 className="size-4" />}
            className="text-ink hover:text-ink-2"
          >
            Edit business info
          </ButtonLink>
        }
      />

      <AttentionCard />

      <McpPromo />

      {noWebsite ? (
        <AddWebsiteCard projectId={projectId} />
      ) : (
        <Card className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
          <SitePreview
            projectId={projectId}
            websiteUrl={websiteUrl}
            publishing={publishing}
            waitForSite={sawPublishing}
          />
          <div className="flex flex-col gap-3">
            <span className="text-dim text-[13px]">Your website</span>
            <h2 className="text-xl font-semibold tracking-[-0.01em]">
              Change your site by describing it
            </h2>
            <p className="text-dim text-sm leading-relaxed">
              Tell the AI what to update, like new photos, prices or a new
              section, and see it on your site before you publish.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <ButtonLink
                variant="primary"
                href={`${base}/website`}
                icon={<Sparkles className="size-[15px]" />}
              >
                Edit with AI
              </ButtonLink>
              {websiteUrl && (
                <ButtonAnchor
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  trailingIcon={<ArrowUpRight className="size-3.5" />}
                >
                  View site
                </ButtonAnchor>
              )}
              {agencyHosted &&
                (project?.role == null || project.role === "full-access") && (
                  <ReplaceSourceDialog projectId={projectId} />
                )}
              {agencyHosted && (isAdminUser(user) || project?.ownerOrAdmin) && (
                <GithubRepoDialog projectId={projectId} />
              )}
            </div>
            {monitor.data?.state === "ok" && (
              <div className="mt-2">
                <UptimeSummary
                  site={monitor.data.site}
                  uptime={monitor.data.uptime}
                />
              </div>
            )}
          </div>
        </Card>
      )}

      {hasDashboard && (
        <div className="grid gap-5 xl:grid-cols-2">
          {showLeads && (
            <LeadsSection
              projectId={projectId}
              days={days}
              leadsRange={leadsRange}
            />
          )}
          {has("analytics") && (
            <AnalyticsSection projectId={projectId} range={range} />
          )}
          {deliveryApps.length > 0 && (
            <OrdersSection
              projectId={projectId}
              days={days}
              providers={deliveryApps}
            />
          )}
          {showReviews && <ReviewsSection projectId={projectId} />}
          {showLocalRank && <LocalRankSection projectId={projectId} />}
        </div>
      )}

      {!allDone && <SetupChecklist title="Getting started" items={items} />}

      {recommended.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">
              Recommended for your business
            </h2>
            <TextLink href={`${base}/apps`}>See all apps</TextLink>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {recommended.map((app) => {
              const state = appState(app, installed, entitlement);
              const Icon = app.icon;
              const Logo = app.logo;
              return (
                <Card key={app.id} className="flex flex-col gap-3 p-[18px]">
                  <div className="flex items-center gap-3">
                    <IconTile
                      size={36}
                      tone={
                        Logo
                          ? "brand"
                          : state === "locked"
                            ? "neutral"
                            : "solid"
                      }
                    >
                      {Logo ? (
                        <Logo className="size-[18px]" />
                      ) : (
                        <Icon className="size-[18px]" strokeWidth={1.8} />
                      )}
                    </IconTile>
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold">{app.name}</span>
                      <span
                        className={
                          state === "locked"
                            ? "text-dim text-xs"
                            : "text-success-text text-xs"
                        }
                      >
                        {state === "locked"
                          ? "Not in your plan"
                          : "Included in your plan"}
                      </span>
                    </div>
                  </div>
                  <p className="text-dim text-[13px] leading-normal">
                    {app.description}
                  </p>
                  {state === "locked" ? (
                    <ButtonLink
                      variant="dark"
                      size="sm"
                      href={`${base}/billing`}
                    >
                      Upgrade
                    </ButtonLink>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        install(app.id, {
                          onSuccess: () => router.push(`${base}/${app.path}`),
                        })
                      }
                      disabled={isPending}
                    >
                      Add
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
