"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, LayoutDashboard, Rocket, Server } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Padded } from "@/components/ds/layout/padded";
import { SidebarLink } from "@/components/ds/layout/sidebar";
import { Button, ButtonAnchor } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";
import { UnderlineTabs } from "@/components/ds/ui/tabs";
import { AddWebsite } from "@/components/project/add-website";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";
import type { NavItem } from "@/lib/apps";

const NAV: NavItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, path: "hosting" },
  { id: "deployments", label: "Deployments", icon: Rocket, path: "hosting/deployments" },
  { id: "domains", label: "Domains", icon: Globe, path: "hosting/domains" },
];

/** Hosting pages: their own nav column next to the content (tabs on phones). */
export default function HostingLayout({ children }: { children: React.ReactNode }) {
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
        <NotHosted projectId={projectId} />
      </Padded>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Hosting"
        className="hidden w-[208px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface px-3 pt-6 md:flex"
      >
        <div className="flex items-center gap-2 px-2.5 pb-3">
          <Server className="size-3.5 shrink-0 text-ink" />
          <span className="truncate text-[13px] font-medium text-ink">{project.data.name}</span>
        </div>
        {NAV.map((i) => (
          <SidebarLink key={i.id} item={i} href={`/${i.path}`} active={i.id === active.id} />
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="px-4 pt-4 md:hidden">
          <UnderlineTabs
            label="Hosting"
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

/** No hosting linked yet: publish it (no site / uploaded files) or ask us to link it (own GitHub repo). */
function NotHosted({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const current = useProject();
  const publish = useMutation(
    trpc.vercel.publish.mutationOptions({
      onSuccess: async () => {
        toast.success("Your site is published.");
        await queryClient.invalidateQueries();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  if (current?.source === "none") {
    return (
      <Card>
        <EmptyState
          icon={<Server className="size-4" />}
          title="Publish your website"
          text="This workspace has no website yet. Add one and it goes live on our hosting."
        />
        <div className="mx-auto max-w-[480px] px-6 pb-8">
          <AddWebsite
            projectId={projectId}
            onDone={() => void queryClient.invalidateQueries()}
          />
        </div>
      </Card>
    );
  }

  if (current?.source === "upload") {
    return (
      <Card>
        <EmptyState
          icon={<Server className="size-4" />}
          title="Not published yet"
          text="Your site's files are uploaded but not live yet. Publish it to put it on our hosting."
          action={
            current.ownerOrAdmin ? (
              <Button variant="primary" disabled={publish.isPending} onClick={() => publish.mutate({ projectId })}>
                {publish.isPending ? "Publishing…" : "Publish it"}
              </Button>
            ) : undefined
          }
        />
      </Card>
    );
  }

  const name = current?.name?.trim() || current?.repo || "my site";
  return (
    <Card>
      <EmptyState
        icon={<Server className="size-4" />}
        title="Not on our hosting yet"
        text="Your site's code lives in your GitHub repo and isn't on our hosting yet. We can link it for you."
        action={
          <ButtonAnchor
            variant="primary"
            href={`mailto:a@alisamadii.com?subject=${encodeURIComponent(`Link hosting for ${name}`)}`}
          >
            Link it
          </ButtonAnchor>
        }
      />
    </Card>
  );
}
