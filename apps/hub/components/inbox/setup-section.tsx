"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { AgencyBoundary } from "@/components/agency/agency-boundary";
import { InstallSnippet } from "@/components/agency/install-snippet";
import { DesignTab } from "@/components/ai-chat/design-tab";
import { InstallTab } from "@/components/ai-chat/install-tab";
import { KnowledgeTab } from "@/components/ai-chat/knowledge-tab";
import { SkillsTab } from "@/components/ai-chat/skills-tab";
import { DocumentTitle } from "@/components/document-title";
import { Button } from "@/components/ds/ui/button";
import { DocsLink } from "@/components/ds/ui/docs-link";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { InboxBar, InboxBody } from "./inbox-shell";
import { SetupNav } from "./setup-nav";
import { SETUP_SECTION_LIST, type SetupSectionId } from "./setup-sections";
import { TestChatSheet } from "./test-chat-sheet";

// The AI chat settings pages under Inbox › Setup: the same Knowledge /
// Skills / Design / Install tabs, behind a slim bar with Test chat (and
// Publish changes for the design), with the Setup nav beside the content so
// a deep page still reads as part of Setup.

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
  const title = SETUP_SECTION_LIST.find((x) => x.id === section)!.label;
  return (
    <>
      <DocumentTitle title={`${title} · Inbox`} />
      <InboxBar
        back={{ href: "/inbox/setup", label: "Setup" }}
        title={title}
        actions={
          <>
            <span className="hidden text-[13px] sm:inline"><DocsLink path="client-hub/ai-chat">Guide</DocsLink></span>
            <Button size="sm" icon={<MessageCircle className="size-3.5" />} onClick={() => setTestOpen(true)}>Test chat</Button>
            {s?.canEdit && (
              <Button size="sm" variant="primary" disabled={!s.pending || publish.isPending} onClick={() => publish.mutate({ projectId })}>
                {publish.isPending ? "Publishing…" : "Publish changes"}
              </Button>
            )}
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        <SetupNav variant="column" />
        <InboxBody top={<SetupNav variant="tabs" />}>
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
            {section === "install" && (
              <>
                <InstallTab />
                {/* Website forms post to the same Inbox; the capture script needs the project's agency row (created here on first visit). */}
                <div id="forms" className="flex flex-col gap-2 scroll-mt-6">
                  <h2 className="text-base font-semibold">Website forms</h2>
                  <p className="text-[13px] text-dim">Form submissions land in the same Inbox as chats. Two steps: one script tag, one attribute per form.</p>
                  <AgencyBoundary title="Website forms aren't set up for this site yet" text="We switch them on for you. Send us a note and we'll have it ready within a day.">
                    <InstallSnippet />
                  </AgencyBoundary>
                </div>
              </>
            )}
          </>
        )}
        </InboxBody>
      </div>
      <TestChatSheet open={testOpen} onOpenChange={setTestOpen} />
    </>
  );
}
