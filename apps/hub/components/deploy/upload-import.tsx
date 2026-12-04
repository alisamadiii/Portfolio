"use client";

import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@workspace/ui/components/button";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";

import { useTRPC } from "@workspace/trpc/client";

import { selectProject } from "@/app/actions/workspace";

import {
  pilotUrl,
  type Picked,
  UploadDropzone,
  uploadZip,
  zipForUpload,
} from "./upload-dropzone";

/**
 * Folder/zip import: drop a folder or a zip. A folder is packed into a zip
 * in the browser (fflate); either way one zip is uploaded STRAIGHT to
 * content-pilot (Vercel's request-body cap rules out proxying through the hub)
 * with a one-time import token from deploy.importUpload, then
 * deploy.finalizeUpload hosts it (private repo in the agency org + Vercel)
 * and reveals the project.
 *
 * With `projectId` the files go into that existing workspace (source "none")
 * instead of a new project: deploy.attachUpload / detachUpload, hosted in the
 * background. `onDone` replaces the default "focus the new project" redirect.
 */

export const UploadImport = ({
  onBack,
  onClose,
  projectId: attachTo,
  onDone,
}: {
  onBack: () => void;
  onClose: () => void;
  /** Attach the upload to this existing workspace instead of creating one. */
  projectId?: string;
  /** Called with the project id after a successful upload (skips selectProject). */
  onDone?: (projectId: string) => void;
}) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [picked, setPicked] = useState<Picked | null>(null);
  const [name, setName] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const importMutation = useMutation(trpc.deploy.importUpload.mutationOptions());
  const finalizeMutation = useMutation(
    trpc.deploy.finalizeUpload.mutationOptions()
  );
  const cancelMutation = useMutation(trpc.deploy.cancelUpload.mutationOptions());
  const attachMutation = useMutation(trpc.deploy.attachUpload.mutationOptions());
  const detachMutation = useMutation(trpc.deploy.detachUpload.mutationOptions());

  const pick = useCallback((next: Picked) => {
    setPicked(next);
    setName((current) => current || next.name.replace(/\.zip$/i, ""));
  }, []);

  const start = async () => {
    if (!picked || !pilotUrl) return;
    setBusy(true);
    setProgress(0);
    let projectId: string | null = null;
    try {
      const blob = await zipForUpload(picked);

      const reserved = attachTo
        ? await attachMutation.mutateAsync({ projectId: attachTo })
        : await importMutation.mutateAsync({ name: name.trim() || picked.name });
      projectId = reserved.projectId;

      const result = await uploadZip(
        `${pilotUrl}/api/v1/imports?projectId=${reserved.projectId}&name=${encodeURIComponent(reserved.name)}`,
        reserved.importToken,
        blob,
        setProgress
      );
      if (!result.ok) {
        throw new Error(result.error ?? `Upload failed (${result.status}).`);
      }

      await finalizeMutation.mutateAsync({
        projectId: reserved.projectId,
        background: Boolean(attachTo),
      });
    } catch (error) {
      if (projectId !== null) {
        if (attachTo) detachMutation.mutate({ projectId });
        else cancelMutation.mutate({ projectId });
      }
      toast.error(
        error instanceof Error ? error.message : "Import failed. Try again."
      );
      setBusy(false);
      setProgress(null);
      return;
    }
    toast.success(
      attachTo ? "Website added. It's deploying now." : "Project imported. Your site is deploying now."
    );
    await queryClient.invalidateQueries();
    onClose();
    if (projectId && onDone) {
      onDone(projectId);
      return;
    }
    // Outside the try: redirect() throws NEXT_REDIRECT, which must reach Next.
    if (projectId) void selectProject(projectId);
  };

  return (
    <div>
      <DialogHeader>
        <DialogTitle>Upload a folder or zip</DialogTitle>
        <DialogDescription>
          Uploaded projects get the same AI editing canvas for previewing
          changes. Each one gets its own GitHub repository and goes live on our hosting.
        </DialogDescription>
      </DialogHeader>

      <UploadDropzone picked={picked} onPick={pick} />

      {!attachTo && (
        <div className="mt-4 space-y-1.5">
          <Label>Project name</Label>
          <Input
            value={name}
            placeholder="my-site"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      )}

      {progress !== null && (
        <div className="bg-muted mt-4 h-1.5 overflow-hidden rounded-full">
          <div
            className="bg-primary h-full rounded-full transition-[width]"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button
          disabled={!picked || (!attachTo && !name.trim()) || busy || !pilotUrl}
          isLoading={busy}
          onClick={start}
        >
          Import
        </Button>
      </div>
      {!pilotUrl && (
        <p className="text-muted-foreground mt-2 text-[12.5px]">
          Uploads are not configured on this server.
        </p>
      )}
    </div>
  );
};
