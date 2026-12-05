"use client";

import { useQuery } from "@tanstack/react-query";
import { Code2 } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { AiPromptBlock, CopyBlock } from "@/components/agency/install-snippet";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { useProjectId } from "@/hooks/use-repo";
import { gaPrompt, gtagSnippet } from "@/lib/embed-prompts";

/** The project's tag + whether the live site carries it. Re-checked every five minutes or on demand. */
export const useTagQuery = () => {
  const trpc = useTRPC();
  const projectId = useProjectId();
  return useQuery(
    trpc.analytics.tag.queryOptions({ projectId }, { enabled: !!projectId, retry: false, staleTime: 5 * 60_000 })
  );
};

const siteHost = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * "Install the tag": the gtag snippet for this site's property with a copy
 * button, a prompt for AI editors, and whether the homepage already has it.
 * Shown prominently until the tag is found, then tucked under the reports.
 */
export function TagCard({ tag }: { tag: ReturnType<typeof useTagQuery> }) {
  if (tag.isPending) return <Skeleton className="h-24 w-full rounded-card" />;
  if (tag.isError) return null;
  const { measurementId, websiteUrl, detected, searchConsole } = tag.data;
  const host = siteHost(websiteUrl);

  return (
    <Card className={cn(detected !== true && "border-coral shadow-[0_0_0_3px_var(--color-coral-soft)]")}>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Install the Analytics tag
            {detected === true ? (
              <Badge tone="success" dot>
                Tag found on {host}
              </Badge>
            ) : detected === false ? (
              <Badge tone="warning" dot>
                Tag not found yet
              </Badge>
            ) : null}
          </span>
        }
        divided
        action={
          websiteUrl && measurementId ? (
            <Button size="sm" variant="ghost" disabled={tag.isFetching} onClick={() => void tag.refetch()}>
              {tag.isFetching ? "Checking…" : "Re-check"}
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4 px-6 py-5 text-sm">
        {!measurementId ? (
          <p className="text-dim">
            Add this site&apos;s website address in Settings and the tag appears here.
          </p>
        ) : (
          <>
            <p className="text-dim">
              <span className="font-medium text-ink">Paste this before &lt;/head&gt; on every page.</span>{" "}
              Traffic shows up here within a day of the tag going live
              {searchConsole === "connected"
                ? ", and Search Console is connected through it."
                : ". Search Console connects itself once the tag is found."}
            </p>
            <CopyBlock code={gtagSnippet(measurementId)} />
            <div className="flex items-center gap-2 text-[13px] text-dim">
              <Code2 className="size-4" />
              Tag ID <span className="font-mono text-ink">{measurementId}</span>
            </div>
            <AiPromptBlock prompt={gaPrompt({ measurementId })} />
          </>
        )}
      </div>
    </Card>
  );
}
