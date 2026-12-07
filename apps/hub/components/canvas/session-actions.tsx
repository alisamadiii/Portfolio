"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";

import { useTRPC } from "@workspace/trpc/client";

import { canPublishRole, roleAtLeast } from "@/lib/authz-shared";
import { usePublishSession } from "@/hooks/use-publish-session";
import { useRepo } from "@/hooks/use-repo";
import {
  transcriptBusy,
  useSessionTranscript,
} from "@/hooks/use-session-transcript";

import { useCanvasEditor } from "@/components/canvas/canvas-editor-context";
import { SessionChangesDialog } from "@/components/canvas/session-changes-dialog";
import { EllipsisVertical, Loader2, UploadCloud } from "@/components/icon";

/**
 * Header Publish / Discard / Restart for the live AI session (moved out of
 * the chat panel). Publish squash-merges the preview branch onto the
 * repo's default branch and pushes it; the site's host deploys from GitHub;
 * Discard resets the preview back to the live production site (throwing away
 * this session's changes + chat) while keeping the session open. Restart does
 * the same, stops the AI and restarts the dev server too.
 */
export function SessionActions({
  compact = false,
}: {
  /** Phones: Publish stays a button; Changes, Discard and Restart move into a menu. */
  compact?: boolean;
} = {}) {
  const { projectId, session, editToken, onDefaultBranch } = useCanvasEditor();
  const { myRole } = useRepo();
  const canEdit = roleAtLeast(myRole ?? "full-access", "content-editor");
  const canPublish = canPublishRole(myRole);
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const sessionQueryKey = trpc.cms.previewSession.get.queryOptions({
    projectId,
  }).queryKey;
  const invalidateSession = () =>
    queryClient.invalidateQueries({ queryKey: sessionQueryKey });

  // Shared with the chat panel, which publishes when the AI's publish tool
  // fires (session-action event).
  const publishMutation = usePublishSession();
  const resetMutation = useMutation(
    trpc.cms.previewSession.reset.mutationOptions({
      onSuccess: (data) => {
        invalidateSession();
        // The transcript was cleared server-side — refetch the (empty) log.
        queryClient.invalidateQueries({
          queryKey: ["preview-session-transcript", session?.id],
        });
        toast.success("Changes discarded — preview reset to your live site.");
        if (data.warning) toast.warning(data.warning);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const restartMutation = useMutation(
    trpc.cms.previewSession.restart.mutationOptions({
      onSuccess: (data) => {
        invalidateSession();
        // The transcript was cleared server-side — refetch the (empty) log.
        queryClient.invalidateQueries({
          queryKey: ["preview-session-transcript", session?.id],
        });
        toast.success("Restarting the preview…");
        if (data.warning) toast.warning(data.warning);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  // Same query key as the chat panel's transcript — shared cache, no extra
  // fetch. Publishing mid-run would merge a half-applied change.
  const transcriptQuery = useSessionTranscript(session?.id, editToken);
  const busy = transcriptBusy(transcriptQuery.data);

  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);

  const TERMINAL_STATUSES = ["failed", "closed", "published", "expired"];
  if (!canEdit || !session || TERMINAL_STATUSES.includes(session.status)) {
    return null;
  }

  const publishButton = canPublish && (
    <Button
      size="sm"
      disabled={
        busy ||
        publishMutation.isPending ||
        (session.status !== "ready" && session.status !== "paused")
      }
      onClick={() => setConfirmPublish(true)}
    >
      {publishMutation.isPending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <UploadCloud className="size-4" />
      )}
      Publish
    </Button>
  );

  return (
    <>
      {compact ? (
        <>
          {publishButton}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="More session actions"
                  className="text-muted-foreground hover:text-foreground"
                />
              }
            >
              <EllipsisVertical className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {editToken && (
                <DropdownMenuItem onClick={() => setChangesOpen(true)}>
                  Your changes
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={
                  busy || resetMutation.isPending || restartMutation.isPending
                }
                onClick={() => setConfirmDiscard(true)}
              >
                Discard changes
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={
                  resetMutation.isPending ||
                  restartMutation.isPending ||
                  publishMutation.isPending
                }
                onClick={() => setConfirmRestart(true)}
              >
                Restart preview
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {editToken && (
            <SessionChangesDialog
              sessionId={session.id}
              editToken={editToken}
              open={changesOpen}
              onOpenChange={setChangesOpen}
            />
          )}
        </>
      ) : (
        <>
          {editToken && (
            <SessionChangesDialog
              sessionId={session.id}
              editToken={editToken}
            />
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={
              busy || resetMutation.isPending || restartMutation.isPending
            }
            onClick={() => setConfirmDiscard(true)}
          >
            {resetMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Discard
          </Button>
          {/* Allowed while the AI is busy: restarting stops it. */}
          <Button
            size="sm"
            variant="outline"
            disabled={
              resetMutation.isPending ||
              restartMutation.isPending ||
              publishMutation.isPending
            }
            onClick={() => setConfirmRestart(true)}
          >
            {restartMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Restart
          </Button>
          {publishButton}
        </>
      )}

      <AlertDialog open={confirmPublish} onOpenChange={setConfirmPublish}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish these changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything you see in the preview is saved to GitHub and goes live
              on your website.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                // Close immediately — the header Publish button shows the
                // loading spinner (publishMutation.isPending) from here on.
                setConfirmPublish(false);
                publishMutation.mutate({ projectId, sessionId: session.id });
              }}
            >
              Publish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {onDefaultBranch ? "Discard changes?" : "Reset this branch?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {onDefaultBranch
                ? "This throws away every change from this session and resets the preview to your live production site. Your chat history clears and the preview stays open so you can keep editing."
                : `This resets "${session.branch}" back to your live production site. Every change made on this branch is removed, your chat history clears, and the preview stays open so you can keep editing.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false);
                resetMutation.mutate({ projectId, sessionId: session.id });
              }}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRestart} onOpenChange={setConfirmRestart}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart the preview?</AlertDialogTitle>
            <AlertDialogDescription>
              This stops the AI, clears the chat and throws away changes you
              haven&apos;t published. The preview reloads from your live site.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmRestart(false);
                restartMutation.mutate({ projectId, sessionId: session.id });
              }}
            >
              Restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
