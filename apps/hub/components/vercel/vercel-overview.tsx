"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, GitBranch } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { PageHeader } from "@/components/ds/layout/page-header";
import { ButtonAnchor } from "@/components/ds/ui/button";
import { Card, CardHeader, TextLink } from "@/components/ds/ui/card";
import { DataTable } from "@/components/ds/ui/data-table";
import { InfoStrip } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { ago, CommitCell, DeployStatus, duration, Environment } from "./shared";

const FRAMEWORKS: Record<string, string> = { astro: "Astro", vite: "Vite", nextjs: "Next.js" };

/** Production deployment, project facts and the latest deploys. */
export function VercelOverview() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const overview = useQuery(
    trpc.vercel.overview.queryOptions(
      { projectId },
      { retry: false, refetchInterval: (q) => (q.state.data?.building ? 5000 : false) }
    )
  );

  if (overview.isPending) {
    return (
      <>
        <PageHeader title="Overview" />
        <Skeleton className="h-[220px] rounded-card" />
        <Skeleton className="h-[260px] rounded-card" />
      </>
    );
  }
  if (overview.isError) {
    return (
      <>
        <PageHeader title="Overview" />
        <Card className="px-6 py-6 text-[13px] text-dim">
          {handleCmsError(overview.error, "Couldn't load the project from Vercel.")}
        </Card>
      </>
    );
  }

  const { project, production: prod, domains, recent } = overview.data;
  const primary = domains[0] ?? null;
  return (
    <>
      <PageHeader
        title="Overview"
        description="Your website's hosting on Vercel. Every change you publish deploys here automatically."
        actions={
          primary && (
            <ButtonAnchor href={`https://${primary}`} target="_blank" rel="noreferrer">
              Visit
              <ArrowUpRight className="size-4" aria-hidden />
            </ButtonAnchor>
          )
        }
      />

      <Card>
        <CardHeader title="Production deployment" divided />
        {prod ? (
          <dl className="grid gap-x-8 gap-y-5 px-6 py-5 sm:grid-cols-2">
            <Fact label="Status">
              <DeployStatus state={prod.state} />
            </Fact>
            <Fact label="Created">
              {ago(prod.createdAt)}
              {prod.author && <span className="text-dim"> by {prod.author}</span>}
            </Fact>
            <Fact label="Domains">
              {domains.length ? (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {domains.map((d) => (
                    <a
                      key={d}
                      href={`https://${d}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-coral-text hover:underline"
                    >
                      {d}
                    </a>
                  ))}
                </span>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Source">
              <span className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1.5">
                  <GitBranch className="size-3.5 text-dim" aria-hidden />
                  {prod.branch ?? "—"}
                  {prod.commitSha && <span className="font-mono text-xs text-dim">{prod.commitSha.slice(0, 7)}</span>}
                </span>
                {prod.commitMessage && <span className="truncate text-dim">{prod.commitMessage.split("\n")[0]}</span>}
              </span>
            </Fact>
            <Fact label="Build time">{duration(prod)}</Fact>
            <Fact label="Deployment URL">
              {prod.url ? (
                <a href={prod.url} target="_blank" rel="noreferrer" className="break-all text-coral-text hover:underline">
                  {prod.url.replace("https://", "")}
                </a>
              ) : (
                "—"
              )}
            </Fact>
          </dl>
        ) : (
          <p className="px-6 py-5 text-[13px] text-dim">No production deployment yet.</p>
        )}
      </Card>

      <InfoStrip
        items={[
          { label: "Framework", value: project.framework ? (FRAMEWORKS[project.framework] ?? project.framework) : "Static files" },
          { label: "Node.js", value: project.nodeVersion ?? "—" },
          { label: "Production branch", value: project.productionBranch ?? "—" },
          { label: "Repository", value: project.repo ?? "—" },
          { label: "Last updated", value: ago(project.updatedAt) },
        ]}
      />

      <Card>
        <CardHeader title="Recent deployments" action={<TextLink href="/vercel/deployments">View all</TextLink>} divided />
        <DataTable
          columns={[
            { key: "status", header: "Status", width: "120px", cell: (d) => <DeployStatus state={d.state} /> },
            { key: "env", header: "Environment", width: "170px", cell: (d) => <Environment d={d} /> },
            { key: "commit", header: "Commit", cell: (d) => <CommitCell d={d} /> },
            { key: "created", header: "Created", width: "140px", align: "end", cell: (d) => <span className="text-[13px] text-dim">{ago(d.createdAt)}</span> },
          ]}
          rows={recent}
          rowKey={(d) => d.id}
          minWidth={640}
          empty="No deployments yet."
        />
      </Card>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[13px] text-dim">{label}</dt>
      <dd className="min-w-0 text-sm text-ink">{children}</dd>
    </div>
  );
}
