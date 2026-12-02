"use client";

import { useState } from "react";
import { toast } from "sonner";

import { updateToAiBrief } from "@workspace/trpc/lib/client-updates-shared";

import { useProject } from "@/hooks/use-project";

type Update = Parameters<typeof updateToAiBrief>[0];

/** Copies the update's questions + answers as a Markdown brief for Claude. `copied` flips true for 1.5s. */
export function useCopyForAi() {
  const project = useProject();
  const [copied, setCopied] = useState(false);

  const copy = async (update: Update | Promise<Update>) => {
    const brief = Promise.resolve(update).then((u) =>
      updateToAiBrief(u, {
        name: project?.name ?? project?.repo ?? null,
        websiteUrl: project?.websiteUrl ?? null,
      })
    );
    try {
      // ClipboardItem takes a promise, so Safari keeps the click's permission
      // while the update is still loading (list rows fetch it first).
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ "text/plain": brief.then((text) => new Blob([text], { type: "text/plain" })) }),
        ]);
      } else {
        await navigator.clipboard.writeText(await brief);
      }
      toast.success("Copied. Paste it into Claude.");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy the answers.");
    }
  };

  return { copy, copied };
}
