"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { parseUpdateJson } from "@workspace/trpc/lib/client-updates-shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button } from "@/components/ds/ui/button";
import { Textarea } from "@/components/ds/ui/field";
import { handleCmsError } from "@/lib/trpc-errors";

const BLOCK_TYPES =
  "Blocks: note {text, tone?}, list {items, ordered?}, table {columns, rows}, text/textarea {id, label}, choice {id, label, options, other?}, checklist {id, label, options}, grid {id, label, rows, columns}, compare {id, label, sources: [{name, value}]}.";

/** Admin only: paste the whole update as JSON ({ title, intro, sections }). */
export function UpdateEditorDialog({
  projectId,
  id,
  onClose,
}: {
  projectId: string;
  id: string | null;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const existing = useQuery({ ...trpc.clientUpdates.get.queryOptions({ projectId, id: id ?? "" }), enabled: !!id });
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const value =
    text ??
    (existing.data
      ? JSON.stringify(
          { title: existing.data.title, intro: existing.data.intro, sections: existing.data.sections },
          null,
          2
        )
      : "");

  const done = (message: string) => {
    toast.success(message);
    void queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.list.queryKey({ projectId }) });
    if (id) void queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.get.queryKey({ projectId, id }) });
    onClose();
  };
  const onError = (e: Parameters<typeof handleCmsError>[0]) => toast.error(handleCmsError(e, "Couldn't save the update."));
  const create = useMutation(trpc.clientUpdates.create.mutationOptions({ onSuccess: () => done("Update added."), onError }));
  const update = useMutation(trpc.clientUpdates.update.mutationOptions({ onSuccess: () => done("Update saved."), onError }));
  const saving = create.isPending || update.isPending;

  const save = () => {
    const parsed = parseUpdateJson(value);
    if ("error" in parsed) return setError(parsed.error);
    setError(null);
    if (id) update.mutate({ projectId, id, ...parsed.data });
    else create.mutate({ projectId, ...parsed.data });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>{id ? "Edit update" : "New update"}</DialogTitle>
          <DialogDescription>
            Paste the update as JSON: title, intro and sections. Answers are kept by question id, so editing never
            erases them. Make the JSON with /client-update. {BLOCK_TYPES}
          </DialogDescription>
        </DialogHeader>
        {id && existing.isPending ? (
          <Skeleton className="h-[420px]" />
        ) : (
          <div className="flex flex-col gap-2">
            <Textarea
              autoFocus
              spellCheck={false}
              className="h-[420px] font-mono text-[12px] leading-snug max-md:h-[50dvh]"
              value={value}
              placeholder='{ "title": "...", "intro": "...", "sections": [...] }'
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
            />
            {error && <p className="text-[13px] text-danger">{error}</p>}
          </div>
        )}
        <DialogFooter>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={saving || !value.trim()} onClick={save}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
