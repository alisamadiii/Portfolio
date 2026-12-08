"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Code, Laptop, Monitor, Moon, Smartphone, Sun } from "lucide-react";
import { toast } from "sonner";

import {
  COUNTS,
  HEX_RE,
  LAYOUTS,
  PRESETS,
  widgetPayload,
  type ReviewWidgetLayout,
  type WidgetPayload,
  type WidgetSettings,
} from "@workspace/trpc/lib/review-widget-shared";
import { useTRPC } from "@workspace/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { AiPromptBlock, CopyBlock } from "@/components/agency/install-snippet";
import { AccentPicker } from "@/components/ai-chat/accent-picker";
import { Toggle } from "@/components/ai-chat/toggle";
import { API_URL } from "@/components/ai-chat/widget-frame";
import { Button } from "@/components/ds/ui/button";
import { Input, Select } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { reviewsWidgetPrompt } from "@/lib/embed-prompts";

import { InstallCard } from "./install-card";
import { useInvalidateGoogle, type GoogleData } from "./shared";

type Draft = WidgetSettings & { autoShow: boolean };

/** Google → Website widget: pick a layout, color and theme; the preview is the real script. */
export function WidgetTab({ data }: { data: GoogleData }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const saved = useQuery(trpc.google.widget.get.queryOptions({ projectId }));
  // "From logo" in the color picker, same as the AI chat.
  const projects = useQuery(trpc.cms.repos.listMine.queryOptions());
  const logoUrl = projects.data?.find((p) => p.projectId === projectId)?.logoUrl ?? null;
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (saved.data && !draft) setDraft(saved.data.saved);
  }, [saved.data, draft]);

  // Turning "automatic 5★" on or off changes WHICH reviews show: re-read with the unsaved value.
  const preview = useQuery(
    trpc.google.widget.get.queryOptions(
      { projectId, autoShow: draft?.autoShow },
      { enabled: !!draft && draft.autoShow !== saved.data?.saved.autoShow, placeholderData: (prev) => prev }
    )
  );
  const source = draft && draft.autoShow !== saved.data?.saved.autoShow ? (preview.data ?? saved.data) : saved.data;

  const payload = useMemo<WidgetPayload | null>(() => {
    if (!draft || !source) return null;
    const { autoShow: _autoShow, ...settings } = draft;
    return widgetPayload(settings, source.payload.summary, source.payload.stars, source.payload.reviews);
  }, [draft, source]);

  const dirty = !!draft && !!saved.data && JSON.stringify(draft) !== JSON.stringify(saved.data.saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [embedOpen, setEmbedOpen] = useState(false);
  const save = useMutation(
    trpc.google.widget.save.mutationOptions({
      onSuccess: async () => {
        toast.success("Published. Your website shows it within a minute.");
        await saved.refetch();
        setDraft(null);
        void invalidate();
      },
      onError: (e) => toast.error(e.message),
    })
  );

  if (!draft || !payload) {
    return (
      <div className="flex flex-1 gap-4 p-7">
        <Skeleton className="h-full w-[360px] rounded-card" />
        <Skeleton className="h-full flex-1 rounded-card" />
      </div>
    );
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const layoutName = LAYOUTS.find((l) => l.id === draft.layout)?.name ?? "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="flex flex-col overflow-y-auto border-line lg:w-[380px] lg:shrink-0 lg:border-r">
          <Section title="Layout" text="Pick how reviews look on your website.">
            <div className="grid grid-cols-2 gap-2.5">
              {LAYOUTS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={draft.layout === l.id}
                  onClick={() => set("layout", l.id)}
                  className={cn(
                    "flex flex-col gap-2 rounded-card border bg-surface p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                    draft.layout === l.id ? "border-2 border-coral p-[9px]" : "border-line hover:bg-canvas"
                  )}
                >
                  <Schematic id={l.id} />
                  <span className="flex flex-col px-0.5">
                    <span className="text-[13px] font-semibold text-ink">{l.name}</span>
                    <span className="text-xs leading-snug text-dim">{l.text}</span>
                  </span>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Primary color" text="Stars, buttons and highlights use it. Text on it turns dark or white to stay readable.">
            <div className="flex flex-wrap items-center gap-2.5">
              {PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  aria-pressed={draft.accent.toLowerCase() === c.toLowerCase()}
                  onClick={() => set("accent", c)}
                  style={{ background: c }}
                  className={cn(
                    "size-9 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                    draft.accent.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink ring-offset-2"
                  )}
                />
              ))}
              <AccentPicker value={draft.accent} onChange={(v) => set("accent", v)} logoUrl={logoUrl} />
            </div>
          </Section>

          <Section title="Theme" text={draft.theme === "auto" ? "Light or dark, following each visitor's device." : undefined}>
            <div className="inline-flex gap-0.5 self-start rounded-control bg-subtle p-[3px]">
              {(
                [
                  ["light", "Light", Sun],
                  ["dark", "Dark", Moon],
                  ["auto", "System", Laptop],
                ] as const
              ).map(([theme, label, Icon]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={draft.theme === theme}
                  onClick={() => set("theme", theme)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                    draft.theme === theme ? "bg-surface font-medium text-ink shadow-tab" : "text-ink-3 hover:text-ink"
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="What to show" text="Hide or show single reviews in the Reviews tab.">
            <Row label="Show new 5-star reviews automatically">
              <Toggle label="Show new 5-star reviews automatically" checked={draft.autoShow} onChange={(v) => set("autoShow", v)} />
            </Row>
            <Row label="Show my replies">
              <Toggle label="Show my replies" checked={draft.showReplies} onChange={(v) => set("showReplies", v)} />
            </Row>
            <Row label="How many reviews">
              <Select
                value={draft.count}
                onChange={(e) => set("count", Number(e.target.value))}
                className="h-8 w-24 text-[13px]"
                aria-label="How many reviews"
              >
                {COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "All" : n}
                  </option>
                ))}
              </Select>
            </Row>
            {draft.layout === "badge" ? (
              <Row label="Corner">
                <Select
                  value={draft.badgeSide}
                  onChange={(e) => set("badgeSide", e.target.value === "right" ? "right" : "left")}
                  className="h-8 w-28 text-[13px]"
                  aria-label="Corner"
                >
                  <option value="left">Bottom left</option>
                  <option value="right">Bottom right</option>
                </Select>
              </Row>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] text-ink">Title</span>
                <Input value={draft.title} maxLength={120} onChange={(e) => set("title", e.target.value)} className="h-9" />
              </label>
            )}
          </Section>
        </aside>

        <section className="flex min-h-[520px] min-w-0 flex-1 flex-col bg-canvas">
          <div className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
            <span className="text-sm font-semibold text-ink">Live preview</span>
            <span className="text-[13px] text-dim">{layoutName}</span>
            <span className="flex-1" />
            <div className="inline-flex gap-0.5 rounded-control bg-subtle p-[3px]">
              {(
                [
                  ["desktop", "Desktop", Monitor],
                  ["phone", "Phone", Smartphone],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={device === id}
                  onClick={() => setDevice(id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                    device === id ? "bg-surface font-medium text-ink shadow-tab" : "text-ink-3 hover:text-ink"
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
            {payload.reviews.length === 0 ? (
              <div className="mx-auto max-w-md rounded-card border border-line bg-surface p-6 text-center text-sm text-dim">
                No reviews to show yet. Once reviews are marked &quot;On website&quot; on the Reviews tab, they appear here. On
                your site the widget stays hidden until then.
              </div>
            ) : (
              <div
                className={cn(
                  "mx-auto flex h-full min-h-[480px] flex-col overflow-hidden rounded-card border border-line bg-surface shadow-[0_8px_28px_rgba(34,31,28,.08)]",
                  device === "phone" ? "max-w-[390px]" : "max-w-[1200px]"
                )}
              >
                <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-line bg-sidebar px-3">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-2.5 rounded-full bg-line-strong" />
                  ))}
                  <span className="ml-2 truncate text-xs text-dim">{data.domain ?? "your-website.com"}</span>
                </div>
                <ReviewsWidgetFrame payload={payload} />
              </div>
            )}
          </div>
        </section>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-4 py-3 sm:px-7">
        <span className="mr-auto text-[13px] text-dim">
          {saved.data?.version ? "On your website: updates by itself when new reviews come in." : "Not on your website yet: copy the embed code, then Save and publish."}
        </span>
        <Button onClick={() => setEmbedOpen(true)}>
          <Code className="size-3.5" />
          Copy embed code
        </Button>
        <Button variant="primary" disabled={!dirty || save.isPending || !HEX_RE.test(draft.accent)} onClick={() => save.mutate({ projectId, ...draft, count: draft.count as 6 | 12 | 0 })}>
          Save and publish
        </Button>
      </footer>
      {embedOpen && <EmbedDialog onClose={() => setEmbedOpen(false)} />}
    </div>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-line px-5 py-5 sm:px-6">
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {text && <p className="mt-0.5 text-[13px] text-dim">{text}</p>}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-ink">{label}</span>
      {children}
    </div>
  );
}

/** The real reviews-widget.js in a sandboxed iframe; the unsaved settings are posted on every change. */
function ReviewsWidgetFrame({ payload }: { payload: WidgetPayload }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const latest = useRef(payload);
  latest.current = payload;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.type !== "ahreviews:ready") return;
      ready.current = true;
      ref.current?.contentWindow?.postMessage({ type: "ahreviews:config", payload: latest.current }, "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (ready.current) ref.current?.contentWindow?.postMessage({ type: "ahreviews:config", payload }, "*");
  }, [payload]);

  // The page behind the widget follows its theme (System = this device's setting).
  const theme = payload.settings.theme;
  const bg =
    theme === "dark"
      ? "background:#141312"
      : theme === "auto"
        ? "background:#fff}@media (prefers-color-scheme:dark){body{background:#141312}"
        : "background:#fff";
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,system-ui,sans-serif;${bg}}</style></head>
<body><div data-ah-reviews></div><script src="${API_URL}/reviews-widget.js" data-preview="1"></script></body></html>`;
  return (
    <iframe
      ref={ref}
      title="Reviews widget preview"
      sandbox="allow-scripts allow-popups"
      srcDoc={srcDoc}
      // A new document per theme so the page behind the widget matches it.
      key={theme}
      className="min-h-0 w-full flex-1 border-0"
    />
  );
}

function EmbedDialog({ onClose }: { onClose: () => void }) {
  const projectId = useProjectId();
  const snippet = `<div data-ah-reviews></div>\n<script src="${API_URL}/reviews-widget.js" data-key="${projectId}" defer></script>`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Add the widget to your website</DialogTitle>
          <DialogDescription>
            Put the empty div where the reviews go and the script tag once on the page. Add data-layout=&quot;strip&quot; to a
            div to use another layout in that spot.
          </DialogDescription>
        </DialogHeader>
        {/* min-w-0: long code lines scroll inside their block instead of widening the dialog. */}
        <div className="flex min-w-0 flex-col gap-4">
          <CopyBlock code={snippet} />
          <AiPromptBlock prompt={reviewsWidgetPrompt({ apiUrl: API_URL, projectId })} />
          <details className="min-w-0 rounded-card border border-line">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">Build your own layout instead</summary>
            <div className="min-w-0 border-t border-line">
              <InstallCard />
            </div>
          </details>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Tiny CSS drawing of each layout for the picker tiles. */
function Schematic({ id }: { id: ReviewWidgetLayout }) {
  const box = "rounded-[3px] border border-line bg-surface";
  const bar = "h-1.5 rounded-full bg-line-strong";
  const accent = "rounded-[3px] bg-coral";
  const body = (() => {
    switch (id) {
      case "carousel":
        return (
          <div className="flex w-full flex-col gap-1.5">
            <div className={cn(bar, "w-1/3")} />
            <div className="flex gap-1">{[0, 1, 2].map((i) => <div key={i} className={cn(box, "h-7 flex-1")} />)}</div>
          </div>
        );
      case "masonry":
        return (
          <div className="grid w-full grid-cols-3 gap-1">
            {[5, 7, 4, 6, 4, 7].map((h, i) => <div key={i} className={box} style={{ height: h * 3 }} />)}
          </div>
        );
      case "quote":
        return (
          <div className="flex w-full flex-col items-center gap-1.5">
            <div className="size-3 rounded-full bg-coral" />
            <div className={cn(bar, "w-4/5")} />
            <div className={cn(bar, "w-3/5")} />
          </div>
        );
      case "marquee":
        return (
          <div className="flex w-full flex-col gap-1">
            {[0, 1].map((r) => (
              <div key={r} className={cn("flex gap-1", r && "pl-3")}>{[0, 1, 2].map((i) => <div key={i} className={cn(box, "h-4 w-10 shrink-0")} />)}</div>
            ))}
          </div>
        );
      case "badge":
        return (
          <div className="relative h-full w-full">
            <div className={cn(box, "absolute top-1 left-1 h-6 w-14")} />
            <div className="absolute bottom-1 left-1 h-2.5 w-12 rounded-full border border-coral bg-surface" />
          </div>
        );
      case "summary":
        return (
          <div className="flex w-full gap-1.5">
            <div className="flex w-1/3 flex-col gap-1 rounded-[3px] bg-subtle p-1">
              <div className="h-1.5 w-full rounded-full bg-coral" />
              <div className={bar} />
              <div className={bar} />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">{[0, 1, 2].map((i) => <div key={i} className={bar} />)}</div>
          </div>
        );
      case "bubbles":
        return (
          <div className="flex w-full flex-col gap-1">
            <div className="h-2.5 w-3/5 rounded-full bg-subtle" />
            <div className="h-2.5 w-1/2 self-end rounded-full bg-coral" />
            <div className="h-2.5 w-2/3 rounded-full bg-subtle" />
          </div>
        );
      case "spotlight":
        return (
          <div className="flex w-full gap-1">
            <div className={cn(accent, "h-10 w-1/2")} />
            <div className="flex flex-1 flex-col gap-1">{[0, 1, 2].map((i) => <div key={i} className={cn(box, "h-2.5")} />)}</div>
          </div>
        );
      case "strip":
        return <div className={cn(box, "h-3.5 w-full")} />;
      case "photo-cards":
        return (
          <div className="flex w-full gap-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1 rounded-[3px] bg-subtle py-1">
                <div className="size-3 rounded-full bg-line-strong ring-1 ring-coral" />
                <div className="h-1 w-3/4 rounded-full bg-line-strong" />
              </div>
            ))}
          </div>
        );
    }
  })();
  return <div className="flex h-14 items-center justify-center rounded-inner bg-canvas px-2.5">{body}</div>;
}
