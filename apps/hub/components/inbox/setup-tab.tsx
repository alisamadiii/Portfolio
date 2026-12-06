"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Hand, MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { cn } from "@workspace/ui/lib/utils";

import { Toggle } from "@/components/ai-chat/toggle";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Select } from "@/components/ds/ui/field";
import { IconTile } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { InboxBar, InboxBody } from "./inbox-shell";
import { STAGES } from "./shared";
import { TestChatSheet } from "./test-chat-sheet";

// Setup: the AI assistant (on/off + links to its settings pages), where leads
// come from, the stages, the Needs-reply rule and notifications.

const SECTIONS = [
  { id: "knowledge", title: "Knowledge", text: "Business info, website pages, products, Q&A" },
  { id: "skills", title: "Skills", text: "Booking link, products, leads, hand off to you" },
  { id: "design", title: "Design", text: "Color, launcher, welcome message" },
  { id: "install", title: "Install", text: "The website code" },
] as const;

const windowLabel = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : m < 1440 ? `${m / 60} hours` : m === 1440 ? "1 day" : `${m / 1440} days`);

type Form = { notContactedMinutes: number; flagHandoffs: boolean; emailOnNeedsReply: boolean; hideSpam: boolean };

export function SetupTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [testOpen, setTestOpen] = useState(false);
  const settings = useQuery(trpc.inbox.settings.get.queryOptions({ projectId }));
  const chat = useQuery(trpc.aiChat.settings.get.queryOptions({ projectId }));
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => {
    if (settings.data && !form) setForm({ notContactedMinutes: settings.data.notContactedMinutes, flagHandoffs: settings.data.flagHandoffs, emailOnNeedsReply: settings.data.emailOnNeedsReply, hideSpam: settings.data.hideSpam });
  }, [settings.data, form]);
  const dirty = !!form && !!settings.data && (["notContactedMinutes", "flagHandoffs", "emailOnNeedsReply", "hideSpam"] as const).some((k) => form[k] !== settings.data![k]);
  const save = useMutation(
    trpc.inbox.settings.save.mutationOptions({
      onSuccess: () => {
        toast.success("Saved.");
        void queryClient.invalidateQueries({ queryKey: trpc.inbox.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  const setEnabled = useMutation(
    trpc.aiChat.settings.setEnabled.mutationOptions({
      onSuccess: (_d, v) => {
        toast.success(v.enabled ? "The assistant is on." : "The assistant is paused.");
        void queryClient.invalidateQueries({ queryKey: trpc.aiChat.settings.pathKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.inbox.settings.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't change that.")),
    })
  );
  const s = chat.data;
  const canEdit = settings.data?.canEdit ?? false;
  const enabled = s ? s.enabled : (settings.data?.chatEnabled ?? true);
  const pill = !s ? null : s.status === "live" ? <Badge tone="success" dot>Live on your website</Badge> : s.status === "paused" ? <Badge tone="neutral" dot>Paused</Badge> : <Badge tone="neutral" dot>Not installed</Badge>;

  return (
    <>
      <InboxBar
        actions={
          <>
            <Button size="sm" icon={<MessageCircle className="size-3.5" />} onClick={() => setTestOpen(true)}>Test AI chat</Button>
            {canEdit && (
              <Button size="sm" variant="primary" disabled={!dirty || save.isPending} onClick={() => form && save.mutate({ projectId, ...form })}>
                {save.isPending ? "Saving…" : "Save changes"}
              </Button>
            )}
          </>
        }
      />
      <InboxBody>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex flex-col gap-5">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex flex-col gap-1">
                  <span className="flex items-center gap-2.5">
                    <span className="text-base font-semibold">AI assistant</span>
                    {pill}
                  </span>
                  <span className="text-[13px] text-dim">Answers questions, captures leads and sends people to your booking page.</span>
                </div>
                <Toggle checked={enabled} onChange={(next) => setEnabled.mutate({ projectId, enabled: next })} label="AI assistant on" disabled={!canEdit || setEnabled.isPending} />
              </div>
              {SECTIONS.map((sec) => (
                <Link key={sec.id} href={`/inbox/setup/${sec.id}`} className="flex items-center justify-between gap-4 border-t border-divider px-5 py-3.5 hover:bg-sidebar">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold">{sec.title}</span>
                    <span className="text-[13px] text-dim">{sec.text}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-faint" />
                </Link>
              ))}
            </Card>
            <Card>
              <div className="px-5 py-4"><span className="text-base font-semibold">Where leads come from</span></div>
              <SourceRow icon={<MessageCircle className="size-[18px]" />} title="AI chat" text="Visitors who leave a name and phone in the chat" state={enabled ? "On" : "Paused"} on={enabled} href="/inbox/setup/install" />
              <SourceRow icon={<FileText className="size-[18px]" />} title="Website forms" text="Quote and contact forms on your site" state={settings.data?.formsConnected ? "Connected" : "Not set up"} on={!!settings.data?.formsConnected} href="/inbox/setup/install#forms" />
              <SourceRow icon={<Hand className="size-[18px]" />} title="Added by hand" text="Walk-ins and phone calls you type in" state="On" on />
            </Card>
            <Card>
              <div className="flex flex-col gap-0.5 px-5 pt-4 pb-2">
                <span className="text-base font-semibold">Stages</span>
                <span className="text-[13px] text-dim">The steps every contact moves through.</span>
              </div>
              <ol className="px-5 pb-3">
                {STAGES.map((st) => (
                  <li key={st.value} className="flex items-center justify-between gap-4 border-t border-divider py-2.5 text-sm first:border-t-0">
                    <span>{st.label}</span>
                    <span className="text-xs text-dim">{st.who}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
          <div className="flex flex-col gap-5">
            <Card>
              <div className="border-b border-divider px-5 py-4"><span className="text-base font-semibold">Needs reply</span></div>
              <div className="flex flex-col gap-2 px-5 py-4">
                <span className="text-sm">Flag a form lead if nobody contacted them within</span>
                <Select
                  value={form?.notContactedMinutes ?? 120}
                  onChange={(e) => setForm((f) => f && { ...f, notContactedMinutes: Number(e.target.value) })}
                  disabled={!canEdit || !form}
                  aria-label="Not contacted window"
                  className="w-auto"
                >
                  {(settings.data?.windows ?? [30, 60, 120, 240, 1440]).map((m) => (
                    <option key={m} value={m}>{windowLabel(m)}</option>
                  ))}
                </Select>
              </div>
              <ToggleRow label="Flag chats the AI hands to you" checked={form?.flagHandoffs ?? true} onChange={(v) => setForm((f) => f && { ...f, flagHandoffs: v })} disabled={!canEdit || !form} />
            </Card>
            <Card>
              <div className="border-b border-divider px-5 py-4"><span className="text-base font-semibold">Notifications</span></div>
              <ToggleRow label="Email me when someone needs a reply" checked={form?.emailOnNeedsReply ?? true} onChange={(v) => setForm((f) => f && { ...f, emailOnNeedsReply: v })} disabled={!canEdit || !form} first />
              <ToggleRow label="Hide likely spam (sales pitches)" checked={form?.hideSpam ?? true} onChange={(v) => setForm((f) => f && { ...f, hideSpam: v })} disabled={!canEdit || !form} />
            </Card>
          </div>
        </div>
      </InboxBody>
      <TestChatSheet open={testOpen} onOpenChange={setTestOpen} />
    </>
  );
}

function SourceRow({ icon, title, text, state, on, href }: { icon: React.ReactNode; title: string; text: string; state: string; on: boolean; href?: string }) {
  return (
    <div className="flex items-center gap-4 border-t border-divider px-5 py-3.5">
      <IconTile>{icon}</IconTile>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[13px] text-dim">{text}</span>
      </span>
      {href && (
        <Link href={href} className="text-[13px] font-medium text-coral-text hover:text-coral-deep">
          Get the code
        </Link>
      )}
      <Badge tone={on ? "success" : "neutral"}>{state}</Badge>
    </div>
  );
}

function ToggleRow({ label, checked, onChange, disabled, first }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; first?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-4 px-5 py-3.5", !first && "border-t border-divider")}>
      <span className="text-sm">{label}</span>
      <Toggle checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}
