"use client";

import { useQuery } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { useTRPC } from "@workspace/trpc/client";
import { rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { LogoTile, StampCard } from "../shared";

/**
 * /l/c/<token>: the customer's card. Add to Apple Wallet (hidden once it's in
 * Wallet), the card with the code staff scan, progress to the reward, the
 * latest Wallet message and the Google review link.
 */
export function MemberCardPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const q = useQuery({ ...trpc.loyalty.card.queryOptions({ token }, { retry: false }), refetchInterval: 15_000 });

  if (q.isPending) {
    return (
      <main className="min-h-dvh bg-white px-4 py-10">
        <Skeleton className="mx-auto h-[560px] max-w-[400px] rounded-[16px]" />
      </main>
    );
  }
  if (q.isError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-white px-4">
        <p className="max-w-[360px] text-center text-sm text-dim">{q.error.message || "This card link isn't valid."}</p>
      </main>
    );
  }

  const { form, member, reviewUrl, appleUrl, googleUrl, latestMessage } = q.data;
  const card = form.card;
  const design = { stampsRequired: card.stampsRequired, stampIcon: card.stampIcon, accent: form.accent, cardColor: card.color, rewardText: card.rewardText, cardName: card.name };
  const shown = Math.min(member.stamps, card.stampsRequired);
  const left = card.stampsRequired - shown;
  const inWallet = member.walletStatus === "added";

  return (
    <main className="min-h-dvh bg-white px-4 py-6 sm:bg-canvas sm:py-14">
      <div className="mx-auto flex w-full max-w-[400px] flex-col gap-4">
        <header className="flex items-center gap-2.5">
          <LogoTile logoUrl={form.logoUrl} name={card.name} size={30} />
          <span className="text-[14px] text-ink-3">{form.businessName}</span>
        </header>

        {appleUrl && !inWallet && (
          <a href={appleUrl} className="flex h-12 items-center justify-center gap-2 rounded-[8px] bg-black text-[15px] font-semibold text-white">
            <WalletMark /> Add to Apple Wallet
          </a>
        )}

        <div className="flex flex-col gap-3 rounded-[16px]" style={{ backgroundColor: card.color }}>
          <StampCard design={design} businessName={form.businessName} logoUrl={form.logoUrl} stamps={member.stamps} memberName={member.name.split(/\s+/)[0]} stampSize={32} />
          <div className="mx-auto mb-5 flex flex-col items-center gap-1.5 rounded-[12px] bg-white px-4 pb-2.5 pt-4 text-[#221F1C]">
            <QRCodeSVG value={member.serial} size={150} marginSize={0} />
            <span className="font-mono text-[12px] tracking-[0.2em]">{member.serial}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">{member.full ? "Reward ready" : `${left} more ${left === 1 ? "visit" : "visits"}`}</span>
            <span className="text-dim">{member.full ? "Show this at the counter" : `to ${rewardInSentence(card.rewardText)}`}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full" style={{ width: `${(shown / card.stampsRequired) * 100}%`, backgroundColor: form.accent }} />
          </div>
        </div>

        {latestMessage && (
          <p className="flex items-start gap-2.5 rounded-[10px] border border-line bg-surface px-4 py-3 text-sm">
            <Megaphone className="mt-0.5 size-4 shrink-0 text-dim" aria-hidden />
            <span>{latestMessage}</span>
          </p>
        )}

        {googleUrl && (
          <a href={googleUrl} className="flex h-12 items-center justify-center gap-2 rounded-[8px] bg-black text-[15px] font-semibold text-white">
            Save to Google Wallet
          </a>
        )}
        {!appleUrl && !googleUrl && <p className="text-center text-[13px] text-dim">Save this page to your home screen and show it at the counter.</p>}
        {appleUrl && !inWallet && !googleUrl && <p className="text-center text-[13px] text-dim">Not on an iPhone? Bookmark this page and show it at the counter.</p>}

        {reviewUrl && (
          <a href={reviewUrl} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-[8px] border border-line-strong bg-white text-sm font-medium">
            <GoogleG /> Leave us a Google review
          </a>
        )}
        <p className="text-center text-xs text-faint">Show this card at {form.businessName} on every visit.</p>
      </div>
    </main>
  );
}

const WalletMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="15" rx="3" />
      <path d="M3 10h18" />
      <path d="M16 15h2" />
    </g>
  </svg>
);

/** The Google "G", unchanged. */
const GoogleG = () => (
  <svg viewBox="0 0 48 48" className="size-[18px]" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
