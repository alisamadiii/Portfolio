"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Code, Download, Lock } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";

import { Padded } from "@/components/ds/layout/padded";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";
import { CodeBrowser } from "@/components/source-code/code-browser";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/**
 * Source Code: clients who bought Website Setup own their code and can
 * browse or download it any time. It's the project's own repo in the private
 * GitHub org (the one Vercel deploys from).
 */
export function SourceCodePage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useQuery(trpc.project.sourceCodeRepo.queryOptions({ projectId }, { retry: false }));

  const download = useMutation(
    trpc.project.downloadSourceCode.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (error) => toast.error(handleCmsError(error, "Couldn't prepare the download.")),
    })
  );

  const header = (
    <PageHeader title="Source Code" description="Your website's full code. It's yours, download it whenever you want." />
  );

  // Blank full-bleed canvas while loading, so no heading flashes before the browser.
  if (status.isPending) return <div className="flex-1 bg-surface" />;
  if (status.isError) {
    return (
      <Padded>
        {header}
        <Card>
          <EmptyState
            icon={<Lock className="size-5" />}
            title="Source code isn't available"
            text={handleCmsError(status.error, "Couldn't load your source code.")}
          />
        </Card>
      </Padded>
    );
  }

  const { repo } = status.data;

  if (!repo) {
    return (
      <Padded>
        {header}
        <Card>
          <EmptyState
            icon={<Code className="size-5" />}
            title="Your code is being prepared"
            text="It shows up here after your site's next update. Check back soon."
          />
        </Card>
      </Padded>
    );
  }

  // Linked: the code browser fills the page edge to edge (like the calendar);
  // the page actions sit in its top bar.
  return (
    <CodeBrowser
      projectId={projectId}
      footer={repo.pushedAt && `Updated ${formatDistanceToNow(parseISO(repo.pushedAt), { addSuffix: true })}`}
      actions={
        <Button
          size="sm"
          variant="primary"
          icon={<Download className="size-3.5" />}
          disabled={download.isPending}
          onClick={() => download.mutate({ projectId })}
        >
          {download.isPending ? "Preparing…" : "Download .zip"}
        </Button>
      }
    />
  );
}
