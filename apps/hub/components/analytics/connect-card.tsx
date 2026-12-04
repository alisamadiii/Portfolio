"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Field, Select } from "@/components/ds/ui/field";
import { IconTile } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";

import { GA_SCOPE, errorCode, linkGoogle } from "./shared";

/** Not connected yet: Google sign-in, then pick the GA4 property for this site. */
export function ConnectCard({ fullAccess }: { fullAccess: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [picked, setPicked] = useState("");

  // PRECONDITION_FAILED until the caller linked Google with the GA scope:
  // that's the "sign in" signal.
  const properties = useQuery(
    trpc.analytics.properties.queryOptions({ projectId }, { enabled: !!projectId && fullAccess, retry: false })
  );
  const connect = useMutation(
    trpc.analytics.connect.mutationOptions({
      onSuccess: () => {
        toast.success("Google Analytics connected");
        void queryClient.invalidateQueries({ queryKey: trpc.analytics.pathKey() });
      },
      onError: (error) => toast.error(error.message),
    })
  );
  const needsSignIn = properties.isError && errorCode(properties.error) === "PRECONDITION_FAILED";

  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <BarChart3 className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Choose this site&apos;s Analytics property</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            {!fullAccess
              ? "Google Analytics isn't connected to this site yet. Ask an owner of this project to connect it."
              : properties.isError
                ? "Sign in with the Google account that has access to this website's Google Analytics, and your traffic shows up here."
                : "Your Google account is connected in Integrations. Pick the property that belongs to this site and your traffic shows up here."}
          </p>
        </div>
        {!fullAccess ? null : properties.isLoading ? (
          <Skeleton className="h-9 w-72 rounded-control" />
        ) : properties.isError ? (
          <div>
            <Button variant="primary" onClick={() => void linkGoogle(GA_SCOPE, "Google Analytics")}>
              Sign in with Google
            </Button>
            <p className="mt-2 text-[13px] text-dim">
              {needsSignIn
                ? "Read-only access to your Analytics data. We can never change anything in your Google account."
                : "Couldn't read your Analytics properties. Signing in again usually fixes it."}
            </p>
          </div>
        ) : (properties.data?.length ?? 0) === 0 ? (
          <p className="text-[13px] text-dim">
            Your Google account has no Analytics properties. Sign in with a different account, or create
            a property in Google Analytics first.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Property" className="w-80 max-w-full">
              <Select value={picked} onChange={(e) => setPicked(e.target.value)}>
                <option value="">Choose a property…</option>
                {properties.data!.map((p) => (
                  <option key={p.propertyId} value={p.propertyId}>
                    {p.displayName}
                    {p.account ? ` · ${p.account}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              variant="primary"
              disabled={!picked || connect.isPending}
              onClick={() => connect.mutate({ projectId, propertyId: picked })}
            >
              Connect
            </Button>
          </div>
        )}
        {fullAccess && (
          <Link href="/integrations" className="self-start text-[13px] font-medium text-coral-text">
            Manage Google account in Integrations
          </Link>
        )}
      </div>
    </Card>
  );
}
