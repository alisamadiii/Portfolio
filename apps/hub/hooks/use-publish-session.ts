"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";

import { useCanvasEditor } from "@/components/canvas/canvas-editor-context";
import { useRepo } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/**
 * Publish the live AI session: content-pilot squash-merges the preview branch
 * onto the default branch and pushes; the hub ends the session and deletes
 * the branch. Shared by the header Publish button (session-actions.tsx) and
 * the chat panel, which runs it when the AI's `publish` tool fires the
 * `session-action` event, so "publish it" in the chat behaves exactly like
 * the button: same toasts, same session-ended note, same cache invalidation.
 */
export function usePublishSession() {
  const { projectId, noteSessionEnded } = useCanvasEditor();
  const { source } = useRepo();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const sessionQueryKey = trpc.cms.previewSession.get.queryOptions({
    projectId,
  }).queryKey;

  return useMutation(
    trpc.cms.previewSession.publish.mutationOptions({
      onSuccess: (result) => {
        noteSessionEnded(result.merged ? "published" : "closed");
        void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
        if (source === "upload") {
          // A leftover upload was just moved to its GitHub repo + Vercel.
          void queryClient.invalidateQueries({
            queryKey: trpc.cms.repos.listMine.queryKey(),
          });
        }
        toast.success(
          result.merged
            ? "Published! Saved to GitHub, your site is deploying now."
            : "Nothing to publish. Session closed."
        );
      },
      // PAYMENT_REQUIRED opens the purchase dialog instead of a toast.
      onError: (error) => toast.error(handleCmsError(error, error.message)),
    })
  );
}
