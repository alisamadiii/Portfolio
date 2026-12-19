"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";

import { DocumentTitle } from "@/components/document-title";
import { JavablyTile } from "@/components/ds/brand-logos";
import { Padded } from "@/components/ds/layout/padded";
import { Button } from "@/components/ds/ui/button";
import { JavablyIntro } from "@/components/javably/javably-page";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";
import { track } from "@/lib/posthog";

/**
 * /javably: Javably (www.javably.com) inside the hub (2026-12-19). The api
 * creates or links the person's Javably account from their own sign-in
 * (javably.open) and returns a one-time sign-in URL for the frame. Javably
 * keeps its own (partitioned) session; the hub's never leaves the hub. "Open in
 * new tab" asks for another one-time link. Falls back to the intro page.
 * Only the project's owner gets it (2026-12-19): admins and members go Home.
 */
export function JavablyPage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const router = useRouter();
  const project = useProject();
  const isOwner = project?.isOwner ?? false;
  const open = useMutation(trpc.javably.open.mutationOptions());
  const newTab = useMutation(trpc.javably.open.mutationOptions());
  const [loaded, setLoaded] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (project && !isOwner) router.replace("/");
  }, [project, isOwner, router]);

  useEffect(() => {
    if (started.current || !isOwner || !projectId) return;
    started.current = true;
    open.mutate({ projectId }, {
      onSuccess: (r) => {
        if (r.url && projectId) track("javably_opened", { project_id: projectId });
      },
    });
  }, [open, projectId, isOwner]);

  const data = open.data;
  if (open.isError || (data && !data.url)) {
    return (
      <Padded>
        <JavablyIntro notice={open.isError ? `We couldn't open Javably here: ${open.error.message}` : undefined} />
      </Padded>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DocumentTitle title="Javably" />
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line bg-surface px-4">
        <JavablyTile className="size-6 shrink-0 rounded-md" />
        <span className="text-sm font-semibold">Javably</span>
        <span className="text-[13px] text-dim max-sm:hidden">Free with your plan</span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          disabled={newTab.isPending}
          trailingIcon={<ArrowUpRight className="size-3.5" aria-hidden />}
          onClick={() => {
            // Open inside the click (popup blockers), then send it a fresh one-time link:
            // the frame's Javably session isn't shared with a top-level tab.
            const tab = window.open("about:blank", "_blank");
            newTab.mutate(
              { projectId, next: "/app/reviews" },
              {
                onSuccess: (r) => {
                  if (tab && r.url) tab.location.href = r.url;
                  else tab?.close();
                },
                onError: () => tab?.close(),
              }
            );
          }}
        >
          Open in new tab
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 bg-canvas">
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-[13px] text-dim" role="status">
            Opening Javably…
          </div>
        )}
        {data?.url && (
          <iframe
            title="Javably"
            src={data.url}
            allow="clipboard-write"
            onLoad={() => setLoaded(true)}
            className="hub-light absolute inset-0 size-full border-0"
          />
        )}
      </div>
    </div>
  );
}
