"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { logos } from "../lib/company";

export const RESEND_SECONDS = 30;

/** Countdown for "Send again": starts full, restarts with `restart()`. */
export function useResendCooldown(seconds = RESEND_SECONDS) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return { left, ready: left <= 0, restart: () => setLeft(seconds) };
}

type Step = { title: string; text: string };

type AuthSentScreenProps = {
  title: string;
  description: ReactNode;
  /** Mock of the message that was just sent (see MessagePreview below). */
  preview: ReactNode;
  steps: [Step, Step, Step];
  /** Yellow warning card under the description. */
  notice?: ReactNode;
  /** Code input, resend and "use a different …" links. */
  children: ReactNode;
};

/** "We sent you something" screen shared by magic link and SMS code flows. */
export function AuthSentScreen({
  title,
  description,
  preview,
  steps,
  notice,
  children,
}: AuthSentScreenProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="text-muted-foreground text-sm text-balance">
          {description}
        </p>
      </div>

      {notice && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm leading-snug text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{notice}</span>
        </div>
      )}

      {preview}

      <ol className="grid grid-cols-3 gap-2">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="bg-muted/60 flex flex-col gap-1 rounded-2xl p-3"
          >
            <span className="bg-background text-foreground flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
              {i + 1}
            </span>
            <span className="mt-1 text-sm leading-tight font-medium">
              {step.title}
            </span>
            <span className="text-muted-foreground text-xs leading-snug">
              {step.text}
            </span>
          </li>
        ))}
      </ol>

      {children}
    </div>
  );
}

/** Inbox row: how the magic-link email shows up in their mail app. */
export function EmailPreview({
  to,
  subject,
  snippet,
}: {
  to: string;
  subject: string;
  snippet: string;
}) {
  return (
    <div className="bg-background relative overflow-hidden rounded-2xl border">
      <div className="bg-muted/60 text-muted-foreground flex items-center gap-2 border-b px-4 py-2 text-xs">
        <span className="bg-primary size-2 animate-pulse rounded-full" />
        Inbox
        <span className="ml-auto truncate">{to}</span>
      </div>
      <div className="flex items-start gap-3 px-4 py-3.5">
        <img
          src={logos.default}
          alt=""
          className="size-9 shrink-0 rounded-lg object-cover"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm font-semibold">Ali Samadii</span>
            <span className="text-muted-foreground shrink-0 text-xs">now</span>
          </div>
          <span className="truncate text-sm">{subject}</span>
          <span className="text-muted-foreground truncate text-xs">
            {snippet}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Chat bubble: how the SMS code lands on their phone. */
export function SmsPreview({ to, from }: { to: string; from: string }) {
  return (
    <div className="bg-background relative overflow-hidden rounded-2xl border">
      <div className="bg-muted/60 text-muted-foreground flex items-center gap-2 border-b px-4 py-2 text-xs">
        <span className="bg-primary size-2 animate-pulse rounded-full" />
        Messages
        <span className="ml-auto truncate">{to}</span>
      </div>
      <div className="flex items-end gap-2.5 px-4 py-3.5">
        <img
          src={logos.default}
          alt=""
          className="size-7 shrink-0 rounded-full object-cover"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-muted-foreground px-1 text-[11px]">{from}</span>
          <div className="bg-muted max-w-[260px] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm leading-snug">
            <span className="font-mono font-semibold tracking-[0.2em]">
              ••••••
            </span>{" "}
            is your Ali Samadii Client Hub code. It expires in 5 minutes.
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Send again in 12s" / "Send again" text button. */
export function ResendButton({
  left,
  pending,
  onClick,
  label = "Send again",
}: {
  left: number;
  pending: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      disabled={left > 0 || pending}
      onClick={onClick}
      className="text-foreground text-sm font-medium transition-opacity hover:opacity-70 disabled:opacity-50"
    >
      {left > 0 ? `${label} in ${left}s` : label}
    </button>
  );
}
