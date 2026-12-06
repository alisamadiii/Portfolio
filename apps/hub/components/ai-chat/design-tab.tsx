"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";

import type { ChatDesign } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { COLOR_PRESETS, HEX_RE, MAX_SUGGESTIONS, assistantDisplayName, defaultWelcome } from "@workspace/trpc/lib/ai-chat/shared";
import type { WidgetConfig } from "@workspace/trpc/lib/ai-chat/types";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { Toggle } from "./toggle";
import { WidgetFrame } from "./widget-frame";

/** Brand, launcher, welcome and behavior. Every change updates the live preview; Publish (header) makes it live. */
export function DesignTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.aiChat.settings.get.queryOptions({ projectId }));
  const [design, setDesign] = useState<ChatDesign | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useMutation(
    trpc.aiChat.settings.saveDraft.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.settings.pathKey() }),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  const presign = useMutation(trpc.aiChat.settings.presignLogo.mutationOptions());

  useEffect(() => {
    if (q.data && !design) setDesign(q.data.draft);
  }, [q.data, design]);

  const update = (patch: Partial<ChatDesign>) => {
    if (!design) return;
    const next = { ...design, ...patch };
    setDesign(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save.mutate({ projectId, design: patch }), 500);
  };

  const preview = useMemo<WidgetConfig | null>(() => {
    if (!design || !q.data) return null;
    const name = assistantDisplayName(design, q.data.businessName);
    return {
      ...q.data.preview,
      name,
      initial: (name[0] ?? "A").toUpperCase(),
      logoUrl: design.logoKey ? logoUrlFor(q.data.preview.logoUrl, design.logoKey, q.data.draft.logoKey) : q.data.projectLogoUrl,
      accent: design.accent,
      theme: design.theme,
      position: design.position,
      launcherStyle: design.launcherStyle,
      launcherLabel: design.launcherLabel,
      welcome: design.welcome || defaultWelcome(q.data.businessName),
      suggestions: design.suggestions,
      behavior: { autoOpenAfterSec: design.autoOpenAfterSec, askContactFirst: design.askContactFirst, sound: design.sound, poweredBy: design.poweredBy },
    };
  }, [design, q.data]);

  if (q.isPending || !design) return <Skeleton className="h-[520px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load the design.")}</p>;
  const canEdit = q.data.canEdit;

  const uploadLogo = async (file: File) => {
    try {
      const signed = await presign.mutateAsync({ projectId, filename: file.name, contentType: file.type, contentLength: file.size });
      // Presigned R2 URL: plain fetch, no auth header (S3 rejects it).
      const put = await fetch(signed.uploadUrl, { method: "PUT", headers: signed.headers, body: file });
      if (!put.ok) throw new Error("Upload failed.");
      update({ logoKey: signed.key });
      void queryClient.invalidateQueries({ queryKey: trpc.aiChat.settings.pathKey() });
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't upload the logo."));
    }
  };

  return (
    <div className="flex flex-wrap items-start gap-5">
      <fieldset disabled={!canEdit} className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Brand</h2>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Color</span>
            <span className="text-[13px] text-dim">Buttons, your messages and the launcher. Text color adjusts so it stays readable.</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((c) => (
                <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => update({ accent: c })} className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface transition-shadow", design.accent.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink")} style={{ backgroundColor: c }} />
              ))}
              <HexInput value={design.accent} onChange={(accent) => update({ accent })} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Theme</span>
            <div className="self-start"><SegmentedTabs items={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "auto", label: "Match visitor's device" }]} value={design.theme} onChange={(id) => update({ theme: id as ChatDesign["theme"] })} label="Theme" /></div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Logo</span>
            <span className="text-[13px] text-dim">Shown in the chat header. Without one, your business logo from Settings is used, else the first letter of the name.</span>
            <div className="mt-1 flex items-center gap-3">
              <span className={cn("flex size-10 items-center justify-center overflow-hidden rounded-full text-[15px] font-semibold", preview?.logoUrl && "border border-line bg-surface p-[3px]")} style={preview?.logoUrl ? undefined : { backgroundColor: design.accent, color: onAccentFor(design.accent) }}>
                {preview?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small R2 logo preview
                  <img src={preview.logoUrl} alt="" className="size-full rounded-full object-contain" />
                ) : preview?.initial}
              </span>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3.5 text-sm font-medium hover:bg-canvas">
                <Upload className="size-4" /> Upload logo
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadLogo(f); e.target.value = ""; }} />
              </label>
              {design.logoKey ? <Button variant="ghost" size="sm" onClick={() => update({ logoKey: null })}>Use the business logo</Button> : <span className="text-[13px] text-dim">or keep the business logo</span>}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Launcher</h2>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Position</span>
            <div className="self-start"><SegmentedTabs items={[{ id: "right", label: "Bottom right" }, { id: "left", label: "Bottom left" }]} value={design.position} onChange={(id) => update({ position: id as ChatDesign["position"] })} label="Position" /></div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Style</span>
            <div className="self-start"><SegmentedTabs items={[{ id: "round", label: "Round button" }, { id: "label", label: "Button with label" }]} value={design.launcherStyle} onChange={(id) => update({ launcherStyle: id as ChatDesign["launcherStyle"] })} label="Launcher style" /></div>
          </div>
          <Field label="Label" hint="Only for “Button with label”.">
            <Input value={design.launcherLabel} onChange={(e) => update({ launcherLabel: e.target.value })} maxLength={40} disabled={design.launcherStyle !== "label"} />
          </Field>
        </Card>

        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Welcome</h2>
          <Field label="Assistant name" hint="How it introduces itself.">
            <Input value={design.assistantName} onChange={(e) => update({ assistantName: e.target.value })} placeholder={q.data.businessName ?? "Assistant"} maxLength={60} />
          </Field>
          <Field label="First message">
            <Textarea value={design.welcome} onChange={(e) => update({ welcome: e.target.value })} placeholder={defaultWelcome(q.data.businessName)} maxLength={400} rows={3} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Suggested questions</span>
            <span className="text-[13px] text-dim">Tappable buttons under the first message. Up to {MAX_SUGGESTIONS}.</span>
            {design.suggestions.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="flex gap-0.5">
                  <button type="button" aria-label="Move up" disabled={i === 0} className="text-faint hover:text-ink disabled:opacity-30" onClick={() => update({ suggestions: swap(design.suggestions, i, i - 1) })}><ArrowUp className="size-4" /></button>
                  <button type="button" aria-label="Move down" disabled={i === design.suggestions.length - 1} className="text-faint hover:text-ink disabled:opacity-30" onClick={() => update({ suggestions: swap(design.suggestions, i, i + 1) })}><ArrowDown className="size-4" /></button>
                </span>
                <Input value={s} maxLength={60} onChange={(e) => update({ suggestions: design.suggestions.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" aria-label="Remove" className="text-faint hover:text-danger" onClick={() => update({ suggestions: design.suggestions.filter((_, j) => j !== i) })}><X className="size-4" /></button>
              </div>
            ))}
            {design.suggestions.length < MAX_SUGGESTIONS && (
              <Button variant="subtle" size="sm" icon={<Plus className="size-3.5" />} className="self-start" onClick={() => update({ suggestions: [...design.suggestions, "New question"] })}>Add question</Button>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Behavior" divided />
          <BehaviorRow title="Open by itself on first visit" text="After 20 seconds, once per visitor." checked={design.autoOpenAfterSec != null} onChange={(v) => update({ autoOpenAfterSec: v ? 20 : null })} />
          <BehaviorRow title="Ask for contact details first" text="Name and phone before the chat starts. Fewer chats, more leads." checked={design.askContactFirst} onChange={(v) => update({ askContactFirst: v })} />
          <BehaviorRow title="Play a sound on new replies" text="Only while the chat is open." checked={design.sound} onChange={(v) => update({ sound: v })} />
          <BehaviorRow title="Show “Powered by Ali Samadi Agency”" text="Small line under the message box." checked={design.poweredBy} onChange={(v) => update({ poweredBy: v })} />
        </Card>
      </fieldset>

      <aside className="flex max-w-[380px] flex-[1_1_320px] flex-col gap-2 max-md:max-w-none md:sticky md:top-[76px] md:self-start">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-dim">Live preview</span>
          <span className="text-faint">{save.isPending ? "Saving…" : q.data.pending ? "Unpublished changes" : "Up to date"}</span>
        </div>
        <div className="h-[min(640px,calc(100dvh-140px))] overflow-hidden rounded-card border border-line bg-canvas">
          <WidgetFrame mode="preview" config={preview} businessName={q.data.businessName} className="h-full w-full border-0" />
        </div>
      </aside>
    </div>
  );
}

const swap = (arr: string[], i: number, j: number) => {
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
};

const onAccentFor = (hex: string) => {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]! > 0.4 ? "#1D1D1F" : "#FFFFFF";
};

/** The public URL for a logo key: the server already resolved the draft's key; a freshly uploaded key shares its base. */
const logoUrlFor = (knownUrl: string | null, key: string, knownKey: string | null) => {
  if (knownUrl && knownKey === key) return knownUrl;
  if (knownUrl && knownKey) return knownUrl.slice(0, knownUrl.length - knownKey.length) + key;
  return null;
};

function HexInput({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="ml-1 inline-flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5 text-sm">
      <span className="size-4 rounded-sm" style={{ backgroundColor: HEX_RE.test(text) ? text : value }} />
      <input value={text} onChange={(e) => { setText(e.target.value); if (HEX_RE.test(e.target.value)) onChange(e.target.value.toUpperCase()); }} className="w-[76px] bg-transparent outline-none" aria-label="Hex color" maxLength={7} />
    </label>
  );
}

function BehaviorRow({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-divider px-6 py-4 first-of-type:border-t-0">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[13px] text-dim">{text}</span>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}
