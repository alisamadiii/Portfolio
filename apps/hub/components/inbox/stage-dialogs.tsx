"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { useTRPC } from "@workspace/trpc/client";

import { Button } from "@/components/ds/ui/button";
import { Field, Input } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/**
 * Won asks for the job value (0 is fine): it feeds "Won revenue" and, when
 * Google Ads is wired, the closed-deal conversion.
 */
export function MarkWonDialog({
  lead,
  onClose,
  onDone,
}: {
  lead: { id: number; valueCents: number | null; currency: string };
  onClose: () => void;
  onDone?: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [value, setValue] = useState(lead.valueCents != null ? String(lead.valueCents / 100) : "");
  const valueCents = value.trim() ? Math.round(Number(value) * 100) : null;
  const invalid = valueCents === null || !Number.isFinite(valueCents) || valueCents < 0;
  const update = useMutation(
    trpc.inbox.update.mutationOptions({
      onSuccess: () => {
        toast.success("Marked as won.");
        void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
        onDone?.();
        onClose();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't mark as won.")),
    })
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark as won</DialogTitle>
          <DialogDescription>Add the job value so your Won revenue adds up. Enter 0 for a win with no revenue.</DialogDescription>
        </DialogHeader>
        <Field label={`Job value (${lead.currency})`}>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[15px] text-dim">$</span>
            <Input autoFocus inputMode="decimal" placeholder="0" value={value} className="pl-7" onChange={(e) => setValue(e.target.value)} />
          </div>
        </Field>
        <DialogFooter>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={invalid || update.isPending} onClick={() => update.mutate({ projectId, leadId: lead.id, status: "won", valueCents })}>
            Mark won
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
