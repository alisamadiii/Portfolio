"use client";

import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { useTRPC } from "@workspace/trpc/client";
import { onAccent, rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { StampGrid } from "../shared";

/** /l/c/<token>: the customer's card. Shows the stamps and the code staff scan, with the Wallet buttons. */
export function MemberCardPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const q = useQuery({ ...trpc.loyalty.card.queryOptions({ token }, { retry: false }), refetchInterval: 15_000 });

  if (q.isPending) {
    return (
      <main className="min-h-dvh bg-canvas px-4 py-10">
        <Skeleton className="mx-auto h-[560px] max-w-[400px] rounded-[16px]" />
      </main>
    );
  }
  if (q.isError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <p className="max-w-[360px] text-center text-sm text-dim">{q.error.message || "This card link isn't valid."}</p>
      </main>
    );
  }

  const { form, member, reviewUrl, appleUrl, googleUrl } = q.data;
  const card = form.card;
  const fg = onAccent(card.color);
  const design = { stampsRequired: card.stampsRequired, stampIcon: card.stampIcon, accent: form.accent, cardColor: card.color };

  return (
    <main className="min-h-dvh bg-canvas px-4 py-8 sm:py-14">
      <div className="mx-auto flex w-full max-w-[400px] flex-col gap-4">
        <section className="flex flex-col gap-5 rounded-[16px] p-5" style={{ backgroundColor: card.color, color: fg }}>
          <div className="flex items-center justify-between gap-3">
            {form.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- small R2 logo
              <img src={form.logoUrl} alt={form.businessName} className="h-9 max-w-[160px] rounded-[6px] bg-white object-contain p-0.5" />
            ) : (
              <span className="text-base font-semibold">{card.name}</span>
            )}
            <span className="text-right">
              <span className="block text-[11px] font-medium opacity-70">Stamps</span>
              <span className="block text-lg font-semibold">
                {Math.min(member.stamps, card.stampsRequired)}/{card.stampsRequired}
              </span>
            </span>
          </div>
          <StampGrid design={design} stamps={Math.min(member.stamps, card.stampsRequired)} size={card.stampsRequired > 12 ? 26 : 32} />
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block text-[11px] font-medium opacity-70">{member.full ? "Reward ready" : "Reward"}</span>
              <span className="block font-medium">{card.rewardText}</span>
            </span>
            <span className="min-w-0 text-right">
              <span className="block text-[11px] font-medium opacity-70">Member</span>
              <span className="block truncate font-medium">{member.name}</span>
            </span>
          </div>
          <div className="mx-auto flex flex-col items-center gap-2 rounded-[12px] bg-white p-4 text-[#221F1C]">
            <QRCodeSVG value={member.serial} size={168} marginSize={1} />
            <span className="font-mono text-[13px] tracking-[0.12em]">{member.serial}</span>
          </div>
        </section>

        {member.full && (
          <p className="rounded-[10px] border border-line bg-surface px-4 py-3 text-center text-sm font-medium">
            Your card is full. Show it at the counter for {rewardInSentence(card.rewardText)}.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {appleUrl && (
            <a href={appleUrl} className="flex h-12 items-center justify-center gap-2 rounded-[8px] bg-black text-[15px] font-semibold text-white">
              <AppleMark /> Add to Apple Wallet
            </a>
          )}
          {googleUrl && (
            <a href={googleUrl} className="flex h-12 items-center justify-center gap-2 rounded-[8px] bg-black text-[15px] font-semibold text-white">
              <GoogleWalletMark /> Save to Google Wallet
            </a>
          )}
          {!googleUrl && (
            <p className="text-center text-[13px] text-dim">
              {appleUrl ? "On Android? Bookmark this page and show it at the counter." : "Save this page to your home screen and show it at the counter."}
            </p>
          )}
        </div>

        {reviewUrl && (
          <a href={reviewUrl} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-[8px] border border-line-strong bg-surface text-sm font-medium">
            <Star className="size-4" aria-hidden /> Leave us a Google review
          </a>
        )}
        <p className="text-center text-xs text-faint">Show this card at {form.businessName} on every visit.</p>
      </div>
    </main>
  );
}

const AppleMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
    <path d="M16.4 12.6c0-2.5 2.1-3.7 2.2-3.8-1.2-1.7-3-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.2zM13.9 5.1c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" />
  </svg>
);

const GoogleWalletMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
    <rect x="3" y="5" width="18" height="14" rx="3" fill="#fff" />
    <path d="M3 9h18" stroke="#4285F4" strokeWidth="2.4" />
    <path d="M3 12.5h18" stroke="#34A853" strokeWidth="2.4" />
    <path d="M3 16h18" stroke="#FBBC05" strokeWidth="2.4" />
  </svg>
);
