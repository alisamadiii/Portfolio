"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { STAMP_ICON_SVG, onAccent } from "@workspace/trpc/lib/loyalty/shared";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

export function useLoyaltyStatus() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  return useQuery(trpc.loyalty.status.queryOptions({ projectId }));
}

/**
 * The draft design shared by the Card and Sign-up form tabs: local state for
 * instant previews, saved to `draft` 500ms after the last change. Publish
 * (page header) makes it live.
 */
export function useLoyaltyDesign() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const [design, setDesign] = useState<LoyaltyDesign | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<LoyaltyDesign>>({});
  const save = useMutation(
    trpc.loyalty.settings.saveDraft.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.loyalty.settings.get.queryKey({ projectId }) }),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );

  useEffect(() => {
    if (q.data && !design) setDesign(q.data.draft);
  }, [q.data, design]);

  const update = (patch: Partial<LoyaltyDesign>) => {
    if (!design) return;
    setDesign({ ...design, ...patch });
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = pending.current;
      pending.current = {};
      save.mutate({ projectId, design: next });
    }, 500);
  };

  return { q, design, update, saving: save.isPending };
}

const icon = (name: LoyaltyDesign["stampIcon"]) => ({ __html: STAMP_ICON_SVG[name] });

/** The stamp grid: filled stamps in the accent, empty ones as dashed rings. */
export function StampGrid({ design, stamps, size = 28 }: { design: Pick<LoyaltyDesign, "stampsRequired" | "stampIcon" | "accent" | "cardColor">; stamps: number; size?: number }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Array.from({ length: design.stampsRequired }, (_, i) =>
        i < stamps ? (
          <span key={i} className="flex items-center justify-center rounded-full" style={{ width: size, height: size, backgroundColor: design.accent, color: onAccent(design.accent) }}>
            <svg viewBox="0 0 24 24" style={{ width: size * 0.56, height: size * 0.56 }} dangerouslySetInnerHTML={icon(design.stampIcon)} />
          </span>
        ) : (
          <span key={i} className="rounded-full border-2 border-dashed opacity-40" style={{ width: size, height: size, borderColor: onAccent(design.cardColor) }} />
        )
      )}
    </div>
  );
}

export const StampIcon = ({ name, className }: { name: LoyaltyDesign["stampIcon"]; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} dangerouslySetInnerHTML={icon(name)} />
);

/** What the Wallet pass looks like: header, stamp strip, reward and member, QR. */
export function PassPreview({
  design,
  businessName,
  logoUrl,
  stamps = 3,
  memberName = "Jordan Lee",
  className,
}: {
  design: LoyaltyDesign;
  businessName: string | null;
  logoUrl: string | null;
  stamps?: number;
  memberName?: string;
  className?: string;
}) {
  const fg = onAccent(design.cardColor);
  const name = design.cardName.trim() || businessName || "Your business";
  const full = stamps >= design.stampsRequired;
  return (
    <div className={cn("flex w-full max-w-[340px] flex-col gap-4 rounded-[16px] p-4", className)} style={{ backgroundColor: design.cardColor, color: fg }}>
      <div className="flex items-center justify-between gap-3">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small R2 logo preview
          <img src={logoUrl} alt="" className="h-8 max-w-[140px] object-contain" />
        ) : (
          <span className="truncate text-[15px] font-semibold">{name}</span>
        )}
        <span className="text-right">
          <span className="block text-[10px] font-medium opacity-70">Stamps</span>
          <span className="block text-[15px] font-semibold">
            {Math.min(stamps, design.stampsRequired)}/{design.stampsRequired}
          </span>
        </span>
      </div>
      <div className="rounded-[10px] py-3">
        <StampGrid design={design} stamps={stamps} size={design.stampsRequired > 12 ? 22 : 28} />
      </div>
      <div className="flex justify-between gap-3 text-[13px]">
        <span className="min-w-0">
          <span className="block text-[10px] font-medium opacity-70">{full ? "Reward ready" : "Reward"}</span>
          <span className="block truncate font-medium">{design.rewardText || "—"}</span>
        </span>
        <span className="min-w-0 text-right">
          <span className="block text-[10px] font-medium opacity-70">Member</span>
          <span className="block truncate font-medium">{memberName}</span>
        </span>
      </div>
      <div className="mx-auto flex size-[108px] items-center justify-center rounded-[10px] bg-white p-2">
        <QrGlyph />
      </div>
    </div>
  );
}

/** A static QR-looking mark for previews (the real code is per member). */
function QrGlyph() {
  const cells = [
    "1111111010111", "1000001011001", "1011101001101", "1011101110001", "1011101011101", "1000001000101", "1111111010101",
    "0000000011000", "1101011100111", "0110100011010", "1011011101101", "0001100100011", "1110101011011",
  ];
  return (
    <svg viewBox="0 0 13 13" className="size-full" shapeRendering="crispEdges" aria-hidden>
      {cells.flatMap((row, y) => [...row].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#221F1C" /> : null)))}
    </svg>
  );
}

/** The lock-screen notification near a shop (Apple Wallet). */
export function LockScreenPreview({ businessName, text, logoUrl, accent }: { businessName: string | null; text: string; logoUrl: string | null; accent: string }) {
  return (
    <div className="w-full max-w-[340px] rounded-[22px] bg-[#2B2630] px-4 pb-5 pt-6 text-white">
      <p className="text-center text-[13px] opacity-80">Thursday</p>
      <p className="mb-4 text-center text-[44px] font-semibold leading-none tracking-tight">9:41</p>
      <div className="flex items-start gap-3 rounded-[14px] bg-white/85 p-3 text-[#221F1C]">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small R2 logo preview
          <img src={logoUrl} alt="" className="size-8 shrink-0 rounded-[7px] bg-white object-contain" />
        ) : (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-[7px] text-sm font-bold" style={{ backgroundColor: accent, color: onAccent(accent) }}>
            {(businessName ?? "Y")[0]?.toUpperCase()}
          </span>
        )}
        <span className="min-w-0">
          <span className="flex justify-between gap-2 text-[12px] font-semibold">
            {businessName ?? "Your business"}
            <span className="font-normal opacity-60">now</span>
          </span>
          <span className="block text-[12px] leading-snug">{text}</span>
        </span>
      </div>
    </div>
  );
}
