"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Info, Navigation, Phone } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { cn } from "@workspace/ui/lib/utils";

import { GoogleG, IosGroup, IosIcon, IosLinkRow, IosNav, IosPass, IosRow, WalletBadge, iosTheme } from "./ios";

/**
 * /<slug>/card/<token>: the customer's card, iOS style (LOYALTY-SPEC §5, screen 09
 * #5). The pass with the code staff scan, progress to the reward, In Apple
 * Wallet (or the badge), then Google review · Directions · Call the shop.
 * `slug` is the one in the address bar (none on the old /l/c/<token> links):
 * when it isn't the business's current one, the address is corrected in place.
 */
export function MemberCardPage({ token, slug }: { token: string; slug?: string }) {
  const trpc = useTRPC();
  const q = useQuery({ ...trpc.loyalty.card.queryOptions({ token }, { retry: false }), refetchInterval: 15_000 });
  const currentSlug = q.data?.slug;
  useEffect(() => {
    if (currentSlug && currentSlug !== slug) window.history.replaceState(null, "", `/${currentSlug}/card/${token}`);
  }, [currentSlug, slug, token]);

  if (q.isPending) return <main className={cn("min-h-dvh", iosTheme("auto"))} />;
  if (q.isError) {
    return (
      <main className={cn("flex min-h-dvh items-center justify-center px-6", iosTheme("auto"))}>
        <p className="max-w-[340px] text-center text-[17px] text-[var(--ios-secondary)]">{q.error.message || "This card link isn't valid."}</p>
      </main>
    );
  }

  const { form, member, reviewUrl, appleUrl, latestMessage, theme, phone, address } = q.data;
  const card = form.card;
  const design = { stampsRequired: card.stampsRequired, stampIcon: card.stampIcon, accent: form.accent, cardColor: card.color, rewardText: card.rewardText, cardStyle: card.style, coverUrl: card.coverUrl, posterUrl: card.posterUrl };
  const shown = Math.min(member.stamps, card.stampsRequired);
  const left = card.stampsRequired - shown;
  const inWallet = member.walletStatus === "added";
  const mapsUrl = address ? `https://maps.apple.com/?q=${encodeURIComponent(`${form.businessName}, ${address}`)}` : null;

  return (
    <main className={cn("min-h-dvh", iosTheme(theme))}>
      <IosNav logoUrl={form.logoUrl} name={form.businessName} />
      <div className="mx-auto flex max-w-[440px] flex-col gap-5 px-4 pb-10 pt-4">
        <IosPass design={design} cardName={card.name} logoUrl={form.logoUrl} stamps={member.stamps} memberName={member.name} code={member.serial} />

        <IosGroup>
          <div className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[17px] font-semibold">{member.full ? "Reward ready" : `${left} more ${left === 1 ? "visit" : "visits"}`}</span>
              <span className="text-[15px] text-[var(--ios-secondary)]">
                {shown} of {card.stampsRequired}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ios-fill)]">
              <div className="h-full rounded-full" style={{ width: `${(shown / card.stampsRequired) * 100}%`, backgroundColor: form.accent }} />
            </div>
            {member.full && <span className="text-[13px] text-[var(--ios-secondary)]">Show this card at the counter for {rewardInSentence(card.rewardText)}.</span>}
          </div>
          {inWallet && (
            <IosRow
              icon={
                <IosIcon bg="var(--ios-success)">
                  <Check className="size-4" strokeWidth={3} />
                </IosIcon>
              }
              label="In Apple Wallet"
            />
          )}
        </IosGroup>

        {!inWallet && appleUrl && <WalletBadge href={appleUrl} />}

        {latestMessage && (
          <div className="flex gap-3 rounded-[12px] bg-[var(--ios-cell)] px-4 py-3.5">
            <IosIcon bg="var(--ios-orange)">
              <Info className="size-4" strokeWidth={2.5} />
            </IosIcon>
            <span className="flex flex-col">
              <b className="text-[17px] font-semibold">News from {form.businessName}</b>
              <span className="text-[15px] text-[var(--ios-secondary)]">{latestMessage}</span>
            </span>
          </div>
        )}

        {(reviewUrl || mapsUrl || phone) && (
          <IosGroup>
            {reviewUrl && (
              <IosLinkRow
                href={reviewUrl}
                target="_blank"
                rel="noreferrer"
                icon={
                  <IosIcon bg="#FFFFFF">
                    <GoogleG />
                  </IosIcon>
                }
                label="Leave us a Google review"
              />
            )}
            {mapsUrl && (
              <IosLinkRow
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                icon={
                  <IosIcon bg="var(--ios-link)">
                    <Navigation className="size-4" strokeWidth={2.4} />
                  </IosIcon>
                }
                label="Directions"
              />
            )}
            {phone && (
              <IosLinkRow
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                icon={
                  <IosIcon bg="var(--ios-success)">
                    <Phone className="size-4" strokeWidth={2.4} />
                  </IosIcon>
                }
                label="Call the shop"
              />
            )}
          </IosGroup>
        )}

        <p className="text-center text-[12px] text-[var(--ios-tertiary)]">Show this card at {form.businessName} on every visit.</p>
      </div>
    </main>
  );
}
