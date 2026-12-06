"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@workspace/ui/components/sheet";

import { WidgetFrame } from "@/components/ai-chat/widget-frame";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/** Right sheet with the real widget in sandbox mode (draft design, dry-run tools). */
export function TestChatSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[520px]">
        <SheetHeader className="border-b border-line px-5 py-4">
          <SheetTitle className="text-base font-semibold">Test AI chat</SheetTitle>
          <SheetDescription className="text-[13px] text-dim">Uses your unpublished design and current Knowledge. Nothing here is saved to your Inbox.</SheetDescription>
        </SheetHeader>
        {open && <TestChatContent />}
      </SheetContent>
    </Sheet>
  );
}

/** Mints a sandbox token on open and mounts the real widget against it. */
function TestChatContent() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const settings = useQuery(trpc.aiChat.settings.get.queryOptions({ projectId }));
  const start = useMutation(trpc.aiChat.test.start.mutationOptions({ onError: (e) => toast.error(handleCmsError(e, "Couldn't start a test chat.")) }));
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    start.mutate({ projectId }, { onSuccess: (d) => setToken(d.token) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  return (
    <div className="min-h-0 flex-1 bg-canvas">
      {token ? (
        <WidgetFrame mode="token" token={token} businessName={settings.data?.businessName} className="h-full w-full border-0" />
      ) : (
        <div className="flex h-full items-center justify-center text-[13px] text-dim">{start.isError ? "Couldn't start the test chat." : "Starting…"}</div>
      )}
    </div>
  );
}
