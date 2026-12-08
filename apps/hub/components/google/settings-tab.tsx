"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MapPin, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";

import { Toggle } from "@/components/ai-chat/toggle";
import { Button, ButtonLink } from "@/components/ds/ui/button";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";

import { PinTile, ReviewAvatar, Stars, useInvalidateGoogle, type GoogleData, type ReplyMode } from "./shared";

const MAX_WAIT = 7 * 24 * 60;

const MODES: { id: ReplyMode; title: string; text: string }[] = [
  { id: "off", title: "Off", text: "No AI replies." },
  { id: "suggest", title: "Suggest", text: "AI writes every reply, you approve it before it posts." },
  { id: "auto", title: "Auto", text: "AI replies on its own to good reviews, you approve the rest." },
];

type Form = Omit<GoogleData["settings"], "toneExamples">;

/** Settings tab: replies, website rules, the connected listing, sync and disconnect. */
export function SettingsTab({ data }: { data: GoogleData }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const connected = !!data.connection;
  const { toneExamples, ...initial } = data.settings;
  const [form, setForm] = useState<Form>(initial);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const hoursUnit = initial.waitMinutes >= 60 && initial.waitMinutes % 60 === 0;
  const [unit, setUnit] = useState<"minutes" | "hours">(hoursUnit ? "hours" : "minutes");
  const [wait, setWait] = useState(String(hoursUnit ? initial.waitMinutes / 60 : initial.waitMinutes));
  const waitMinutes = Math.round((Number(wait) || 0) * (unit === "hours" ? 60 : 1));
  const [testing, setTesting] = useState(false);

  const save = useMutation(
    trpc.google.updateSettings.mutationOptions({
      onSuccess: () => {
        toast.success("Settings saved");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );
  const tooLong = waitMinutes > MAX_WAIT;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-5 px-4 py-6 sm:px-7 xl:flex-row xl:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-5 xl:max-w-[900px]">
            {connected ? (
              <Panel title="Replies" text="How the AI answers your Google reviews, in your voice.">
                <div className="flex flex-col gap-5 px-6 pb-6">
                  <div role="radiogroup" aria-label="Reply mode" className="grid gap-3 sm:grid-cols-3">
                    {MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={form.mode === m.id}
                        onClick={() => set("mode", m.id)}
                        className={cn(
                          "flex flex-col gap-1 rounded-card border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
                          form.mode === m.id ? "border-2 border-coral bg-next-row p-[15px]" : "border-line bg-surface hover:bg-canvas"
                        )}
                      >
                        <span className="text-sm font-semibold text-ink">{m.title}</span>
                        <span className="text-[13px] leading-snug text-dim">{m.text}</span>
                      </button>
                    ))}
                  </div>
                  {form.mode !== "off" && (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Reply on its own to" hint="Lower ratings always wait for your OK.">
                          <Select
                            value={form.autoMinRating}
                            disabled={form.mode !== "auto"}
                            onChange={(e) => set("autoMinRating", e.target.value === "5" ? 5 : 4)}
                          >
                            <option value={4}>4 and 5 star reviews</option>
                            <option value={5}>5 star reviews only</option>
                          </Select>
                        </Field>
                        <Field label="Wait before replying" hint="Replies right after a review look automated.">
                          <div className="flex gap-2">
                            <Input type="number" min={0} value={wait} onChange={(e) => setWait(e.target.value)} className="w-24" />
                            <Select value={unit} onChange={(e) => setUnit(e.target.value as "minutes" | "hours")} className="w-32">
                              <option value="minutes">Minutes</option>
                              <option value="hours">Hours</option>
                            </Select>
                          </div>
                        </Field>
                      </div>
                      {tooLong && <p className="-mt-2 text-[13px] text-danger">The longest wait is one week.</p>}
                      <Field label="Sign-off" optional hint="Added to the end of every reply, like “The Jax Auto Lab team”.">
                        <Input value={form.footer} onChange={(e) => set("footer", e.target.value)} maxLength={300} />
                      </Field>
                      <Field
                        label="How you talk to customers"
                        optional
                        hint={
                          toneExamples
                            ? `The AI also copies the tone of your last ${toneExamples} replies on Google.`
                            : "Once you have replies on Google, the AI copies their tone too."
                        }
                      >
                        <Textarea
                          value={form.styleNote}
                          onChange={(e) => set("styleNote", e.target.value)}
                          maxLength={2000}
                          placeholder="Friendly and straight to the point. Use first names. Never mention prices or discounts."
                        />
                      </Field>
                    </>
                  )}
                </div>
              </Panel>
            ) : (
              <Panel title="Replies" text="Connect your Google Business Profile and the AI answers your reviews in your voice.">
                <div className="px-6 pb-6">
                  <ButtonLink href="/google/connect" variant="primary">
                    Connect Google
                  </ButtonLink>
                </div>
              </Panel>
            )}

            <Panel title="Reviews on your website" text="Layout, colors and which reviews show live in the Website widget tab.">
              <div className="px-6 pb-6">
                <ButtonLink href="/google/widget">Open Website widget</ButtonLink>
              </div>
            </Panel>
          </div>

          <aside className="flex w-full flex-col gap-5 xl:w-[340px] xl:shrink-0">
            {connected ? <ListingCard data={data} /> : null}
            <section className="rounded-card border border-line bg-surface p-5">
              <h2 className="text-base font-semibold">Sync</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-3">
                {connected
                  ? "New reviews come in every morning, and every 10 minutes while AI replies are on."
                  : "New reviews come in every morning around 6 AM Eastern."}
              </p>
              {connected && (
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-divider pt-4">
                  <span className="text-[13px] text-ink">Email me when a review needs my OK</span>
                  <Toggle label="Email me when a review needs my OK" checked={form.emailOnNeedsOk} onChange={(v) => set("emailOnNeedsOk", v)} />
                </div>
              )}
              {connected && (
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-[13px] text-ink">Email me when the AI replies on its own</span>
                  <Toggle label="Email me when the AI replies on its own" checked={form.emailOnAutoReply} onChange={(v) => set("emailOnAutoReply", v)} />
                </div>
              )}
            </section>
            {connected && <DisconnectCard />}
          </aside>
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-surface px-4 py-3 sm:px-7">
        {connected && data.aiReady && (
          <Button onClick={() => setTesting(true)}>
            <Sparkles className="size-3.5" />
            Test a reply
          </Button>
        )}
        <Button
          variant="primary"
          disabled={save.isPending || tooLong}
          onClick={() => save.mutate({ projectId, ...form, waitMinutes })}
        >
          Save settings
        </Button>
      </footer>
      {testing && <TestReplyDialog footer={form.footer} styleNote={form.styleNote} onClose={() => setTesting(false)} />}
    </div>
  );
}

function Panel({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface">
      <div className="px-6 pt-5 pb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-0.5 text-[13px] text-dim">{text}</p>
      </div>
      {children}
    </section>
  );
}

function ListingCard({ data }: { data: GoogleData }) {
  const c = data.connection!;
  return (
    <section className="rounded-card border border-line bg-surface p-5">
      <h2 className="text-base font-semibold">Connected listing</h2>
      <div className="mt-3 flex items-start gap-3">
        <PinTile size={36}>
          <MapPin className="size-4" strokeWidth={1.8} />
        </PinTile>
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-ink">{c.name}</span>
          {c.address && <span className="text-[13px] text-ink-3">{c.address}</span>}
          {c.googleEmail && <span className="text-xs text-dim">Google account {c.googleEmail}</span>}
        </div>
      </div>
      <ButtonLink href="/google/connect" size="sm" className="mt-4">
        Change business
      </ButtonLink>
    </section>
  );
}

function DisconnectCard() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const [open, setOpen] = useState(false);
  const disconnect = useMutation(
    trpc.google.disconnect.mutationOptions({
      onSuccess: () => {
        toast.success("Google disconnected");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );
  return (
    <section className="rounded-card border border-danger/25 bg-surface p-5">
      <h2 className="text-base font-semibold">Disconnect</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-3">
        Stops syncing and replies, and removes saved reviews from your website.
      </p>
      <Button size="sm" className="mt-4 border-danger/40 text-danger hover:bg-danger-soft" onClick={() => setOpen(true)}>
        Disconnect Google
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Disconnect Google?"
        description="New reviews stop coming in, AI replies stop, and your saved reviews come off your website. Replies already on Google stay there."
        confirmLabel="Disconnect"
        danger
        onConfirm={() => disconnect.mutate({ projectId })}
      />
    </section>
  );
}

/** Pick a recent review (or paste one) and see the AI reply with the settings on screen, saved or not. */
function TestReplyDialog({ footer, styleNote, onClose }: { footer: string; styleNote: string; onClose: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const recent = useQuery(trpc.google.list.queryOptions({ projectId, filter: "all", stars: "all", q: "" }));
  const samples = (recent.data?.items ?? []).filter((r) => r.text).slice(0, 8);
  const [pick, setPick] = useState<string>("paste");
  const [pasted, setPasted] = useState("");
  const [rating, setRating] = useState(5);
  const sample = samples.find((s) => s.id === pick);
  const test = useMutation(trpc.google.testReply.mutationOptions({ onError: (e) => toast.error(e.message) }));

  const run = () =>
    test.mutate({
      projectId,
      rating: sample?.rating ?? rating,
      reviewerName: sample?.author ?? "A customer",
      comment: sample?.text ?? (pasted.trim() || null),
      footer,
      styleNote,
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Test a reply</DialogTitle>
          <DialogDescription>Uses the settings on this page, saved or not. Nothing is posted.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Review">
            <Select value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="paste">Paste a review…</option>
              {samples.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.rating}★ {s.author}: {s.text!.slice(0, 60)}
                  {s.text!.length > 60 ? "…" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {sample ? (
            <div className="flex gap-2.5 rounded-inner border border-line bg-canvas p-3">
              <ReviewAvatar name={sample.author} photo={sample.photo} />
              <div className="flex min-w-0 flex-col gap-1">
                <Stars rating={sample.rating} />
                <p className="line-clamp-4 text-[13px] text-ink-3">{sample.text}</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Select value={rating} onChange={(e) => setRating(Number(e.target.value))} className="w-40" aria-label="Stars">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} star{n === 1 ? "" : "s"}
                  </option>
                ))}
              </Select>
              <Textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste or type a review" aria-label="Review text" />
            </div>
          )}
          {test.data && (
            <div className="rounded-inner border border-ai-line bg-ai-soft p-3">
              <span className="text-[13px] font-semibold text-coral-deep">AI reply</span>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink">{test.data.draft}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" disabled={test.isPending || (!sample && !pasted.trim())} onClick={run}>
            <Sparkles className="size-3.5" />
            {test.isPending ? "Writing…" : test.data ? "Try again" : "Write a reply"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
