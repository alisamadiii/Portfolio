"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ExternalLink, GitCommitHorizontal, Lock } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Github } from "@workspace/ui/icons/social";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { useTRPC } from "@workspace/trpc/client";

import { Button } from "@/components/ds/ui/button";
import { appPath } from "@/lib/paths";

/**
 * "GitHub" on an agency-hosted project's home (owner or admin): the private
 * repo the site lives in and its latest commit. Vercel deploys every push to
 * main, and the editor starts from the repo, so changes made on GitHub show
 * up in the next editing session on their own.
 */
export function GithubRepoDialog({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);

  const info = useQuery({
    ...trpc.project.backupRepoInfo.queryOptions({ projectId }),
    enabled: open,
    retry: false,
  });
  const data = info.data;
  const repo = data?.repo ?? null;
  const head = data?.head ?? null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button icon={<Github className="size-[15px]" />} onClick={() => setOpen(true)}>
        GitHub
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>GitHub repository</DialogTitle>
          <DialogDescription>
            This site lives in a private repository. Every publish is a commit on its main
            branch, and each push to main goes live automatically.
          </DialogDescription>
        </DialogHeader>

        {info.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-12 w-full rounded-inner" />
            <Skeleton className="h-24 w-full rounded-inner" />
          </div>
        ) : info.isError ? (
          <p className="text-sm text-dim">{info.error.message}</p>
        ) : !repo ? (
          <p className="text-sm text-dim">
            No GitHub repository yet. It is created the first time this site is published.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-inner border border-line px-4 py-3">
              <a
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink underline-offset-2 hover:underline"
              >
                <span className="truncate">{repo.fullName}</span>
                <ExternalLink className="size-3.5 shrink-0 text-dim" aria-hidden />
              </a>
              <span className="inline-flex items-center gap-1 text-[13px] text-dim">
                <Lock className="size-3" aria-hidden /> Private
              </span>
              {repo.pushedAt && (
                <span className="ml-auto text-[13px] text-dim">
                  Last push {formatDistanceToNow(new Date(repo.pushedAt), { addSuffix: true })}
                </span>
              )}
            </div>

            {!head ? (
              <p className="text-sm text-dim">The repository is empty.</p>
            ) : (
              <div className="flex flex-col gap-2 rounded-inner border border-line px-4 py-3">
                <span className="text-[13px] text-dim">Latest commit on {repo.defaultBranch}</span>
                <p className="text-sm font-medium text-ink">{head.message.split("\n")[0]}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-dim">
                  <span className="inline-flex items-center gap-1.5">
                    {head.authorAvatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={head.authorAvatar}
                        alt=""
                        width={18}
                        height={18}
                        className="size-[18px] rounded-full"
                      />
                    ) : (
                      <GitCommitHorizontal className="size-4" aria-hidden />
                    )}
                    {head.authorName || head.authorLogin || "Unknown author"}
                  </span>
                  <a
                    href={head.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-coral-text underline-offset-2 hover:underline"
                  >
                    {head.sha.slice(0, 7)}
                  </a>
                  {head.committedAt && (
                    <span title={format(new Date(head.committedAt), "PPpp")}>
                      {formatDistanceToNow(new Date(head.committedAt), { addSuffix: true })}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
