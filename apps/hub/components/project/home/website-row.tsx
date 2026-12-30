"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { ArrowUpRight, Bot, Globe, Sparkles, Stamp } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import type { SitewatchSite, SitewatchUptime } from "@workspace/trpc/lib/sitewatch-shared";
import { cn } from "@workspace/ui/lib/utils";

import { JavablyTile } from "@/components/ds/brand-logos";
import { ButtonAnchor, ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";
import { JAVABLY_APP_URL } from "@/lib/apps";
import { track } from "@/lib/posthog";

import { hostOf } from "../site-preview";

const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Domain, live status and the two main buttons. Red when the site is down. */
export function WebsiteRow({
  websiteUrl,
  monitor,
  fallback,
  publishing,
  actions,
}: {
  websiteUrl: string | null;
  monitor: { site: SitewatchSite; uptime: SitewatchUptime } | null;
  /** websites.getMine's live check, when Site Monitor isn't watching the site. */
  fallback?: { up: boolean; checkedAt?: string | number | null } | null;
  publishing?: boolean;
  /** Replace / GitHub dialogs for agency-hosted sites. */
  actions?: ReactNode;
}) {
  const down = monitor ? monitor.site.uptimeStatus === "down" : fallback ? !fallback.up : false;
  const known = monitor ? monitor.site.uptimeStatus !== "unknown" : fallback != null;
  const since = monitor ? (down ? monitor.uptime.downSince : monitor.uptime.upSince) : null;
  const checked = monitor?.uptime.lastCheckAt ?? fallback?.checkedAt ?? null;

  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-inner bg-tile text-ink-3">
        <Globe className="size-[18px]" aria-hidden />
      </span>
      <div className="flex min-w-[200px] flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-medium">
          {websiteUrl ? hostOf(websiteUrl) : publishing ? "Publishing…" : "No domain yet"}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-dim">
          {!websiteUrl ? (
            <Link href="/settings" className="font-medium text-coral-text">
              Add your domain
            </Link>
          ) : !known ? (
            "Checking…"
          ) : (
            <>
              <span className={cn("size-[7px] rounded-full", down ? "bg-danger" : "bg-success")} aria-hidden />
              <span className={cn("font-medium", down ? "text-danger-text" : "text-success-text")}>{down ? "Down" : "Up"}</span>
              {since &&
                (down
                  ? ` since ${timeOfDay(since)}`
                  : ` for ${formatDistanceToNowStrict(parseISO(since))}`)}
              {checked && ` · checked ${formatDistanceToNowStrict(new Date(checked), { addSuffix: true })}`}
            </>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ButtonLink variant="primary" href="/website" icon={<Sparkles className="size-[15px]" aria-hidden />}>
          Edit with AI
        </ButtonLink>
        {websiteUrl && (
          <ButtonAnchor
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            trailingIcon={<ArrowUpRight className="size-3.5" aria-hidden />}
          >
            View site
          </ButtonAnchor>
        )}
        {actions}
      </div>
    </Card>
  );
}

function ToolTile({
  href,
  icon,
  name,
  text,
  status,
  onClick,
  external,
}: {
  href: string;
  /** Opens in a new tab (Javably). */
  external?: boolean;
  icon: ReactNode;
  name: string;
  text: string;
  status: ReactNode;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      onClick={onClick}
      className="flex min-w-0 items-center gap-3 rounded-card border border-line px-4 py-3 transition-colors hover:border-line-hover hover:bg-surface"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-inner bg-tile text-ink-3">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="truncate text-[13px] text-dim">{text}</span>
      </span>
      <span className="shrink-0 text-xs font-medium">{status}</span>
    </Link>
  );
}

/** Quiet tiles for the tools this client has. Replaces the gradient promo banners. */
export function YourTools({ showLoyalty, loyaltyPublished }: { showLoyalty: boolean; loyaltyPublished: boolean }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  // Javably is for the project's own owner only (2026-12-19).
  const showJavably = useProject()?.isOwner ?? false;
  const { data: connections } = useQuery(trpc.mcp.connections.queryOptions({ projectId }, { enabled: !!projectId }));
  const connected = (connections ?? []).length > 0;

  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-[13px] text-dim">Your tools</h2>
      <div className={cn("grid gap-3", (showJavably || showLoyalty) && "md:grid-cols-2", showJavably && showLoyalty && "lg:grid-cols-3")}>
        <ToolTile
          href="/mcp-servers"
          icon={<Bot className="size-4" aria-hidden />}
          name="Edit from ChatGPT and Claude"
          text="Ask for changes and preview them before they go live"
          status={
            connected ? (
              <span className="inline-flex items-center gap-1.5 text-success-text">
                <span className="size-1.5 rounded-full bg-success" aria-hidden />
                Connected
              </span>
            ) : (
              <span className="text-coral-text">Set up</span>
            )
          }
        />
        {showJavably && (
          <ToolTile
            href={JAVABLY_APP_URL}
            external
            onClick={() => projectId && track("javably_promo_clicked", { project_id: projectId, surface: "home" })}
            icon={<JavablyTile className="size-5 rounded" />}
            name="Javably"
            text="Answer every Google review in your voice"
            status={<span className="text-dim">Free with your plan</span>}
          />
        )}
        {showLoyalty && (
          <ToolTile
            href="/loyalty"
            icon={<Stamp className="size-4" aria-hidden />}
            name="Loyalty cards"
            text="A stamp card in Apple Wallet"
            status={
              loyaltyPublished ? (
                <span className="inline-flex items-center gap-1.5 text-success-text">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden />
                  Live
                </span>
              ) : (
                <span className="text-dim">Not set up</span>
              )
            }
          />
        )}
      </div>
    </section>
  );
}
