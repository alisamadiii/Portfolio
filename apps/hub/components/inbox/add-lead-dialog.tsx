"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { useTRPC } from "@workspace/trpc/client";

import { Button } from "@/components/ds/ui/button";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/**
 * "Add lead" (walk-ins, phone calls) and "Add as lead" on a visitor chat.
 * A phone or email that already belongs to a contact joins that contact.
 */
export function AddLeadDialog({
  open,
  onOpenChange,
  conversationId,
  prefill,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set when turning a visitor chat into a contact. */
  conversationId?: string;
  prefill?: { name?: string | null; phone?: string | null; email?: string | null };
  onDone: (key: string) => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [name, setName] = useState(prefill?.name ?? "");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  const [email, setEmail] = useState(prefill?.email ?? "");
  const [message, setMessage] = useState("");
  const finish = (r: { key: string; existing: boolean }) => {
    void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
    toast.success(r.existing ? "Already in your contacts, opened their timeline." : conversationId ? "Added to your contacts." : "Lead added.");
    onOpenChange(false);
    onDone(r.key);
  };
  const add = useMutation(trpc.inbox.addLead.mutationOptions({ onSuccess: finish, onError: (e) => toast.error(handleCmsError(e, "Couldn't add the lead.")) }));
  const addAs = useMutation(trpc.inbox.addAsLead.mutationOptions({ onSuccess: finish, onError: (e) => toast.error(handleCmsError(e, "Couldn't add the contact.")) }));
  const pending = add.isPending || addAs.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{conversationId ? "Add as a contact" : "Add a lead"}</DialogTitle>
          <DialogDescription>
            {conversationId ? "The chat stays in this person's timeline. A known phone or email joins their existing contact." : "For calls and walk-ins that didn't come through the website or the chat."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="add-lead"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const input = { name: name.trim() || undefined, phone: phone.trim() || undefined, email: email.trim() || undefined };
            if (conversationId) addAs.mutate({ projectId, conversationId, ...input });
            else add.mutate({ projectId, ...input, message: message.trim() || undefined });
          }}
        >
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" />
            </Field>
            <Field label="Email">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
            </Field>
          </div>
          {!conversationId && (
            <Field label="Notes" optional>
              <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} />
            </Field>
          )}
        </form>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" type="submit" form="add-lead" disabled={pending || (!name.trim() && !phone.trim() && !email.trim())}>
            {conversationId ? "Add contact" : "Add lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
