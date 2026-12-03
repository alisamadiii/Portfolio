"use client";

import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Globe, LayoutDashboard, Rocket } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Padded } from "@/components/ds/layout/padded";
import { SidebarLink } from "@/components/ds/layout/sidebar";
import { VercelLogo } from "@/components/ds/brand-logos";
import { Card } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";
import { UnderlineTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import type { NavItem } from "@/lib/apps";

const NAV: NavItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, path: "vercel" },
  { id: "deployments", label: "Deployments", icon: Rocket, path: "vercel/deployments" },
  { id: "domains", label: "Domains", icon: Globe, path: "vercel/domains" },
];

/** Vercel pages: their own nav column next to the content (tabs on phones). */
export default function VercelLayout({ children }: { children: React.ReactNode }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const project = useQuery(trpc.vercel.project.queryOptions({ projectId }, { staleTime: 5 * 60_000, retry: false }));
  const active = NAV.slice().reverse().find((i) => pathname === `/${i.path}` || pathname.startsWith(`/${i.path}/`)) ?? NAV[0]!;

  if (project.isPending) {
    return (
      <Padded>
        <Skeleton className="h-[320px] rounded-card" />
      </Padded>
    );
  }
  if (!project.data) {
    return (
      <Padded>
        <Card>
          <EmptyState
            icon={<VercelLogo className="size-4" />}
            title="This site isn't on Vercel yet"
            text="Once the site's GitHub repo is linked to a Vercel project, its deploys and domains show up here."
          />
        </Card>
      </Padded>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Vercel"
        className="hidden w-[208px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface px-3 pt-6 md:flex"
      >
        <div className="flex items-center gap-2 px-2.5 pb-3">
          <VercelLogo className="size-3.5 shrink-0 text-ink" />
          <span className="truncate text-[13px] font-medium text-ink">{project.data.name}</span>
        </div>
        {NAV.map((i) => (
          <SidebarLink key={i.id} item={i} href={`/${i.path}`} active={i.id === active.id} />
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="px-4 pt-4 md:hidden">
          <UnderlineTabs
            label="Vercel"
            items={NAV.map((i) => ({ id: i.id, label: i.label }))}
            value={active.id}
            onChange={(id) => router.push(`/${NAV.find((i) => i.id === id)!.path}`)}
          />
        </div>
        <Padded>{children}</Padded>
      </div>
    </div>
  );
}
