"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { BellRing, Lock, Send } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { MESSAGE_MAX } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button, ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Field, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { LockScreenPreview, ago, useInvalidateLoyalty, useLoyaltyStatus } from "./shared";

/**
 * Messages (Pro and Business): one short note to every card in Apple
 * Wallet. It lands on the back of the pass and the iPhone shows it as a
 * lock-screen notification. One a day per project; no email, no SMS.
 */
export function MessagesTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const status = useLoyaltyStatus();
  const invalidate = useInvalidateLoyalty();
  const settings = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const q = useQuery(trpc.loyalty.messages.list.queryOptions({ projectId }));
  const [body, setBody] = useState("");
  const send = useMutation(
    trpc.loyalty.messages.send.mutationOptions({
      onSuccess: ({ recipients }) => {
        toast.success(recipients ? `Sent to ${recipients} ${recipients === 1 ? "card" : "cards"}. iPhones show it in a minute.` : "Saved. It shows on cards added to Wallet from now on.");
        setBody("");
        void invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't send.")),
    })
  );

  if (q.isPending || settings.isPending) return <Skeleton className="m-7 h-[420px] rounded-card" />;
  if (q.isError || settings.isError) return <p className="p-7 text-sm text-dim">{handleCmsError(q.error ?? settings.error, "Couldn't load messages.")}</p>;
  const d = q.data;
  const s = settings.data;
  const canEdit = status.data?.canEdit ?? false;
  const nextAt = d.nextAt ? parseISO(d.nextAt) : null;
  const text = body.trim();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-5 px-4 py-6 sm:px-7">
        <Card className="flex flex-wrap gap-8 p-6">
          <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-coral-soft text-coral-deep">
                <BellRing className="size-[18px]" strokeWidth={1.8} />
              </span>
              <div className="flex flex-col gap-0.5">
                <h2 className="text-base font-semibold">Send a Wallet message</h2>
                <p className="text-[13px] text-dim">
                  A short note to every member who has the card in Apple Wallet. Their iPhone shows it on the lock screen, and it stays on the back of the card.
                </p>
              </div>
            </div>

            {!d.allowed ? (
              <div className="flex flex-col items-start gap-3 rounded-card border border-line bg-canvas p-4">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Lock className="size-4 text-dim" aria-hidden /> Comes with Pro and Business
                </span>
                <span className="text-[13px] text-ink-3">Tell every member about a slow-day special, a new product or holiday hours, right on their lock screen.</span>
                <ButtonLink href="/loyalty/plan" size="sm" variant="primary">
                  See plans
                </ButtonLink>
              </div>
            ) : (
              <fieldset disabled={!canEdit || send.isPending} className="flex flex-col gap-3">
                <Field label="Message" hint="Keep it short and useful: an offer, a new item, holiday hours.">
                  <span className="flex flex-col gap-1">
                    <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={MESSAGE_MAX} rows={3} placeholder="Double stamps this Friday. See you soon!" />
                    <span className="self-end text-[12px] text-faint">
                      {body.length} / {MESSAGE_MAX}
                    </span>
                  </span>
                </Field>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" icon={<Send className="size-4" />} disabled={!text || !!nextAt} onClick={() => send.mutate({ projectId, body: text })}>
                    {d.walletCount ? `Send to ${d.walletCount} ${d.walletCount === 1 ? "card" : "cards"}` : "Send"}
                  </Button>
                  <span className="text-[13px] text-dim">
                    {d.admin
                      ? "Admin: no daily limit, so you can test it on your own iPhone."
                      : nextAt
                      ? `One message a day. The next one can go out ${format(nextAt, "EEE h:mm a")}.`
                      : d.walletCount
                        ? "One message a day, so it never feels like spam."
                        : "No cards in Wallet yet. Members who add the card later still see it."}
                  </span>
                </div>
              </fieldset>
            )}
          </div>
          <div className="mx-auto w-full max-w-[320px]">
            <LockScreenPreview businessName={s.businessName} logoUrl={s.logoUrl} text={text || "Double stamps this Friday. See you soon!"} />
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-6 py-4">
            <h2 className="text-base font-semibold">Sent</h2>
          </div>
          {d.rows.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-dim">No messages yet.</p>
          ) : (
            <ul className="divide-y divide-divider">
              {d.rows.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 px-6 py-3.5 text-sm">
                  <span className="min-w-0 flex-[1_1_320px] text-ink">{m.body}</span>
                  <span className="shrink-0 text-[13px] text-dim">
                    {m.recipients} {m.recipients === 1 ? "card" : "cards"} · {ago(m.sentAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
