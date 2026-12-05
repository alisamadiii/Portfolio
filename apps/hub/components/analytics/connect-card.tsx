"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { toast } from "sonner";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { useTRPC } from "@workspace/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Spinner } from "@workspace/ui/components/spinner";

import { Button, buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Field, Select } from "@/components/ds/ui/field";
import { IconTile } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

type Status = RouterOutputs["analytics"]["status"];

/**
 * No property linked yet. Every project gets one automatically on the agency
 * Google account; this card is the fallback: clients ask the agency, admins
 * retry the creation or link a property the agency account can see.
 */
export function ConnectCard({ status }: { status: Status }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const provision = useMutation(
    trpc.analytics.provision.mutationOptions({
      onSuccess: () => {
        toast.success("Analytics property created");
        void queryClient.invalidateQueries({ queryKey: trpc.analytics.pathKey() });
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't create the property.")),
    })
  );

  if (!status.isAdmin) {
    return (
      <Card className="flex gap-4 p-6">
        <IconTile size={48}>
          <BarChart3 className="size-5" strokeWidth={1.8} />
        </IconTile>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">Google Analytics isn&apos;t linked to this project yet</h2>
            <p className="max-w-[560px] text-sm leading-relaxed text-dim">
              Contact admin if you want to link any Google Analytics to this project. We set it up on our
              side and your traffic shows up here.
            </p>
          </div>
          <RequestDialog defaultSubject="Link Google Analytics">
            <span className={buttonClass("primary", "md")}>Contact us</span>
          </RequestDialog>
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <BarChart3 className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Link an Analytics property</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            {!status.configured
              ? "Analytics isn't set up on this server yet. Add GOOGLE_ANALYTICS_REFRESH_TOKEN, GOOGLE_ANALYTICS_ACCOUNT_ID and GOOGLE_ANALYTICS_EMAIL to the api service."
              : status.error
                ? `Creating a property automatically failed: ${status.error}`
                : "This site has no property yet. Create one on the agency account, or link one the agency account can already see."}
          </p>
        </div>
        {status.configured && (
          <>
            <Button
              variant="primary"
              className="self-start"
              disabled={provision.isPending}
              onClick={() => provision.mutate({ projectId })}
            >
              {provision.isPending && <Spinner className="size-3.5" />}
              Create property
            </Button>
            <div className="border-t border-divider pt-4">
              <PropertyPicker agencyEmail={status.agencyEmail} current={null} />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

/** Admin: pick any property the agency Google account can read and point this project at it. */
export function PropertyPicker({
  agencyEmail,
  current,
  onLinked,
}: {
  agencyEmail: string | null;
  current: string | null;
  onLinked?: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [picked, setPicked] = useState("");

  const properties = useQuery(
    trpc.analytics.properties.queryOptions({ projectId }, { enabled: !!projectId, retry: false, staleTime: 60_000 })
  );
  const connect = useMutation(
    trpc.analytics.connect.mutationOptions({
      onSuccess: () => {
        toast.success("Analytics property linked");
        void queryClient.invalidateQueries({ queryKey: trpc.analytics.pathKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.searchConsole.pathKey() });
        onLinked?.();
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't link that property.")),
    })
  );
  const value = picked || current || "";

  return (
    <div className="flex flex-col gap-3">
      {properties.isLoading ? (
        <Skeleton className="h-9 w-72 rounded-control" />
      ) : properties.isError ? (
        <p className="text-[13px] text-dim">
          {handleCmsError(properties.error, "Couldn't list the agency's Analytics properties.")}
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Property" className="w-80 max-w-full">
            <Select value={value} onChange={(e) => setPicked(e.target.value)}>
              <option value="">Choose a property…</option>
              {properties.data!.map((p) => (
                <option key={p.propertyId} value={p.propertyId}>
                  {p.displayName}
                  {p.account ? ` · ${p.account}` : ""} ({p.propertyId})
                </option>
              ))}
            </Select>
          </Field>
          <Button
            variant="primary"
            disabled={!value || value === current || connect.isPending}
            onClick={() => connect.mutate({ projectId, propertyId: value })}
          >
            {connect.isPending && <Spinner className="size-3.5" />}
            Link
          </Button>
        </div>
      )}
      <p className="max-w-[560px] text-[13px] text-dim">
        A client who wants their own property adds{" "}
        {agencyEmail ? <span className="font-medium text-ink">{agencyEmail}</span> : "the agency Google account"} as
        Viewer in Google Analytics (Admin › Property access management); it then shows up here.
      </p>
    </div>
  );
}

/** Header action for admins: see the linked property and switch it. */
export function PropertyDialog({
  open,
  onOpenChange,
  status,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: Status;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Analytics property</DialogTitle>
          <DialogDescription>
            This site reports on property {status.propertyId}
            {status.measurementId ? ` (tag ${status.measurementId})` : ""} on the agency Google account.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <PropertyPicker
            agencyEmail={status.agencyEmail}
            current={status.propertyId}
            onLinked={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
