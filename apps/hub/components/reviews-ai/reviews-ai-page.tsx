"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Bot, MessageSquareReply, Send, Sparkles, Star } from "lucide-react";
import { toast } from "sonner";

import { authClient } from "@workspace/auth/auth-client";
import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/ds/ui/field";
import { EmptyState, IconTile } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { connectErrorURL } from "@/lib/connect-errors";
import { handleCmsError } from "@/lib/trpc-errors";

const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

type Data = RouterOutputs["reviewsAi"]["get"];
type Item = RouterOutputs["reviewsAi"]["list"]["items"][number];
type Mode = Data["mode"];

const MODES: { id: Mode; title: string; text: string }[] = [
  { id: "off", title: "Off", text: "No AI replies." },
  { id: "suggest", title: "Suggest", text: "AI writes every reply, you approve it before it posts." },
  { id: "auto", title: "Auto", text: "AI replies on its own to good reviews, you approve the rest." },
];

const QUEUE_TABS = [
  { id: "awaiting", label: "Needs approval" },
  { id: "posted", label: "Replied" },
  { id: "skipped", label: "Skipped" },
] as const;
type QueueTab = (typeof QUEUE_TABS)[number]["id"];

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn("size-3.5", n <= rating ? "fill-coral text-coral" : "text-line-strong")}
          aria-hidden
        />
      ))}
    </span>
  );
}

/** Reviews AI app: AI replies to Google reviews in the owner's voice. */
export function ReviewsAiPage() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useQuery(trpc.reviewsAi.get.queryOptions({ projectId }));

  const header = (
    <PageHeader
      title="Review replies"
      description="Replies to your new Google reviews in your own voice. Good reviews get answered on their own, the rest wait for your OK."
    />
  );

  if (status.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-[240px] rounded-card" />
      </div>
    );
  }
  if (status.isError) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Card>
          <EmptyState
            icon={<Bot className="size-5" />}
            title="Couldn't load Reviews AI"
            text={handleCmsError(status.error, "Try again in a moment.")}
          />
        </Card>
      </div>
    );
  }

  const data = status.data;
  return (
    <div className="flex flex-col gap-6">
      {header}
      {!data.connected ? (
        <ConnectCard />
      ) : (
        <>
          <ConnectionCard data={data} />
          <QueueCard data={data} />
          <SettingsCard data={data} />
        </>
      )}
    </div>
  );
}

function useInvalidate() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trpc.reviewsAi.pathKey() });
}

function ConnectCard() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidate();
  const [picked, setPicked] = useState("");

  // PRECONDITION_FAILED until the caller links Google with business.manage.
  const locations = useQuery(trpc.reviewsAi.locations.queryOptions({ projectId }, { retry: false }));
  const needsSignIn = locations.error?.data?.code === "PRECONDITION_FAILED";

  const connect = useMutation(
    trpc.reviewsAi.connect.mutationOptions({
      onSuccess: () => {
        toast.success("Connected. New reviews get a reply from now on.");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const linkGoogle = async () => {
    const { error } = await authClient.linkSocial({
      provider: "google",
      scopes: [GBP_SCOPE],
      callbackURL: window.location.href,
      errorCallbackURL: connectErrorURL("Google Business Profile"),
    });
    if (error) toast.error(error.message ?? "Could not start Google sign-in");
  };

  const choice = locations.data?.find((l) => `${l.account}|${l.location}` === picked);

  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <MessageSquareReply className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Connect your Google Business Profile</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            Sign in with the Google account that manages your business on Google Maps. Only reviews written after
            you connect get a reply. Your older reviews are left as they are.
          </p>
        </div>
        {locations.isLoading ? (
          <Skeleton className="h-9 w-72 rounded-control" />
        ) : needsSignIn ? (
          <div>
            <Button variant="primary" onClick={linkGoogle}>
              Sign in with Google
            </Button>
            <p className="mt-2 text-[13px] text-dim">
              Lets Client Hub read your reviews and post replies as your business.
            </p>
          </div>
        ) : locations.isError ? (
          <p className="text-[13px] text-dim">{handleCmsError(locations.error, "Couldn't read your businesses.")}</p>
        ) : (locations.data?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-[13px] text-dim">
              This Google account doesn&apos;t manage any business profiles. Sign in with the account that does.
            </p>
            <Button onClick={linkGoogle}>Use a different Google account</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Business" className="w-80 max-w-full">
              <Select value={picked} onChange={(e) => setPicked(e.target.value)}>
                <option value="">Choose a business…</option>
                {locations.data!.map((l) => (
                  <option key={`${l.account}|${l.location}`} value={`${l.account}|${l.location}`}>
                    {l.title}
                    {l.accountName ? ` · ${l.accountName}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              variant="primary"
              disabled={!choice || connect.isPending}
              onClick={() =>
                choice && connect.mutate({ projectId, account: choice.account, location: choice.location })
              }
            >
              Connect
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function ConnectionCard({ data }: { data: Data }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState(false);
  const disconnect = useMutation(
    trpc.reviewsAi.disconnect.mutationOptions({
      onSuccess: () => {
        toast.success("Disconnected");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  return (
    <Card className="flex flex-wrap items-center gap-4 p-6">
      <IconTile size={48}>
        <MessageSquareReply className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{data.location ?? "Google Business Profile"}</h2>
          <Badge tone={data.mode === "off" ? "neutral" : "success"} dot>
            {data.mode === "off" ? "Off" : data.mode === "auto" ? "Auto replies on" : "Suggest only"}
          </Badge>
        </div>
        <p className="text-[13px] text-dim">
          {data.lastPolledAt
            ? `Checked ${formatDistanceToNow(parseISO(data.lastPolledAt), { addSuffix: true })}. New reviews are checked every 10 minutes.`
            : "New reviews are checked every 10 minutes."}{" "}
          {data.counts.posted} replied · {data.counts.pending} waiting
        </p>
        {data.lastError && <p className="text-[13px] text-danger">Last check failed: {data.lastError}</p>}
        {!data.aiReady && <p className="text-[13px] text-danger">AI replies aren&apos;t set up yet. Contact support.</p>}
      </div>
      <Button size="sm" onClick={() => setConfirm(true)}>
        Disconnect
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Disconnect Google Business Profile?"
        description="New reviews stop getting replies. Replies already posted stay on Google."
        confirmLabel="Disconnect"
        danger
        onConfirm={() => disconnect.mutate({ projectId })}
      />
    </Card>
  );
}

function QueueCard({ data }: { data: Data }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [tab, setTab] = useState<QueueTab>("awaiting");
  const list = useQuery(trpc.reviewsAi.list.queryOptions({ projectId, status: tab }));

  return (
    <Card>
      <CardHeader
        title="Reviews"
        divided
        action={
          <SegmentedTabs
            label="Filter reviews"
            items={QUEUE_TABS.map((t) => ({
              id: t.id,
              label: t.label,
              count: t.id === "awaiting" ? data.counts.awaiting : t.id === "posted" ? data.counts.posted : data.counts.skipped,
            }))}
            value={tab}
            onChange={(id) => setTab(id as QueueTab)}
          />
        }
      />
      {list.isPending ? (
        <div className="p-6">
          <Skeleton className="h-24 rounded-card" />
        </div>
      ) : list.isError ? (
        <EmptyState icon={<Star className="size-5" />} title="Couldn't load reviews" text={list.error.message} />
      ) : list.data.items.length === 0 ? (
        <EmptyState
          icon={<Star className="size-5" />}
          title={tab === "awaiting" ? "Nothing to approve" : tab === "posted" ? "No replies yet" : "Nothing skipped"}
          text={
            tab === "awaiting"
              ? "Reviews that need your OK show up here with a reply ready. We email you when one comes in."
              : "Replies show up here once new reviews come in."
          }
        />
      ) : (
        <ul className="divide-y divide-divider">
          {list.data.items.map((item) => (
            <ReviewRow key={item.id} item={item} maxGenerations={list.data.maxGenerations} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReviewRow({ item, maxGenerations }: { item: Item; maxGenerations: number }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidate();
  const [text, setText] = useState(item.draft ?? "");
  useEffect(() => setText(item.draft ?? ""), [item.draft]);

  const onError = (error: { message: string }) => toast.error(error.message);
  const send = useMutation(
    trpc.reviewsAi.send.mutationOptions({
      onSuccess: () => {
        toast.success("Reply posted on Google");
        void invalidate();
      },
      onError,
    })
  );
  const regenerate = useMutation(
    trpc.reviewsAi.regenerate.mutationOptions({
      onSuccess: ({ draft }) => {
        setText(draft);
        void invalidate();
      },
      onError,
    })
  );
  const skip = useMutation(
    trpc.reviewsAi.skip.mutationOptions({ onSuccess: () => void invalidate(), onError })
  );
  const busy = send.isPending || regenerate.isPending || skip.isPending;
  const open = item.status === "awaiting" || item.status === "failed";

  return (
    <li className="flex flex-col gap-3 px-6 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{item.reviewerName}</span>
        <Stars rating={item.rating} />
        <span className="text-[13px] text-dim">
          {formatDistanceToNow(parseISO(item.reviewCreatedAt), { addSuffix: true })}
        </span>
        {item.status === "posted" && (
          <Badge tone={item.postedBy === "ai" ? "info" : "neutral"}>
            {item.postedBy === "ai" ? "Replied by AI" : item.postedBy === "google" ? "Replied on Google" : "Replied by you"}
          </Badge>
        )}
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
        {item.comment ?? <span className="text-dim">No written review, just the rating.</span>}
      </p>

      {open ? (
        <div className="flex flex-col gap-2 rounded-card border border-line bg-canvas p-4">
          <span className="text-[13px] font-semibold text-ink">Your reply</span>
          {item.error && <p className="text-[13px] text-danger">Couldn&apos;t post automatically: {item.error}</p>}
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Write a reply…" />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !text.trim()}
              onClick={() => send.mutate({ projectId, id: item.id, text })}
            >
              <Send className="size-3.5" />
              Post reply
            </Button>
            <Button
              size="sm"
              disabled={busy || !item.canRegenerate}
              onClick={() => regenerate.mutate({ projectId, id: item.id })}
            >
              <Sparkles className="size-3.5" />
              {regenerate.isPending ? "Writing…" : "New AI reply"}
            </Button>
            <Button size="sm" variant="subtle" disabled={busy} onClick={() => skip.mutate({ projectId, id: item.id })}>
              Skip
            </Button>
            <span className="text-[13px] text-dim">
              {item.generations} of {maxGenerations} AI replies used
            </span>
          </div>
        </div>
      ) : (
        item.draft &&
        item.status === "posted" &&
        item.postedBy !== "google" && (
          <div className="rounded-card border border-line bg-canvas p-4">
            <span className="text-[13px] font-semibold text-ink">Reply</span>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">{item.draft}</p>
          </div>
        )
      )}
    </li>
  );
}

function SettingsCard({ data }: { data: Data }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidate();
  const [mode, setMode] = useState<Mode>(data.mode);
  const [autoMinRating, setAutoMinRating] = useState<4 | 5>(data.autoMinRating === 5 ? 5 : 4);
  const hoursUnit = data.waitMinutes >= 60 && data.waitMinutes % 60 === 0;
  const [unit, setUnit] = useState<"minutes" | "hours">(hoursUnit ? "hours" : "minutes");
  const [wait, setWait] = useState(String(hoursUnit ? data.waitMinutes / 60 : data.waitMinutes));
  const [footer, setFooter] = useState(data.footer);
  const [styleNote, setStyleNote] = useState(data.styleNote);

  const save = useMutation(
    trpc.reviewsAi.updateSettings.mutationOptions({
      onSuccess: () => {
        toast.success("Settings saved");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );
  const waitMinutes = Math.round((Number(wait) || 0) * (unit === "hours" ? 60 : 1));

  return (
    <Card>
      <CardHeader title="Settings" divided />
      <div className="flex flex-col gap-6 p-6">
        <div role="radiogroup" aria-label="Reply mode" className="grid gap-3 sm:grid-cols-3">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex flex-col gap-1 rounded-card border p-4 text-left transition-colors",
                mode === m.id ? "border-coral bg-coral-soft" : "border-line bg-surface hover:bg-canvas"
              )}
            >
              <span className="text-sm font-semibold text-ink">{m.title}</span>
              <span className="text-[13px] leading-snug text-dim">{m.text}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {mode === "auto" && (
            <Field label="Reply on its own to" hint="Lower ratings always wait for your OK.">
              <Select value={autoMinRating} onChange={(e) => setAutoMinRating(e.target.value === "5" ? 5 : 4)}>
                <option value={4}>4 and 5 star reviews</option>
                <option value={5}>5 star reviews only</option>
              </Select>
            </Field>
          )}
          <Field label="Wait before replying" hint="Replies right after a review look automated.">
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                value={wait}
                onChange={(e) => setWait(e.target.value)}
                className="w-24"
              />
              <Select value={unit} onChange={(e) => setUnit(e.target.value as "minutes" | "hours")} className="w-32">
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
              </Select>
            </div>
          </Field>
        </div>

        <Field label="Sign-off" optional hint="Added to the end of every reply, e.g. “Sam and the team”.">
          <Input value={footer} onChange={(e) => setFooter(e.target.value)} maxLength={300} />
        </Field>

        <Field
          label="How you talk to customers"
          optional
          hint={
            data.toneExamples
              ? `The AI also copies the tone of your last ${data.toneExamples} replies on Google.`
              : "Once you have replies on Google, the AI copies their tone too."
          }
        >
          <Textarea
            value={styleNote}
            onChange={(e) => setStyleNote(e.target.value)}
            maxLength={2000}
            placeholder="Friendly and casual, first names, never mention discounts. We're a family bakery."
          />
        </Field>

        <div>
          <Button
            variant="primary"
            disabled={save.isPending || waitMinutes > 7 * 24 * 60}
            onClick={() =>
              save.mutate({ projectId, mode, autoMinRating, waitMinutes, footer, styleNote })
            }
          >
            Save settings
          </Button>
          {waitMinutes > 7 * 24 * 60 && <p className="mt-2 text-[13px] text-danger">The longest wait is one week.</p>}
        </div>
      </div>
    </Card>
  );
}
