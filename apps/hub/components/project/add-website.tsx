"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent } from "@workspace/ui/components/dialog";
import { Spinner } from "@workspace/ui/components/spinner";
import { Github } from "@workspace/ui/icons/social";
import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";

import { selectProject } from "@/app/actions/workspace";
import { ConnectGate, RepoPicker } from "@/components/deploy/deploy-dialog";
import { UploadImport } from "@/components/deploy/upload-import";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { FolderUp } from "@/components/icon";

type Choice = "github" | "upload";

/**
 * Attach a website to a project that has none (source "none"), in place:
 * GitHub repo, uploaded files, or the "coming soon" placeholder. Used by the
 * /create wizard's last step and the Home fallback card.
 */
export function AddWebsite({
  projectId,
  onDone,
  placeholder = true,
  className,
  tileClassName,
}: {
  projectId: string;
  /** Called once a website is attached (any of the three ways). */
  onDone: () => void;
  /** Offer the "coming soon" placeholder as a third option. */
  placeholder?: boolean;
  className?: string;
  tileClassName?: string;
}) {
  const trpc = useTRPC();
  const [open, setOpen] = useState<Choice | null>(null);

  const attachPlaceholder = useMutation(
    trpc.deploy.attachPlaceholder.mutationOptions({
      onSuccess: ({ ok }) => {
        if (ok) onDone();
        else toast.error("We couldn't create the placeholder site. Try again in a moment.");
      },
      onError: (error) => toast.error(error.message),
    })
  );

  return (
    <>
      <div className={cn("grid gap-2", className)}>
        <Tile
          icon={<Github className="size-5" />}
          title="Import from GitHub"
          sub="An Astro, Vite, or plain HTML repo."
          onClick={() => setOpen("github")}
          className={tileClassName}
        />
        <Tile
          icon={<FolderUp className="size-5" />}
          title="Upload a folder or zip"
          sub="No GitHub needed. Astro, Vite, or plain HTML."
          onClick={() => setOpen("upload")}
          className={tileClassName}
        />
        {placeholder && (
          <Tile
            icon={
              attachPlaceholder.isPending ? (
                <Spinner className="size-5" />
              ) : (
                <Sparkles className="size-5" />
              )
            }
            title="Start with a placeholder site"
            sub={'A "coming soon" page you can replace any time.'}
            disabled={attachPlaceholder.isPending}
            onClick={() => attachPlaceholder.mutate({ projectId })}
            className={tileClassName}
          />
        )}
      </div>

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="bg-background max-w-xl">
          {open === "github" && (
            <AttachGithub
              projectId={projectId}
              onDone={() => {
                setOpen(null);
                onDone();
              }}
            />
          )}
          {open === "upload" && (
            <UploadImport
              projectId={projectId}
              onBack={() => setOpen(null)}
              onClose={() => setOpen(null)}
              onDone={() => {
                setOpen(null);
                onDone();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Tile({
  icon,
  title,
  sub,
  onClick,
  disabled,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group flex w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-3.5 text-left transition-colors hover:border-line-strong hover:bg-canvas disabled:opacity-60",
        className
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-subtle text-ink">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-[13px] text-dim">{sub}</span>
      </span>
      <ArrowRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

/** GitHub App gate → repo picker → attach the repo to this project. */
function AttachGithub({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: installations, isLoading } = useQuery(trpc.deploy.installations.queryOptions());
  const attach = useMutation(
    trpc.deploy.attachGithub.mutationOptions({
      onSuccess: async () => {
        toast.success("Repository connected.");
        await queryClient.invalidateQueries();
        onDone();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  if (isLoading || !installations || attach.isPending) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-muted-foreground size-6" />
      </div>
    );
  }
  if (!installations.length) return <ConnectGate />;
  return (
    <RepoPicker
      title="Import from GitHub"
      onPick={(repo) => attach.mutate({ projectId, repoFullName: repo.fullName })}
    />
  );
}

/** Home fallback for a project with no website yet. */
export function AddWebsiteCard({ projectId }: { projectId: string }) {
  return (
    <Card>
      <CardHeader title="Add your website" divided />
      <div className="space-y-4 px-6 py-5">
        <p className="text-sm text-dim">
          This workspace has no website yet. Bring your site from GitHub, upload its files, or start
          with a placeholder page.
        </p>
        <AddWebsite projectId={projectId} onDone={() => void selectProject(projectId, "/")} />
      </div>
    </Card>
  );
}
