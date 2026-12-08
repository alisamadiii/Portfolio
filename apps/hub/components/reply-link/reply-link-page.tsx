"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Check, Loader2, Send } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { ButtonLink, Button } from "@/components/ds/ui/button";
import { Textarea } from "@/components/ds/ui/field";
import { ReviewAvatar, Stars } from "@/components/google/shared";

/**
 * /r/<token>: the review and its AI reply, editable, with one Post button.
 * No login: the signed token in the link is the permission, and the reply's
 * state makes it single use. States: open, posted, skipped, disconnected,
 * expired, invalid.
 */
export function ReplyLinkPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const link = useQuery(trpc.google.replyLink.get.queryOptions({ token }, { retry: false }));
  const [text, setText] = useState("");
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (link.data && "draft" in link.data) setText(link.data.draft);
  }, [link.data]);
  const post = useMutation(trpc.google.replyLink.post.mutationOptions({ onSuccess: () => setDone(text.trim()) }));

  // The link resolved to a reply (every state except invalid / expired).
  const data = link.data && "projectId" in link.data ? link.data : null;
  const hubUrl = data ? `/p/${data.projectId}/google?f=needs_ok` : "/google?f=needs_ok";

  return (
    <main className="min-h-dvh bg-canvas px-4 py-10 sm:py-16">
      <div className="mx-auto flex w-full max-w-[600px] flex-col gap-5">
        {link.isPending ? (
          <Skeleton className="h-80 rounded-card" />
        ) : !data ? (
          <Notice
            title={link.data?.state === "expired" ? "This link has expired" : "This link doesn't work"}
            text="Approve links work for 14 days. You can still reply from Client Hub."
            hubUrl="/google?f=needs_ok"
          />
        ) : done || data.state === "posted" ? (
          <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-surface px-6 py-10 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
              <Check className="size-7" strokeWidth={2.2} />
            </span>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">
              {done ? "Your reply is live on Google" : "This review already has a reply"}
            </h1>
            {(done ?? data.reply) && (
              <p className="max-w-[460px] rounded-inner border border-line bg-canvas p-4 text-left text-sm leading-relaxed whitespace-pre-wrap text-ink">
                {done ?? data.reply}
              </p>
            )}
            <ButtonLink href={hubUrl}>Open Client Hub</ButtonLink>
          </section>
        ) : data.state === "skipped" || data.state === "disconnected" ? (
          <Notice
            title={data.state === "skipped" ? "This review was skipped" : "Google isn't connected anymore"}
            text={
              data.state === "skipped"
                ? "Someone on your team chose not to reply. You can still reply from Client Hub."
                : "Reconnect your Google Business Profile in Client Hub to post replies."
            }
            hubUrl={hubUrl}
          />
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <span className="text-[13px] text-dim">{data.business ?? "Your business"}</span>
              <h1 className="text-[26px] font-semibold tracking-[-0.01em]">Approve your reply</h1>
            </div>

            <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
              <div className="flex items-center gap-3">
                <ReviewAvatar name={data.reviewer} photo={data.photo} size={40} />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-semibold text-ink">{data.reviewer}</span>
                  <span className="flex items-center gap-2 text-[13px] text-dim">
                    <Stars rating={data.rating} size="md" />
                    {format(parseISO(data.date), "MMM d, yyyy")} · Google
                  </span>
                </div>
              </div>
              <p className="text-[15px] leading-[1.65] whitespace-pre-wrap text-ink">
                {data.comment ?? <span className="text-dim">No written review, just the rating.</span>}
              </p>
            </section>

            <section className="rounded-card border border-line bg-surface">
              <div className="border-b border-divider bg-sidebar px-4 py-2.5 text-[13px] font-semibold text-coral-deep">
                Your reply
              </div>
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                aria-label="Your reply"
                className="min-h-[140px] rounded-none border-0 px-4 py-3.5 focus-visible:ring-0"
              />
              <div className="flex flex-wrap items-center gap-2 border-t border-divider px-4 py-3">
                <Button
                  variant="primary"
                  disabled={post.isPending || !text.trim()}
                  onClick={() => post.mutate({ token, text })}
                >
                  {post.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Post reply
                </Button>
                <span className="ml-auto text-xs text-dim">Posts to Google as {data.business ?? "your business"}</span>
              </div>
            </section>
            {post.error && <p className="text-sm text-danger">{post.error.message}</p>}
            <p className="text-center text-[13px] text-dim">
              Nothing is posted until you press Post reply.{" "}
              <a href={hubUrl} className="text-coral-text hover:underline">
                Open Client Hub
              </a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function Notice({ title, text, hubUrl }: { title: string; text: string; hubUrl: string }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-card border border-line bg-surface px-6 py-10 text-center">
      <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{title}</h1>
      <p className="max-w-[420px] text-sm text-ink-3">{text}</p>
      <ButtonLink href={hubUrl}>Open Client Hub</ButtonLink>
    </section>
  );
}
