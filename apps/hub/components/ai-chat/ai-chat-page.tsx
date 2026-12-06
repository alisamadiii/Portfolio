"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { UnderlineTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { ConversationsTab } from "./conversations-tab";
import { DesignTab } from "./design-tab";
import { InstallTab } from "./install-tab";
import { KnowledgeTab } from "./knowledge-tab";
import { SkillsTab } from "./skills-tab";
import { WidgetFrame } from "./widget-frame";

const TABS = ["conversations", "knowledge", "skills", "design", "install"] as const;
const TAB_ITEMS = [
  { id: "conversations", label: "Conversations" },
  { id: "knowledge", label: "Knowledge" },
  { id: "skills", label: "Skills" },
  { id: "design", label: "Design" },
  { id: "install", label: "Install" },
];

/** AI chat app: shared header (status, Test chat, Publish changes) + 5 tabs. */
export function AiChatPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [tab, setTab] = useQueryState("tab", parseAsStringLiteral(TABS).withDefault("conversations"));
  const [, setSkill] = useQueryState("skill", parseAsString);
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
  const pill = !s ? null : s.status === "live" ? (
    <Badge tone="success" dot>Live on your website</Badge>
  ) : s.status === "paused" ? (
    <Badge tone="neutral" dot>Paused</Badge>
  ) : (
    <Badge tone="neutral" dot>Not installed</Badge>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="AI chat"
        pill={pill}
        description="An assistant on your website that answers questions, shows products and captures leads, using what you teach it here."
        actions={
          <>
            <Button icon={<MessageCircle className="size-4" />} onClick={() => setTestOpen(true)}>
              Test chat
            </Button>
            {s?.canEdit && (
              <Button variant="primary" disabled={!s.pending || publish.isPending} onClick={() => publish.mutate({ projectId })}>
                {publish.isPending ? "Publishing…" : "Publish changes"}
              </Button>
            )}
          </>
        }
        tabs={<UnderlineTabs items={TAB_ITEMS} value={tab} onChange={(id) => { void setSkill(null); void setTab(id as (typeof TABS)[number]); }} label="AI chat sections" />}
      />

      {settings.isPending ? (
        <Skeleton className="h-[320px] rounded-card" />
      ) : settings.isError ? (
        <p className="text-sm text-dim">{handleCmsError(settings.error, "Couldn't load the AI chat.")}</p>
      ) : (
        <>
          {!s?.aiReady && (
            <p className="rounded-inner border border-warning bg-warning-soft px-4 py-3 text-[13px] text-ink-3">
              The assistant can&apos;t answer yet: the AI key isn&apos;t configured on the server. Everything else here still saves.
            </p>
          )}
          {tab === "conversations" && <ConversationsTab />}
          {tab === "knowledge" && <KnowledgeTab />}
          {tab === "skills" && <SkillsTab />}
          {tab === "design" && <DesignTab />}
          {tab === "install" && <InstallTab />}
        </>
      )}

      <Sheet open={testOpen} onOpenChange={setTestOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[520px]">
          <SheetHeader className="border-b border-line px-5 py-4">
            <SheetTitle className="text-base font-semibold">Test chat</SheetTitle>
            <SheetDescription className="text-[13px] text-dim">
              Uses your unpublished design and current Knowledge. Nothing here is saved to Conversations or Leads.
            </SheetDescription>
          </SheetHeader>
          {testOpen && <TestChatContent />}
        </SheetContent>
      </Sheet>
    </div>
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
