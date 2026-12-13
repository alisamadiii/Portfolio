"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, Gift, Inbox, Info, MoreVertical, Pencil, Plus, ScanLine, Search, Trash2 } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { toast } from "sonner";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { UNDO_UI_MS } from "@workspace/trpc/lib/loyalty/stamps";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@workspace/ui/components/dropdown-menu";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Button, ButtonAnchor, ButtonLink } from "@/components/ds/ui/button";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { PosterButton } from "./poster-button";
import { Avatar, MiniDots, StampCard, ago, useInvalidateLoyalty, useLoyaltyStatus } from "./shared";

type Member = RouterOutputs["loyalty"]["members"]["list"]["rows"][number];
type Settings = RouterOutputs["loyalty"]["settings"]["get"];
type Filter = "all" | "ready" | "close" | "lapsed";

const WALLET_LABEL: Record<Member["walletStatus"], string> = {
  added: "In Apple Wallet",
  removed: "Removed from Wallet",
  not_added: "Not added yet",
};

const JOIN_LABEL: Record<Member["source"], string> = {
  signup_page: "Joined from the sign-up page",
  website_form: "Joined from the website form",
  hub: "Added in the Hub",
};

/**
 * Members (Loyalty home): numbers strip, then the member list | the open
 * member's card with Add a stamp / Give reward / Undo. No members yet = the
 * three setup steps.
 */
export function MembersTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const wide = useMediaQuery("(min-width: 1024px)");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useQueryState("m", parseAsString);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const settings = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const list = useQuery({
    ...trpc.loyalty.members.list.queryOptions({ projectId, search: debounced || undefined, filter }),
    placeholderData: keepPreviousData,
  });

  // Desktop opens the first member so the right pane is never empty.
  const firstId = list.data?.rows[0]?.id;
  useEffect(() => {
    if (wide && !selected && firstId) void setSelected(firstId);
  }, [wide, selected, firstId, setSelected]);

  if (list.isPending || settings.isPending) {
    return (
      <div className="flex flex-col gap-4 p-7">
        <Skeleton className="h-[72px] rounded-card" />
        <Skeleton className="h-[420px] rounded-card" />
      </div>
    );
  }
  if (list.isError || settings.isError) {
    return <p className="p-7 text-sm text-dim">{handleCmsError(list.error ?? settings.error, "Couldn't load members.")}</p>;
  }

  const d = list.data;
  const s = settings.data;

  if (d.total === 0) return <EmptyMembers settings={s} />;

  const rows = d.rows;
  const showList = wide || !selected;
  const showDetail = wide || !!selected;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showList && (
        <StatsStrip
          cells={[
            { label: "Members", value: d.total },
            { label: "Joined, last 30 days", value: d.last30.joins },
            { label: "Stamps, last 30 days", value: d.last30.stamps },
            { label: "Rewards given, last 30 days", value: d.last30.redeems },
            { label: "Reward ready now", value: d.readyNow, good: true },
          ]}
        />
      )}
      <div className="flex min-h-0 flex-1">
        {showList && (
          <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface lg:border-r lg:border-line">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone or card code" className="pl-9" aria-label="Search members" />
              </label>
              <div className="self-start">
                <SegmentedTabs
                  label="Filter members"
                  value={filter}
                  onChange={(id) => setFilter(id as Filter)}
                  items={[
                    { id: "all", label: "All", count: d.counts.all },
                    { id: "ready", label: "Reward ready", count: d.counts.ready },
                    { id: "close", label: "Close to reward", count: d.counts.close },
                    { id: "lapsed", label: "Not back in 30 days", count: d.counts.lapsed },
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_150px_110px_110px] gap-3 border-b border-line bg-canvas/60 px-5 py-2 text-[13px] text-dim max-[760px]:grid-cols-[minmax(0,1fr)_130px] max-sm:hidden">
              <span>Member</span>
              <span>Card</span>
              <span className="max-[760px]:hidden">Last visit</span>
              <span className="max-[760px]:hidden">Joined</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {rows.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-dim">No one here right now.</p>
              ) : (
                rows.map((m) => (
                  <MemberRow key={m.id} m={m} required={d.required} accent={s.published.accent} selected={selected === m.id} onSelect={() => void setSelected(m.id)} />
                ))
              )}
            </div>
          </section>
        )}
        {showDetail && selected && (
          <aside className="flex min-h-0 w-full flex-col overflow-y-auto bg-sidebar lg:w-[clamp(380px,32vw,460px)] lg:shrink-0">
            <MemberDetail key={selected} memberId={selected} settings={s} onBack={wide ? undefined : () => void setSelected(null)} onGone={() => void setSelected(null)} />
          </aside>
        )}
      </div>
    </div>
  );
}

function StatsStrip({ cells }: { cells: { label: string; value: number | null; good?: boolean }[] }) {
  return (
    <div className="grid shrink-0 grid-cols-2 border-b border-line bg-surface sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
      {cells.map((c, i) => (
        <div key={c.label} className={cn("flex flex-col gap-1 border-line px-4 py-3.5 sm:px-7", i > 0 && "sm:border-l", i % 2 === 1 && "max-sm:border-l", i >= 2 && "max-sm:border-t")}>
          <span className="text-[13px] text-dim">{c.label}</span>
          <span className={cn("text-[22px] font-semibold leading-tight", c.good && c.value ? "text-success-text" : "text-ink")}>{c.value ?? "—"}</span>
        </div>
      ))}
    </div>
  );
}

function RewardReady() {
  return (
    <span className="inline-flex h-[22px] items-center gap-1.5 rounded bg-success-soft px-2 text-xs font-medium text-success-text">
      <Gift className="size-3.5" aria-hidden />
      Reward ready
    </span>
  );
}

function MemberRow({ m, required, accent, selected, onSelect }: { m: Member; required: number; accent: string; selected: boolean; onSelect: () => void }) {
  const full = m.stamps >= required;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "grid w-full grid-cols-[minmax(0,1fr)_150px_110px_110px] items-center gap-3 border-b border-divider px-5 py-3 text-left text-sm hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral max-[760px]:grid-cols-[minmax(0,1fr)_130px] max-sm:grid-cols-[minmax(0,1fr)_auto]",
        selected && "bg-subtle"
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <Avatar name={m.name} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-ink">{m.name}</span>
          <span className="truncate text-[13px] text-dim max-sm:hidden">{m.email}</span>
          <span className="mt-1 sm:hidden">{full ? <RewardReady /> : <span className="flex items-center gap-2 text-xs text-dim"><MiniDots stamps={m.stamps} required={required} accent={accent} />{m.stamps}/{required}</span>}</span>
        </span>
      </span>
      <span className="max-sm:hidden">
        {full ? (
          <RewardReady />
        ) : (
          <span className="flex items-center gap-2 text-[13px] text-ink-3">
            <MiniDots stamps={m.stamps} required={required} accent={accent} />
            {m.stamps}/{required}
          </span>
        )}
      </span>
      <span className="text-[13px] text-ink-3 max-[760px]:hidden">{ago(m.lastVisitAt)}</span>
      <span className="text-[13px] text-ink-3 max-[760px]:hidden">{ago(m.createdAt)}</span>
      <span className="self-start text-xs text-dim sm:hidden">{ago(m.lastVisitAt ?? m.createdAt)}</span>
    </button>
  );
}

function MemberDetail({ memberId, settings, onBack, onGone }: { memberId: string; settings: Settings; onBack?: () => void; onGone: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useLoyaltyStatus();
  const invalidate = useInvalidateLoyalty();
  const q = useQuery(trpc.loyalty.members.detail.queryOptions({ projectId, memberId }));
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canEdit = status.data?.canEdit ?? false;
  const design: LoyaltyDesign = settings.published;

  const act = useMutation(trpc.loyalty.members.act.mutationOptions({ onSettled: () => void invalidate() }));
  const remove = useMutation(
    trpc.loyalty.members.delete.mutationOptions({
      onSuccess: () => {
        toast.success("Member deleted.");
        onGone();
        void invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't delete.")),
    })
  );

  const run = async (action: "stamp" | "redeem", name: string) => {
    try {
      await act.mutateAsync({ projectId, memberId, action });
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't save."));
      return;
    }
    toast(action === "stamp" ? `Stamp added for ${name}.` : `Reward given to ${name}.`, {
      duration: UNDO_UI_MS,
      className: "!bg-inverse !text-on-inverse !border-inverse",
      action: {
        label: "Undo",
        onClick: () =>
          act.mutate(
            { projectId, memberId, action: "undo" },
            { onSuccess: () => toast.success("Undone."), onError: (e) => toast.error(handleCmsError(e, "Couldn't undo.")) }
          ),
      },
    });
  };

  if (q.isPending) return <Skeleton className="m-6 h-[480px] rounded-card" />;
  if (q.isError) return <p className="p-6 text-sm text-dim">{handleCmsError(q.error, "Couldn't load this member.")}</p>;
  const { member: m, activity } = q.data;
  const N = design.stampsRequired;
  const full = m.stamps >= N;
  const left = N - m.stamps;
  const first = m.name.trim().split(/\s+/)[0] ?? m.name;

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-7">
      {onBack && (
        <button type="button" onClick={onBack} className="-mt-1 flex items-center gap-1 self-start text-sm text-dim hover:text-ink">
          <ChevronLeft className="size-4" /> Members
        </button>
      )}
      <div className="flex items-center gap-3">
        <Avatar name={m.name} size={44} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[17px] font-semibold">{m.name}</span>
          <span className="text-[13px] text-dim">Member since {ago(m.createdAt).replace(/^in /, "")}</span>
        </div>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" aria-label="More" className="flex size-8 items-center justify-center rounded-control text-dim hover:bg-subtle hover:text-ink" />}>
              <MoreVertical className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                <Trash2 className="size-4" /> Delete member
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <StampCard design={design} businessName={settings.businessName} logoUrl={settings.logoUrl} images={settings.liveImages} stamps={m.stamps} memberName={first} stampSize={34} />

      <p className="flex items-center gap-2 text-sm text-ink-3">
        <Info className="size-4 shrink-0 text-dim" aria-hidden />
        {full ? "Reward ready. Give it on this visit." : `${left} more ${left === 1 ? "visit" : "visits"} to ${rewardInSentence(design.rewardText)}.`}
      </p>

      <div className="flex flex-wrap gap-2">
        {canEdit &&
          (full ? (
            <Button variant="primary" icon={<Gift className="size-4" />} disabled={act.isPending} onClick={() => void run("redeem", first)} className="max-sm:flex-1">
              Give reward
            </Button>
          ) : (
            <Button variant="primary" icon={<Plus className="size-4" />} disabled={act.isPending} onClick={() => void run("stamp", first)} className="max-sm:flex-1">
              Add a stamp
            </Button>
          ))}
        {m.leadId && (
          <ButtonLink href={`/inbox?c=lead-${m.leadId}`} icon={<Inbox className="size-4" />} className="max-sm:flex-1">
            Open in Inbox
          </ButtonLink>
        )}
      </div>

      <dl className="divide-y divide-divider rounded-card border border-line bg-surface text-sm">
        {[
          ["Email", m.email],
          ["Phone", m.phone ?? "—"],
          ["Last visit", ago(m.lastVisitAt)],
          ["Rewards used", String(m.rewardsRedeemed)],
          ["Card", WALLET_LABEL[m.walletStatus]],
          ["Card code", m.serial],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 px-4 py-2.5">
            <dt className="text-dim">{k}</dt>
            <dd className="min-w-0 truncate text-right text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Activity</h3>
        <ul className="flex flex-col gap-2 text-[13px]">
          {activity.map((a) => (
            <li key={a.id} className={cn("flex items-start gap-2.5", a.undone && "text-faint line-through")}>
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-line-strong" aria-hidden />
              <span className="min-w-0 flex-1 text-ink-3">
                {a.type === "stamp"
                  ? `Stamp added · ${a.source === "hub" ? "Hub" : "Scanner"}`
                  : a.type === "redeem"
                    ? `Reward used · ${design.rewardText}`
                    : a.type === "join"
                      ? JOIN_LABEL[m.source]
                      : a.type === "wallet_added"
                        ? "Added to Apple Wallet"
                        : "Removed from Wallet"}
              </span>
              <span className="shrink-0 text-faint">{ago(a.at)}</span>
            </li>
          ))}
        </ul>
      </div>

      {editing && <EditMemberDialog member={m} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${m.name}?`}
        description="Their card stops working and their stamps are gone. The contact stays in Inbox."
        confirmLabel="Delete member"
        danger
        onConfirm={() => remove.mutate({ projectId, memberId })}
      />
    </div>
  );
}

function EditMemberDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateLoyalty();
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone ?? "");
  const save = useMutation(
    trpc.loyalty.members.update.mutationOptions({
      onSuccess: () => {
        toast.success("Saved.");
        void invalidate();
        onClose();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit member</DialogTitle>
          <DialogDescription>The name shows on their Wallet card.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          </Field>
          <Field label="Phone" optional>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} inputMode="tel" />
          </Field>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim() || save.isPending} onClick={() => save.mutate({ projectId, memberId: member.id, name, phone: phone.trim() || null })}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** No members yet: three steps to the first stamp, and the card as it looks in Wallet. */
function EmptyMembers({ settings }: { settings: Settings }) {
  const status = useLoyaltyStatus();
  const designed = !!settings.publishedAt;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <StatsStrip
        cells={[
          { label: "Members", value: 0 },
          { label: "Joined, last 30 days", value: null },
          { label: "Stamps, last 30 days", value: null },
          { label: "Rewards given, last 30 days", value: null },
        ]}
      />
      <div className="flex flex-wrap items-center gap-10 px-4 py-10 sm:px-7 lg:py-16">
        <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h2 className="text-[26px] font-semibold tracking-[-0.01em]">Get your first members</h2>
            <p className="max-w-[560px] text-[15px] text-ink-3">
              Customers scan your QR, get the card in Apple Wallet, and you add a stamp on every visit. Three steps and you&apos;re live.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Step n={1} done={designed} title="Design your card" text="Name, colors, stamps and reward.">
              <ButtonLink size="sm" href="/loyalty/design" icon={designed ? <Check className="size-3.5" /> : undefined}>
                {designed ? "Edit design" : "Design it"}
              </ButtonLink>
            </Step>
            <Step n={2} title="Put the QR on your counter" text="Print the poster, or add the form to your website.">
              <PosterButton label="Download poster" size="sm" />
            </Step>
            <Step n={3} title="Add the first stamp" text="Open the scanner on the counter phone and scan a card." className="md:col-span-2">
              {status.data?.scannerUrl ? (
                <ButtonAnchor size="sm" href={status.data.scannerUrl} target="_blank" rel="noreferrer" icon={<ScanLine className="size-3.5" />}>
                  Open scanner
                </ButtonAnchor>
              ) : null}
            </Step>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-[320px] flex-col items-center gap-3">
          <StampCard design={settings.published} businessName={settings.businessName} logoUrl={settings.logoUrl} images={settings.liveImages} stamps={0} memberName="Your customer" code="QY9LSJQ9RF" />
          <span className="text-[13px] text-dim">How your card looks in Apple Wallet</span>
        </div>
      </div>
    </div>
  );
}

function Step({ n, done, title, text, className, children }: { n: number; done?: boolean; title: string; text: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-2 rounded-card border p-5", done ? "border-success/30 bg-success-tint/40" : "border-line bg-surface", className)}>
      <span className="flex items-center gap-2 text-[13px]">
        {done ? (
          <span className="flex size-7 items-center justify-center rounded-full bg-success text-surface">
            <Check className="size-4" />
          </span>
        ) : (
          <span className="flex size-7 items-center justify-center rounded-full border border-line text-ink-3">{n}</span>
        )}
        <span className={done ? "font-medium text-success-text" : "text-dim"}>{done ? "Done" : `Step ${n}`}</span>
      </span>
      <span className="text-base font-semibold">{title}</span>
      <span className="text-sm text-ink-3">{text}</span>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}
