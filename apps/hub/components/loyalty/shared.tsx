"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { GIFT_ICON_SVG, STAMP_ICON_SVG, boldTint, onAccent, passColors, stampsLeftText, stampsPerRow } from "@workspace/trpc/lib/loyalty/shared";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

export function useLoyaltyStatus() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  return useQuery(trpc.loyalty.status.queryOptions({ projectId }));
}

/** Refetch everything Loyalty shows (header, members, design…). */
export function useInvalidateLoyalty() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trpc.loyalty.pathKey() });
}

/**
 * The draft design the Design tab edits: local state for instant previews,
 * saved to `draft` 500ms after the last change. The publish bar makes it live.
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
      timer.current = null;
      const next = pending.current;
      pending.current = {};
      save.mutate({ projectId, design: next });
    }, 500);
  };

  /** After Discard / Publish: start again from what the server has. */
  const reset = (next: LoyaltyDesign) => {
    if (timer.current) clearTimeout(timer.current);
    pending.current = {};
    setDesign(next);
  };

  return { q, design, update, reset, saving: save.isPending || !!timer.current };
}

// ─── Header + tabs ──────────────────────────────────────────────

const TABS = [
  { id: "members", label: "Members", href: "/loyalty" },
  { id: "design", label: "Design", href: "/loyalty/design" },
  { id: "messages", label: "Messages", href: "/loyalty/messages" },
  { id: "share", label: "Share", href: "/loyalty/share" },
  { id: "plan", label: "Plan", href: "/loyalty/plan" },
] as const;

export type LoyaltyTab = (typeof TABS)[number]["id"];

export function LoyaltyTabs() {
  const pathname = usePathname() ?? "/loyalty";
  const active = TABS.find((t) => t.id !== "members" && pathname.startsWith(t.href))?.id ?? "members";
  return (
    <nav aria-label="Loyalty sections" className="flex items-center gap-5 overflow-x-auto [scrollbar-width:none]">
      {TABS.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-10 shrink-0 items-center border-b-2 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              on ? "border-coral font-semibold text-ink" : "border-transparent text-dim hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function StatusBadge({ state }: { state: "draft" | "live" | "paused" }) {
  if (state === "draft") return <span className="inline-flex h-[22px] items-center rounded bg-subtle px-2 text-xs font-medium text-ink-3">Draft</span>;
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 rounded px-2 text-xs font-medium",
        state === "live" ? "bg-success-soft text-success-text" : "bg-warning-soft text-warning-text"
      )}
    >
      <span className={cn("size-1.5 rounded-full", state === "live" ? "bg-success" : "bg-warning")} aria-hidden />
      {state === "live" ? "Live" : "Paused"}
    </span>
  );
}

// ─── Small pieces ───────────────────────────────────────────────

export const ago = (iso: string | null) => (iso ? formatDistanceToNowStrict(parseISO(iso), { addSuffix: true }) : "—");

const AVATAR_COLORS = ["#7A3E5B", "#3D5A73", "#5B5BB5", "#1F4D3A", "#6B6460", "#5A3A2E", "#8A5A1E"];

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, backgroundColor: AVATAR_COLORS[h % AVATAR_COLORS.length], fontSize: size * 0.4 }}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** A row's card progress: N small dots (filled = stamp color). */
export function MiniDots({ stamps, required, accent }: { stamps: number; required: number; accent: string }) {
  return (
    <span className="flex items-center gap-[3px]" aria-hidden>
      {Array.from({ length: required }, (_, i) => (
        <span key={i} className="size-[9px] rounded-full" style={{ backgroundColor: i < stamps ? accent : "var(--color-line-strong)" }} />
      ))}
    </span>
  );
}

const icon = (name: LoyaltyDesign["stampIcon"]) => ({ __html: STAMP_ICON_SVG[name] });

export const StampIcon = ({ name, className }: { name: LoyaltyDesign["stampIcon"]; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} dangerouslySetInnerHTML={icon(name)} />
);

type CardLook = Pick<LoyaltyDesign, "stampsRequired" | "stampIcon" | "accent" | "cardColor">;

/**
 * The stamp grid in rows (4 per row up to 8, 5 for 10, 6 for 12): filled = stamp color + icon,
 * empty = dashed ring, and the last empty circle holds a gift (the reward is on the card).
 */
export function StampGrid({ design, stamps, size = 28, ring }: { design: CardLook; stamps: number; size?: number; /** Ring color; the card's text color when not set. */ ring?: string }) {
  const perRow = stampsPerRow(design.stampsRequired);
  return (
    <div className="grid w-max gap-2" style={{ gridTemplateColumns: `repeat(${perRow}, ${size}px)`, gap: Math.round(size * 0.3) }}>
      {Array.from({ length: design.stampsRequired }, (_, i) =>
        i < stamps ? (
          <span key={i} className="flex items-center justify-center rounded-full" style={{ width: size, height: size, backgroundColor: design.accent, color: onAccent(design.accent) }}>
            <svg viewBox="0 0 24 24" style={{ width: size * 0.56, height: size * 0.56 }} dangerouslySetInnerHTML={icon(design.stampIcon)} />
          </span>
        ) : (
          <span
            key={i}
            className="flex items-center justify-center rounded-full border-[1.5px] border-dashed border-current/50"
            style={{ width: size, height: size, color: ring ?? onAccent(design.cardColor) }}
          >
            {i === design.stampsRequired - 1 && (
              <svg viewBox="0 0 24 24" className="opacity-80" style={{ width: size * 0.5, height: size * 0.5 }} dangerouslySetInnerHTML={{ __html: GIFT_ICON_SVG }} />
            )}
          </span>
        )
      )}
    </div>
  );
}

/** The business logo on the card: the uploaded logo on white, or the first letters. */
export function LogoTile({ logoUrl, name, size = 32 }: { logoUrl: string | null; name: string; size?: number }) {
  return logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- small R2 logo
    <img src={logoUrl} alt="" className="shrink-0 rounded-[9px] bg-white object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-[9px] bg-[#221F1C] font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.28 }}>
      {name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "•"}
    </span>
  );
}

export type CardImages = { coverUrl: string | null; posterUrl: string | null };

type CardDesign = CardLook & Pick<LoyaltyDesign, "rewardText" | "cardName" | "cardStyle">;

/** The band under the card's header, as Wallet shows the strip image: stamps on the card color, stamps on the cover photo, or the Bold number and bar. */
function CardBand({ design, stamps, stampSize, coverUrl }: { design: CardDesign; stamps: number; stampSize: number; coverUrl: string | null }) {
  if (design.cardStyle === "bold") {
    const fg = onAccent(design.cardColor);
    const full = stamps >= design.stampsRequired;
    return (
      <div className="-mx-5 flex flex-col gap-2 px-5 py-4" style={{ backgroundImage: `linear-gradient(135deg, ${design.cardColor}, ${boldTint(design.cardColor)})` }}>
        <div className="flex items-start justify-between gap-3">
          <span className="text-[40px] font-bold leading-none tracking-tight">
            {stamps} / {design.stampsRequired}
          </span>
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-full"
            style={full ? { backgroundColor: design.accent, color: onAccent(design.accent) } : { backgroundColor: `color-mix(in srgb, ${fg} 14%, transparent)` }}
          >
            <svg viewBox="0 0 24 24" className="size-4" dangerouslySetInnerHTML={{ __html: GIFT_ICON_SVG }} />
          </span>
        </div>
        <span className="h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: `color-mix(in srgb, ${fg} 20%, transparent)` }}>
          <span className="block h-full rounded-full" style={{ width: `${(stamps / design.stampsRequired) * 100}%`, backgroundColor: design.accent }} />
        </span>
        <span className="truncate text-[13px] font-semibold">{stampsLeftText(stamps, design.stampsRequired, design.rewardText || "your reward")}</span>
      </div>
    );
  }
  if (design.cardStyle === "clean") return <StampGrid design={design} stamps={stamps} size={stampSize} />;
  return (
    <div className="relative -mx-5 overflow-hidden px-5 py-4">
      {coverUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- R2 cover photo */}
          <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          <span className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.62),rgba(0,0,0,0.15))]" aria-hidden />
        </>
      )}
      <div className="relative">
        <StampGrid design={design} stamps={stamps} size={stampSize} ring="#FFFFFF" />
      </div>
    </div>
  );
}

/**
 * The Wallet card everywhere in the hub (member detail, Design preview, empty
 * state) in the project's card style: logo, "Stamps x/N", the band (stamps,
 * photo or Bold), reward + member, optional QR. Poster = the artwork fills the card.
 */
export function StampCard({
  design,
  businessName,
  logoUrl,
  images,
  stamps,
  memberName,
  code,
  stampSize = 28,
  badge,
  className,
}: {
  design: CardDesign;
  businessName: string | null;
  logoUrl: string | null;
  /** Cover photo (Photo style) and poster artwork (Poster style). */
  images?: CardImages;
  stamps: number;
  memberName?: string;
  /** Shows the QR + code under the card (Wallet view). */
  code?: string;
  stampSize?: number;
  badge?: ReactNode;
  className?: string;
}) {
  const { bg, fg } = passColors(design);
  const name = design.cardName.trim() || businessName || "Your business";
  const shown = Math.min(stamps, design.stampsRequired);
  const qr = code && (
    <div className="mx-auto flex flex-col items-center gap-1 rounded-[8px] bg-white px-2.5 pb-1.5 pt-2.5">
      <QRCodeSVG value={code} size={96} marginSize={0} />
      <span className="font-mono text-[10px] tracking-[0.2em] text-[#221F1C]">{code}</span>
    </div>
  );

  if (design.cardStyle === "poster") {
    return (
      <div className={cn("relative flex w-full flex-col overflow-hidden rounded-[14px] p-4 text-white", code ? "aspect-[1035/1515]" : "aspect-[8/5]", className)} style={{ backgroundColor: bg }}>
        {badge && <span className="absolute right-3 top-2 z-10">{badge}</span>}
        {images?.posterUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- R2 poster artwork
          <img src={images.posterUrl} alt="" className="absolute inset-0 size-full object-cover" />
        )}
        <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.5),rgba(0,0,0,0)_30%,rgba(0,0,0,0)_55%,rgba(0,0,0,0.72))]" aria-hidden />
        <div className="relative flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <LogoTile logoUrl={logoUrl} name={name} size={26} />
            <span className="truncate text-[15px] font-semibold">{name}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-[9px] font-semibold tracking-wide opacity-80">STAMPS</span>
            <span className="block text-[17px] font-semibold leading-tight">
              {shown} / {design.stampsRequired}
            </span>
          </span>
        </div>
        <div className="relative flex flex-1 items-center justify-center">{qr}</div>
        <div className="relative flex items-end justify-between gap-3">
          {memberName && (
            <span className="min-w-0">
              <span className="block text-[9px] font-semibold tracking-wide opacity-80">MEMBER</span>
              <span className="block truncate text-[14px] font-semibold">{memberName}</span>
            </span>
          )}
          <span className={cn("min-w-0", memberName && "text-right")}>
            <span className="block text-[9px] font-semibold tracking-wide opacity-80">REWARD</span>
            <span className="block truncate text-[14px] font-semibold">{design.rewardText || "—"}</span>
          </span>
        </div>
        <span className="relative mt-1.5 truncate text-[12px] opacity-90">{stampsLeftText(stamps, design.stampsRequired, design.rewardText || "your reward")}</span>
      </div>
    );
  }

  return (
    <div className={cn("relative flex w-full flex-col gap-4 rounded-[14px] p-5", className)} style={{ backgroundColor: bg, color: fg }}>
      {badge && <span className="absolute -top-2.5 right-3">{badge}</span>}
      <div className="flex items-start justify-between gap-3">
        <LogoTile logoUrl={logoUrl} name={name} />
        <span className="text-right">
          <span className="block text-[11px] opacity-75">Stamps</span>
          <span className="block text-[19px] font-semibold leading-tight">
            {shown}/{design.stampsRequired}
          </span>
        </span>
      </div>
      <CardBand design={design} stamps={shown} stampSize={stampSize} coverUrl={images?.coverUrl ?? null} />
      <div className="flex items-end justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[11px] opacity-75">{stamps >= design.stampsRequired ? "Reward ready" : "Reward"}</span>
          <span className="block truncate text-[14px] font-semibold">{design.rewardText || "—"}</span>
        </span>
        {memberName && (
          <span className="min-w-0 text-right">
            <span className="block text-[11px] opacity-75">Member</span>
            <span className="block truncate text-[14px] font-semibold">{memberName}</span>
          </span>
        )}
      </div>
      {qr}
    </div>
  );
}

/** The lock-screen notification: near a shop, or a Wallet message. */
export function LockScreenPreview({ businessName, text, logoUrl, title }: { businessName: string | null; text: string; logoUrl: string | null; title?: string }) {
  const name = businessName ?? "Your business";
  return (
    <div className="flex w-full flex-col rounded-[22px] bg-[linear-gradient(160deg,#3B3542,#1E1B22)] px-4 pb-6 pt-8 text-white">
      <p className="text-center text-[13px] opacity-80">Thursday, December 11</p>
      <p className="mb-6 text-center text-[56px] font-semibold leading-none tracking-tight">9:41</p>
      <div className="flex items-start gap-3 rounded-[16px] bg-white/80 p-3 text-[#221F1C] backdrop-blur">
        <LogoTile logoUrl={logoUrl} name={name} size={34} />
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-2 text-[12.5px] font-semibold">
            <span className="truncate">{title ?? name}</span>
            <span className="shrink-0 font-normal opacity-60">now</span>
          </span>
          <span className="block text-[12.5px] leading-snug">{text}</span>
        </span>
      </div>
    </div>
  );
}

/** An iPhone outline for the Design preview (340×700). */
export function PhoneFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("hub-light relative h-[700px] w-[340px] shrink-0 rounded-[48px] border-[10px] border-[#221F1C] bg-[#F2F2F7] shadow-[0_1px_0_rgba(0,0,0,0.04)]", className)}>
      <span className="absolute left-1/2 top-2.5 z-10 h-[26px] w-[96px] -translate-x-1/2 rounded-full bg-[#221F1C]" aria-hidden />
      <div className="h-full overflow-hidden rounded-[38px]">{children}</div>
    </div>
  );
}
