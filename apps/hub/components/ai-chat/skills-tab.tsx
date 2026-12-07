"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, CalendarDays, Headphones, LayoutGrid, Link2, MessageCircle, Plus, Trash2, UserPlus, Wand2 } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { toast } from "sonner";

import type { ChatScriptStep, ChatStepType } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { WithSide } from "@/components/ds/layout/app-shell";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ds/ui/card";
import { Field, Input, Select } from "@/components/ds/ui/field";
import { IconTile } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { parseList } from "@/lib/parse-list";
import { handleCmsError } from "@/lib/trpc-errors";

import { Toggle } from "./toggle";

type Skill = RouterOutputs["aiChat"]["skills"]["list"]["skills"][number];

const ICONS: Record<string, React.ReactNode> = {
  answer: <MessageCircle className="size-5" />,
  products: <LayoutGrid className="size-5" />,
  leads: <UserPlus className="size-5" />,
  handoff: <Headphones className="size-5" />,
  booking_link: <CalendarDays className="size-5" />,
  custom: <Wand2 className="size-5" />,
};

const STEP_STYLE: Record<ChatStepType, { badge: string; kind: string }> = {
  when: { badge: "bg-badge-neutral text-ink-3", kind: "Trigger" },
  ask: { badge: "bg-info-soft text-info-text", kind: "Question" },
  do: { badge: "bg-coral-soft text-coral-deep", kind: "Action" },
  show: { badge: "bg-success-soft text-success-text", kind: "Reply" },
  say: { badge: "bg-success-soft text-success-text", kind: "Reply" },
};
const STEP_TYPES: ChatStepType[] = ["when", "ask", "do", "show", "say"];
const TOOLS = ["show_links", "show_choices", "search_products", "save_lead", "handoff", "report_unknown", "knowledge"];

/**
 * Skills tab: the list (toggles, Edit script) or, with `?skill=<id>`, the
 * script editor for one skill with a Back row. URL state so refresh and
 * deep links land on the same view.
 */
export function SkillsTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.aiChat.skills.list.queryOptions({ projectId }));
  const [skillId, setSkillId] = useQueryState("skill", parseAsString);
  const [newOpen, setNewOpen] = useState(false);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.skills.pathKey() });
  const toggle = useMutation(trpc.aiChat.skills.toggle.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't change the skill.")) }));

  const skills = useMemo(() => q.data?.skills ?? [], [q.data]);
  const selected = skillId ? skills.find((s) => s.id === skillId) ?? null : null;
  const openEditor = (id: string | null) => {
    void setSkillId(id);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };
  // An id the list doesn't know yet (just created, or stale) shows the list
  // until the next refetch; the URL is left alone so a fresh skill opens itself.

  if (q.isPending) return <Skeleton className="h-[420px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load skills.")}</p>;
  const conn = q.data.connections;

  const connection = (s: Skill) =>
    s.type === "products" ? (conn.catalog.length ? `Product catalog · ${conn.catalog.map(cap).join(", ")}` : "No catalog connected yet") :
    s.type === "leads" ? "Leads" :
    s.type === "handoff" ? (conn.notifyEmail ? `Email to ${conn.notifyEmail}` : "Email to the business") :
    s.type === "booking_link" ? (conn.bookingUrl ? conn.bookingUrl : "No booking link yet (Knowledge › Booking link)") :
    s.type === "answer" ? "Knowledge" : "Script";

  if (selected) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-4" />} onClick={() => openEditor(null)} aria-label="Back to skills" className="-ml-2 text-ink hover:text-ink-2">
            Skills
          </Button>
        </div>
        <ScriptEditor key={selected.id} skill={selected} connections={conn} onBack={() => openEditor(null)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title={<CardTitle title="Skills" text="Things the assistant can do, not just say. Each skill follows a script you control." />} action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setNewOpen(true)}>New skill</Button>} divided />
        <ul>
          {skills.map((s) => (
            <li key={s.id} className="flex items-center gap-4 border-b border-divider px-6 py-4 last:border-b-0 max-md:flex-wrap">
              <IconTile>{ICONS[s.type] ?? ICONS.custom}</IconTile>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-[13px] text-dim">{s.description}</span>
                <span className="inline-flex items-center gap-1 text-xs text-faint"><Link2 className="size-3" /> {connection(s)}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Button size="sm" onClick={() => openEditor(s.id)}>Edit script</Button>
                <Toggle checked={s.enabled || s.type === "answer"} disabled={s.type === "answer" || toggle.isPending} onChange={(v) => toggle.mutate({ projectId, id: s.id, enabled: v })} label={`${s.name} on`} />
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {newOpen && <NewSkillDialog onClose={() => setNewOpen(false)} onCreated={(id) => { setNewOpen(false); openEditor(id); }} />}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function ScriptEditor({ skill, connections, onBack }: { skill: Skill; connections: RouterOutputs["aiChat"]["skills"]["list"]["connections"]; onBack: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [steps, setSteps] = useState<ChatScriptStep[]>(skill.script);
  const [name, setName] = useState(skill.name);
  const [settings, setSettings] = useState(skill.settings);
  const [testing, setTesting] = useState(false);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.skills.pathKey() });
  const save = useMutation(trpc.aiChat.skills.saveScript.mutationOptions({ onSuccess: () => { toast.success("Script saved."); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't save the script.")) }));
  const reset = useMutation(trpc.aiChat.skills.reset.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't reset.")) }));
  const remove = useMutation(trpc.aiChat.skills.delete.mutationOptions({ onSuccess: () => { invalidate(); onBack(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't delete.")) }));
  const dirty = JSON.stringify(steps) !== JSON.stringify(skill.script) || name !== skill.name || JSON.stringify(settings) !== JSON.stringify(skill.settings);

  const update = (i: number, patch: Partial<ChatScriptStep>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setSteps(next);
  };

  return (
    <WithSide
      compact
      stickySide
      side={
        <>
          <ConnectedCard skill={skill} connections={connections} />
          <Card className="flex flex-col gap-3 p-5">
            <span className="text-[15px] font-semibold">Step types</span>
            {STEP_TYPES.map((t) => (
              <div key={t} className="flex items-start gap-3 text-[13px]">
                <span className={cn("inline-flex h-[22px] w-[52px] shrink-0 items-center justify-center rounded text-xs font-medium", STEP_STYLE[t].badge)}>{cap(t)}</span>
                <span className="text-dim">{{ when: "What makes the skill start.", ask: "A question. Can offer buttons.", do: "An action in a connected tool: catalog, links, contacts.", show: "Rich reply: links, products, a card.", say: "A message. Use {curly} words for answers." }[t]}</span>
              </div>
            ))}
          </Card>
          {skill.type === "products" && (
            <Card className="flex flex-col gap-4 p-5">
              <span className="text-[15px] font-semibold">Carousel settings</span>
              <Field label="Products per carousel" hint="The rest go behind a “See all” card.">
                <Select value={String(settings.perCarousel ?? 10)} onChange={(e) => setSettings({ ...settings, perCarousel: Number(e.target.value) })}>
                  {[4, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </Field>
              <Field label="When tapped">
                <Select value={settings.openInNewTab === false ? "same" : "new"} onChange={(e) => setSettings({ ...settings, openInNewTab: e.target.value === "new" })}>
                  <option value="new">Open in new tab</option>
                  <option value="same">Open in same tab</option>
                </Select>
              </Field>
            </Card>
          )}
        </>
      }
    >
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] text-dim">Script</span>
            {skill.type === "custom" ? <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-[260px] text-base font-semibold" /> : <span className="text-base font-semibold">{skill.name}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {skill.type !== "custom" && <Button size="sm" variant="ghost" onClick={() => reset.mutate({ projectId, id: skill.id })}>Reset to default</Button>}
            {skill.type === "custom" && <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => remove.mutate({ projectId, id: skill.id })}>Delete</Button>}
            <Button size="sm" onClick={() => setTesting(true)}>Test script</Button>
            <Button size="sm" variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate({ projectId, id: skill.id, name: skill.type === "custom" ? name : undefined, script: steps, settings })}>Save script</Button>
          </div>
        </div>
        <ol className="relative flex flex-col gap-3 border-t border-divider px-6 py-5 before:absolute before:top-5 before:bottom-5 before:left-[39px] before:w-0.5 before:bg-divider">
          {steps.map((s, i) => (
            <li key={i} className="relative flex items-start gap-4">
              <span className="z-[1] mt-3 flex size-7 shrink-0 items-center justify-center rounded-full bg-tile text-xs font-semibold text-ink-3">{i + 1}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-inner border border-line bg-surface p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={s.type} onChange={(e) => update(i, { type: e.target.value as ChatStepType })} className="h-7 w-[92px] text-xs">
                    {STEP_TYPES.map((t) => <option key={t} value={t}>{cap(t)}</option>)}
                  </Select>
                  <span className="text-xs text-faint">{STEP_STYLE[s.type].kind}</span>
                  {s.type === "do" && (
                    <Select value={s.tool ?? ""} onChange={(e) => update(i, { tool: e.target.value || undefined })} className="h-7 w-[160px] text-xs">
                      <option value="">Pick a tool</option>
                      {TOOLS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  )}
                  <span className="ml-auto flex gap-1">
                    <button type="button" aria-label="Move up" className="text-faint hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></button>
                    <button type="button" aria-label="Move down" className="text-faint hover:text-ink disabled:opacity-30" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></button>
                    <button type="button" aria-label="Remove step" className="text-faint hover:text-danger disabled:opacity-30" disabled={steps.length <= 1} onClick={() => setSteps(steps.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                  </span>
                </div>
                <Input value={s.text} onChange={(e) => update(i, { text: e.target.value })} maxLength={400} />
                <Input value={s.note ?? ""} onChange={(e) => update(i, { note: e.target.value || undefined })} placeholder="Optional note for the assistant" className="h-8 text-[13px]" maxLength={300} />
                {s.type === "ask" && (
                  <RequiredInput value={s.required ?? []} onChange={(required) => update(i, { required: required.length ? required : undefined })} />
                )}
              </div>
            </li>
          ))}
        </ol>
        <div className="px-6 pb-5 pl-[68px]">
          <Button variant="subtle" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setSteps([...steps, { type: "say", text: "" }])}>Add step</Button>
        </div>
      </Card>
      {testing && <TestScriptDialog skill={{ ...skill, script: steps }} onClose={() => setTesting(false)} />}
    </WithSide>
  );
}

/** Comma list of required answers. Local text while typing (spaces and commas stay), parsed on blur / Enter. */
function RequiredInput({ value, onChange }: { value: string[]; onChange: (required: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  const joined = value.join(", ");
  useEffect(() => { setText((t) => (parseList(t).join(", ") === joined ? t : joined)); }, [joined]);
  const commit = () => onChange(parseList(text));
  return (
    <Input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }}
      placeholder="Required answers, e.g. name, phone"
      className="h-8 text-[13px]"
    />
  );
}

/** What the skill is wired to, editable where it is a setting (booking link), linked elsewhere. */
function ConnectedCard({ skill, connections }: { skill: Skill; connections: RouterOutputs["aiChat"]["skills"]["list"]["connections"] }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [bookingUrl, setBookingUrl] = useState(connections.bookingUrl ?? "");
  const save = useMutation(
    trpc.aiChat.knowledge.saveTalk.mutationOptions({
      onSuccess: () => { toast.success("Booking link saved."); void queryClient.invalidateQueries({ queryKey: trpc.aiChat.pathKey() }); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-dim">{label}</span>
      <span className="min-w-0 truncate text-right">{value}</span>
    </div>
  );
  return (
    <Card className="flex flex-col gap-3 p-5">
      <span className="text-[15px] font-semibold">Connected to</span>
      {skill.type === "booking_link" && (
        <Field label="Booking link" hint="Your own booking page. The chat's Book button opens it (or your site's booking popup).">
          <div className="flex flex-col gap-2">
            <Input value={bookingUrl} onChange={(e) => setBookingUrl(e.target.value)} placeholder="https://yoursite.com/book" />
            <Button size="sm" variant="primary" className="self-start" disabled={bookingUrl === (connections.bookingUrl ?? "") || save.isPending} onClick={() => save.mutate({ projectId, bookingUrl: bookingUrl.trim() || null })}>
              Save link
            </Button>
          </div>
        </Field>
      )}
      {skill.type === "products" && row("Product catalog", connections.catalog.length ? <Badge tone="success">{connections.catalog.map(cap).join(", ")}</Badge> : <Link href="/inbox/setup/knowledge" className="font-medium text-coral-text hover:text-coral-deep">Connect in Knowledge</Link>)}
      {skill.type === "leads" && row("Inbox", <Link href="/inbox/contacts" className="font-medium text-coral-text hover:text-coral-deep">Open Contacts</Link>)}
      {skill.type === "handoff" && row("Email", connections.notifyEmail ? <Link href="/settings" className="font-medium text-coral-text hover:text-coral-deep">{connections.notifyEmail}</Link> : <Link href="/settings" className="font-medium text-coral-text hover:text-coral-deep">Set in Settings</Link>)}
      {skill.type === "answer" && row("Knowledge", <Link href="/inbox/setup/knowledge" className="font-medium text-coral-text hover:text-coral-deep">Open Knowledge</Link>)}
      {skill.type === "custom" && <span className="text-[13px] text-dim">Uses the same tools as the built-in skills: links, buttons, products, contacts, handoff.</span>}
      {skill.type === "products" && <span className="text-[13px] text-dim">Checkout links turn on when a Shopify or Wix store is connected on Knowledge › Product catalog; the store skill there says how buying works.</span>}
    </Card>
  );
}

function TestScriptDialog({ skill, onClose }: { skill: Skill; onClose: () => void }) {
  const when = skill.script.find((s) => s.type === "when")?.text ?? "";
  const rest = skill.script.filter((s) => s.type !== "when");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>How the assistant reads this script</DialogTitle>
          <DialogDescription>This is the playbook the assistant follows. Open Test chat and say something like the trigger to try it live.</DialogDescription>
        </DialogHeader>
        <div className="rounded-inner border border-line bg-sidebar p-4 text-[13px] leading-relaxed">
          <p><span className="font-semibold">{skill.name}.</span> When: {when || "the visitor asks for this"}</p>
          <ol className="mt-2 list-decimal pl-5">
            {rest.map((s, i) => (
              <li key={i}>
                {s.type === "ask" && <>Ask: &ldquo;{s.text}&rdquo;{s.required?.length ? ` (required: ${s.required.join(", ")})` : ""}</>}
                {s.type === "do" && <>Call <Badge tone="coral">{s.tool ?? "tool"}</Badge> {s.text}{s.note ? ` (${s.note})` : ""}</>}
                {s.type === "show" && <>Show {s.text}{s.note ? ` (${s.note})` : ""}</>}
                {s.type === "say" && <>Say: &ldquo;{s.text}&rdquo;</>}
              </li>
            ))}
          </ol>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NewSkillDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [name, setName] = useState("");
  const create = useMutation(
    trpc.aiChat.skills.create.mutationOptions({
      onSuccess: (row) => { void queryClient.invalidateQueries({ queryKey: trpc.aiChat.skills.pathKey() }); onCreated(row.id); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't create the skill.")),
    })
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[440px]">
        <DialogHeader>
          <DialogTitle>New skill</DialogTitle>
          <DialogDescription>A blank script. Name it after what the assistant should do.</DialogDescription>
        </DialogHeader>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Warranty questions" maxLength={60} autoFocus /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim() || create.isPending} onClick={() => create.mutate({ projectId, name: name.trim() })}>Create</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
