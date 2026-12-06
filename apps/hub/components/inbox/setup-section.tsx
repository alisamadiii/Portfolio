"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { DesignTab } from "@/components/ai-chat/design-tab";
import { InstallTab } from "@/components/ai-chat/install-tab";
import { KnowledgeTab } from "@/components/ai-chat/knowledge-tab";
import { SkillsTab } from "@/components/ai-chat/skills-tab";
import { DocumentTitle } from "@/components/document-title";
import { Button } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { InboxBar, InboxBody } from "./inbox-shell";
import { TestChatSheet } from "./test-chat-sheet";

// The AI chat settings pages under Inbox › Setup: the same Knowledge /
// Skills / Design / Install tabs, behind a slim bar with Test chat (and
// Publish changes for the design).

import type { SetupSectionId } from "./setup-sections";

const TITLES: Record<SetupSectionId, string> = { knowledge: "Knowledge", skills: "Skills", design: "Design", install: "Install" };

export function SetupSection({ section }: { section: SetupSectionId }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [testOpen, setTestOpen] = useState(false);
  const settings = useQuery(trpc.aiChat.settings.get.queryOptions({ projectId }));
  const publish = useMutation(
    trpc.aiChat.settings.publish.mutationOptions({
      onSuccess: () => {
        toast.success("Published. Your website shows the new design within a few minutes.");
        void queryClient.invalidateQueries({ queryKey: trpc.aiChat.settings.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't publish.")),
    })
  );
  const s = settings.data;
  return (
    <>
      <DocumentTitle title={`${TITLES[section]} · Inbox`} />
      <InboxBar
        back={{ href: "/inbox/setup", label: "Setup" }}
        title={TITLES[section]}
        actions={
          <>
            <Button size="sm" icon={<MessageCircle className="size-3.5" />} onClick={() => setTestOpen(true)}>Test chat</Button>
            {s?.canEdit && (
              <Button size="sm" variant="primary" disabled={!s.pending || publish.isPending} onClick={() => publish.mutate({ projectId })}>
                {publish.isPending ? "Publishing…" : "Publish changes"}
              </Button>
            )}
          </>
        }
      />
      <InboxBody>
        {settings.isPending ? (
          <Skeleton className="h-[320px] rounded-card" />
        ) : settings.isError ? (
          <p className="text-sm text-dim">{handleCmsError(settings.error, "Couldn't load the AI chat settings.")}</p>
        ) : (
          <>
            {!s?.aiReady && (
              <p className="rounded-inner border border-warning bg-warning-soft px-4 py-3 text-[13px] text-ink-3">
                The assistant can&apos;t answer yet: the AI key isn&apos;t configured on the server. Everything else here still saves.
              </p>
            )}
            {section === "knowledge" && <KnowledgeTab />}
            {section === "skills" && <SkillsTab />}
            {section === "design" && <DesignTab />}
            {section === "install" && <InstallTab />}
          </>
        )}
      </InboxBody>
      <TestChatSheet open={testOpen} onOpenChange={setTestOpen} />
    </>
  );
}
