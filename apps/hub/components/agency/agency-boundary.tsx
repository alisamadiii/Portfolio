"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { Spinner } from "@workspace/ui/components/spinner";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";

import { useProjectId } from "@/hooks/use-repo";

import { buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState } from "@/components/ds/ui/misc";

/**
 * Wraps every page that reads agency data (Leads, Ads). The plan is checked
 * one level up (PlanGate in the (paid) route group). Here the project's agency
 * row is created on first visit (agency.setup), since nothing is installed any
 * more; only when that can't happen (no owner yet) the page asks us to set it
 * up. Children can call useAgency() safely.
 */
export function AgencyBoundary({
  children,
  header,
  title = "This page isn't set up for your site yet",
  text = "We switch it on for you. Send us a note and we'll have it ready within a day.",
  frame = (node) => node,
}: {
  children: ReactNode;
  /** Rendered above the empty state (usually the page header). */
  header?: ReactNode;
  title?: string;
  text?: string;
  /** Wraps the loading / empty states (full-bleed pages pad them). */
  frame?: (node: ReactNode) => ReactNode;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const agency = useQuery(trpc.agency.project.queryOptions({ projectId }, { enabled: !!projectId }));
  const setup = useMutation(
    trpc.agency.setup.mutationOptions({
      onSettled: () => queryClient.invalidateQueries({ queryKey: trpc.agency.project.queryKey({ projectId }) }),
    })
  );
  // One automatic attempt per project visit.
  const tried = useRef<string | null>(null);
  const missing = agency.isSuccess && agency.data == null;
  useEffect(() => {
    if (!missing || !projectId || tried.current === projectId) return;
    tried.current = projectId;
    setup.mutate({ projectId });
  }, [missing, projectId, setup]);

  if (agency.isPending || setup.isPending || (missing && tried.current !== projectId)) {
    return frame(
      <div className="flex justify-center py-24">
        <Spinner className="text-dim size-6" />
      </div>
    );
  }
  if (!agency.data) {
    return frame(
      <>
        {header}
        <Card>
          <EmptyState
            icon={<Building2 className="size-5" />}
            title={title}
            text={text}
            action={
              <RequestDialog defaultSubject="Set up my site's tools">
                <span className={buttonClass("primary", "sm")}>Contact support</span>
              </RequestDialog>
            }
          />
        </Card>
      </>
    );
  }
  return children;
}
