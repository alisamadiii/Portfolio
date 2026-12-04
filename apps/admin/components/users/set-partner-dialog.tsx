"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";

import { queryClient, useTRPC } from "@workspace/trpc/client";
import { formatRate } from "@workspace/trpc/lib/partners-shared";

/** Pick the approved partner a user came from (or remove the link). */
export const SetPartnerDialog = ({
  open,
  onOpenChange,
  userId,
  userName,
  currentPartnerId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName?: string | null;
  currentPartnerId: string | null;
}) => {
  const trpc = useTRPC();
  const [search, setSearch] = useState("");
  const partners = useQuery(
    trpc.partners.approvedPartners.queryOptions(undefined, { enabled: open })
  );

  const setReferral = useMutation(
    trpc.users.setReferral.mutationOptions({
      onSuccess: ({ partnerId }) => {
        toast.success(partnerId ? "Partner linked" : "Partner removed");
        queryClient.invalidateQueries({ queryKey: trpc.users.get.queryKey(userId) });
        queryClient.invalidateQueries({ queryKey: trpc.users.list.queryKey() });
        queryClient.invalidateQueries({ queryKey: trpc.partners.get.queryKey() });
        onOpenChange(false);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const q = search.trim().toLowerCase();
  const items = (partners.data ?? []).filter(
    (p) =>
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.code?.toLowerCase().includes(q)
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSearch("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Referred by</DialogTitle>
          <DialogDescription>
            Pick the partner {userName || "this user"} came from.
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder="Search partners..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
        <div className="-mx-1 max-h-80 overflow-y-auto">
          {partners.isPending ? (
            <p className="text-muted-foreground p-3 text-sm">Loading...</p>
          ) : items.length === 0 ? (
            <p className="text-muted-foreground p-3 text-sm">
              No approved partners found.
            </p>
          ) : (
            items.map((p) => {
              const selected = p.id === currentPartnerId;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={setReferral.isPending}
                  onClick={() =>
                    selected
                      ? onOpenChange(false)
                      : setReferral.mutate({ userId, partnerId: p.id })
                  }
                  className={cn(
                    "hover:bg-muted flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors disabled:opacity-50",
                    selected && "bg-muted"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.fullName}</p>
                    <p className="text-muted-foreground text-xs">
                      {p.code ?? "No code"} · {formatRate(p.commissionBps)}
                    </p>
                  </div>
                  {selected && <Check className="size-4" />}
                </button>
              );
            })
          )}
        </div>
        {currentPartnerId && (
          <DialogFooter>
            <Button
              variant="outline"
              isLoading={setReferral.isPending}
              onClick={() => setReferral.mutate({ userId, partnerId: null })}
            >
              Remove partner
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};
