"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { authClient } from "@workspace/auth/auth-client";
import { useTRPC } from "@workspace/trpc/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Spinner } from "@workspace/ui/components/spinner";
import { cn } from "@workspace/ui/lib/utils";

import { GoogleLogo } from "@/components/ds/brand-logos";
import { Button } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";
import { connectErrorURL } from "@/lib/connect-errors";

const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";
/** Back on /ranking with the picker open once Google says yes. */
export const CONNECT_PARAM = "google";

export async function linkGoogle() {
  const callback = new URL(window.location.href);
  callback.searchParams.set(CONNECT_PARAM, "pick");
  const { error } = await authClient.linkSocial({
    provider: "google",
    scopes: [GBP_SCOPE],
    callbackURL: callback.toString(),
    errorCallbackURL: connectErrorURL("Google Business Profile"),
  });
  if (error) toast.error(error.message ?? "Could not start Google sign-in");
}

/**
 * Pick which Business Profile location belongs to this project. Opens after
 * the Google round trip (?google=pick), or straight away when the user's
 * Google account already has business.manage.
 */
export function GooglePicker({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const queryClient = useQueryClient();
  const locations = useQuery(trpc.ranking.google.locations.queryOptions({ projectId }, { retry: false }));
  const [picked, setPicked] = useState<string | null>(null);
  const list = locations.data?.locations ?? [];

  useEffect(() => {
    if (!picked && locations.data) setPicked(locations.data.suggested ?? locations.data.locations[0]?.location ?? null);
  }, [locations.data, picked]);

  const connect = useMutation(
    trpc.ranking.google.connect.mutationOptions({
      onSuccess: async ({ title }) => {
        await queryClient.invalidateQueries({ queryKey: trpc.ranking.get.queryKey({ projectId }) });
        toast.success(`Connected ${title}. Google steps are checked now.`);
        onClose();
      },
      onError: (e) => toast.error(e.message),
    })
  );
  const needsLink = locations.error?.data?.code === "PRECONDITION_FAILED";
  const choice = list.find((l) => l.location === picked);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Connect your Google Business Profile</DialogTitle>
          <DialogDescription>Pick the business on Google that belongs to this website.</DialogDescription>
        </DialogHeader>
        {locations.isPending ? (
          <div className="flex justify-center py-8">
            <Spinner className="size-5 text-dim" />
          </div>
        ) : needsLink ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-dim">Sign in with the Google account that manages this business on Google Maps.</p>
            <Button variant="dark" icon={<GoogleLogo className="size-4" />} onClick={() => void linkGoogle()}>
              Continue with Google
            </Button>
          </div>
        ) : locations.error ? (
          <p className="text-sm text-danger-text">{locations.error.message}</p>
        ) : list.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-dim">This Google account doesn&apos;t manage any business on Google. Try another account.</p>
            <Button icon={<GoogleLogo className="size-4" />} onClick={() => void linkGoogle()}>
              Use another Google account
            </Button>
          </div>
        ) : (
          <div role="radiogroup" className="flex max-h-[50dvh] flex-col gap-2 overflow-auto">
            {list.map((l) => (
              <button
                key={l.location}
                type="button"
                role="radio"
                aria-checked={l.location === picked}
                onClick={() => setPicked(l.location)}
                className={cn(
                  "flex flex-col rounded-card border px-3.5 py-3 text-left",
                  l.location === picked ? "border-coral bg-next-row" : "border-line hover:bg-sidebar"
                )}
              >
                <span className="text-sm font-semibold">{l.title}</span>
                {l.address && <span className="text-[13px] text-dim">{l.address}</span>}
              </button>
            ))}
          </div>
        )}
        {!needsLink && list.length > 0 && (
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!choice || connect.isPending}
              onClick={() => choice && connect.mutate({ projectId, gbpAccount: choice.account, location: choice.location })}
            >
              {connect.isPending ? "Connecting…" : "Connect"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
