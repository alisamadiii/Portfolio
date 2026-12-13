"use client";

import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";
import { GIFT_ICON_SVG, STAMP_ICON_SVG, boldTint, onAccent, passColors, stampsLeftText, stampsPerRow } from "@workspace/trpc/lib/loyalty/shared";
import { cn } from "@workspace/ui/lib/utils";

import s from "./ios.module.css";
import { iosTheme, type IosTheme } from "./ios-theme";

// iOS building blocks for the customer card and the staff scanner
// (LOYALTY-SPEC §5): theme wrapper, glass nav, Wallet-looking pass, grouped
// rows, the Add to Apple Wallet badge.

export { iosTheme, type IosTheme };
export const ios = s;

/** Ink #1C1C1E or white on a color (the spec's ink for these pages). */
export const onColor = (hex: string) => (onAccent(hex) === "#FFFFFF" ? "#FFFFFF" : "#1C1C1E");

export function IosLogo({ logoUrl, name, size = 28 }: { logoUrl: string | null; name: string; size?: number }) {
  return logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- small R2 logo
    <img src={logoUrl} alt="" className="shrink-0 rounded-[7px] object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-[7px] bg-[var(--ios-tile)] font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.29 }}>
      {name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "•"}
    </span>
  );
}

/** The glass nav bar: logo + business name + optional right side. */
export function IosNav({ logoUrl, name, right }: { logoUrl: string | null; name: string; right?: ReactNode }) {
  return (
    <header className={cn("sticky top-0 z-10 flex h-[50px] items-center gap-2.5 border-b-[0.5px] border-[var(--ios-sep)] bg-[var(--ios-glass)] px-4", s.glass)}>
      <IosLogo logoUrl={logoUrl} name={name} />
      <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{name}</span>
      {right}
    </header>
  );
}

type PassDesign = Pick<LoyaltyDesign, "stampsRequired" | "stampIcon" | "accent" | "cardColor" | "rewardText"> & {
  /** The card style and its images; Clean when not sent. */
  cardStyle?: LoyaltyDesign["cardStyle"];
  coverUrl?: string | null;
  posterUrl?: string | null;
};

/** Card background and text color for the style (photo and poster are always dark). */
export const passLook = (design: PassDesign) => {
  const { bg } = passColors({ cardStyle: design.cardStyle ?? "clean", cardColor: design.cardColor });
  return { backgroundColor: bg, color: onColor(bg) };
};

/** The stamp circles; the last empty one holds a gift (the reward is on the card). */
export function IosStamps({ design, stamps, size = 32, popIndex }: { design: PassDesign; stamps: number; size?: number; popIndex?: number }) {
  const on = onColor(design.accent);
  return (
    <div className="grid w-max" style={{ gridTemplateColumns: `repeat(${stampsPerRow(design.stampsRequired)}, ${size}px)`, gap: Math.round(size * 0.28) }}>
      {Array.from({ length: design.stampsRequired }, (_, i) =>
        i < stamps ? (
          <span
            key={i}
            className={cn("flex items-center justify-center rounded-full", i === popIndex && s.pop)}
            style={{ width: size, height: size, backgroundColor: design.accent, color: on }}
          >
            <svg viewBox="0 0 24 24" style={{ width: size * 0.56, height: size * 0.56 }} dangerouslySetInnerHTML={{ __html: STAMP_ICON_SVG[design.stampIcon] }} />
          </span>
        ) : (
          <span key={i} className="flex items-center justify-center rounded-full border-[1.5px] border-dashed border-current/50" style={{ width: size, height: size }}>
            {i === design.stampsRequired - 1 && (
              <svg viewBox="0 0 24 24" className="opacity-80" style={{ width: size * 0.5, height: size * 0.5 }} dangerouslySetInnerHTML={{ __html: GIFT_ICON_SVG }} />
            )}
          </span>
        )
      )}
    </div>
  );
}

/** The cover photo behind the stamps, darkened left to right (Photo style, and Poster on the scanner). */
export function IosCover({ url }: { url: string | null | undefined }) {
  if (!url) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- R2 cover photo */}
      <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
      <span className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.62),rgba(0,0,0,0.15))]" aria-hidden />
    </>
  );
}

/** The band under the pass header: stamps, stamps on the cover photo, or the Bold number and bar. */
function PassBand({ design, stamps }: { design: PassDesign; stamps: number }) {
  const style = design.cardStyle ?? "clean";
  if (style === "clean") return <IosStamps design={design} stamps={stamps} />;
  if (style === "bold") {
    const fg = onColor(design.cardColor);
    const full = stamps >= design.stampsRequired;
    return (
      <div className="-mx-[18px] flex flex-col gap-2.5 px-[18px] py-4" style={{ backgroundImage: `linear-gradient(135deg, ${design.cardColor}, ${boldTint(design.cardColor)})` }}>
        <div className="flex items-start justify-between gap-3">
          <b className="text-[46px] font-bold leading-none tracking-tight">
            {stamps} / {design.stampsRequired}
          </b>
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            style={full ? { backgroundColor: design.accent, color: onColor(design.accent) } : { backgroundColor: `color-mix(in srgb, ${fg} 14%, transparent)` }}
          >
            <svg viewBox="0 0 24 24" className="size-[18px]" dangerouslySetInnerHTML={{ __html: GIFT_ICON_SVG }} />
          </span>
        </div>
        <span className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: `color-mix(in srgb, ${fg} 20%, transparent)` }}>
          <span className="block h-full rounded-full" style={{ width: `${(stamps / design.stampsRequired) * 100}%`, backgroundColor: design.accent }} />
        </span>
        <span className="truncate text-[14px] font-semibold">{stampsLeftText(stamps, design.stampsRequired, design.rewardText)}</span>
      </div>
    );
  }
  return (
    <div className="relative -mx-[18px] overflow-hidden px-[18px] py-4">
      <IosCover url={design.coverUrl} />
      <div className="relative">
        <IosStamps design={design} stamps={stamps} />
      </div>
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] opacity-80">{children}</span>;

/** A Wallet-looking pass in the card's style: logo + name, STAMPS x/N, the band, REWARD and MEMBER, optional QR + code. Poster = the artwork fills the card. */
export function IosPass({
  design,
  cardName,
  logoUrl,
  stamps,
  memberName,
  code,
  tag,
}: {
  design: PassDesign;
  cardName: string;
  logoUrl: string | null;
  stamps: number;
  memberName: string;
  code?: string;
  tag?: ReactNode;
}) {
  const shown = Math.min(stamps, design.stampsRequired);
  const poster = design.cardStyle === "poster";
  const qr = code && (
    <span className="mx-auto flex flex-col items-center gap-1.5 rounded-[10px] bg-white px-3.5 pb-2 pt-3.5 text-[#1C1C1E]">
      <QRCodeSVG value={code} size={140} marginSize={0} />
      <span className="font-mono text-[11px] tracking-[0.22em]">{code}</span>
    </span>
  );
  return (
    <div
      className={cn("relative flex flex-col gap-4 rounded-[16px] px-[18px] pb-[18px] pt-4 shadow-[0_10px_28px_rgba(0,0,0,0.16),inset_0_0_0_0.5px_var(--ios-edge)]", poster && "aspect-[1035/1515] overflow-hidden")}
      style={passLook(design)}
    >
      {poster && design.posterUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- R2 poster artwork
        <img src={design.posterUrl} alt="" className="absolute inset-0 size-full object-cover" />
      )}
      {poster && <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.5),rgba(0,0,0,0)_30%,rgba(0,0,0,0)_55%,rgba(0,0,0,0.72))]" aria-hidden />}
      {tag}
      <div className="relative flex items-start gap-2.5">
        <IosLogo logoUrl={logoUrl} name={cardName} />
        <span className="min-w-0 flex-1 truncate pt-1 text-[16px] font-semibold">{cardName}</span>
        <span className="text-right leading-tight">
          <Label>Stamps</Label>
          <b className="text-[20px] font-semibold">{poster ? `${shown} / ${design.stampsRequired}` : `${shown}/${design.stampsRequired}`}</b>
        </span>
      </div>
      {poster ? <div className="relative flex flex-1 items-center justify-center">{qr}</div> : <PassBand design={design} stamps={shown} />}
      <div className="relative flex items-end justify-between gap-3">
        <span className={cn("min-w-0", poster && "order-2 text-right")}>
          <Label>Reward</Label>
          <b className="block truncate text-[15px] font-semibold">{design.rewardText}</b>
        </span>
        <span className={cn("min-w-0", !poster && "text-right")}>
          <Label>Member</Label>
          <b className="block truncate text-[15px] font-semibold">{memberName}</b>
        </span>
      </div>
      {poster ? <span className="relative -mt-2 truncate text-[13px] opacity-90">{stampsLeftText(stamps, design.stampsRequired, design.rewardText)}</span> : qr}
    </div>
  );
}

/** A grouped section (white cells, radius 12). */
export function IosGroup({ header, footer, children, className }: { header?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      {header && <p className="mx-4 mb-1.5 text-[13px] text-[var(--ios-secondary)]">{header}</p>}
      <div className="overflow-hidden rounded-[12px] bg-[var(--ios-cell)]">{children}</div>
      {footer && <p className="mx-4 mt-1.5 text-[13px] text-[var(--ios-secondary)]">{footer}</p>}
    </section>
  );
}

type RowProps = { icon?: ReactNode; label: ReactNode; detail?: ReactNode; chevron?: boolean };
const rowBody = ({ icon, label, detail, chevron }: RowProps) => (
  <>
    {icon}
    <span className="min-w-0 flex-1 py-[11px] text-[17px]">{label}</span>
    {detail && <span className="text-[17px] text-[var(--ios-secondary)]">{detail}</span>}
    {chevron && <ChevronRight className="size-4 shrink-0 text-[var(--ios-tertiary)]" aria-hidden />}
  </>
);
const rowClass = (icon: boolean) => cn("relative flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[var(--ios-label)]", s.row, icon && s.rowIcon);

export function IosRow({ className, ...p }: RowProps & { className?: string }) {
  return <div className={cn(rowClass(!!p.icon), className)}>{rowBody(p)}</div>;
}

export function IosLinkRow({ icon, label, detail, chevron = true, ...a }: RowProps & ComponentPropsWithoutRef<"a">) {
  return (
    <a className={rowClass(!!icon)} {...a}>
      {rowBody({ icon, label, detail, chevron })}
    </a>
  );
}

/** A 28px rounded icon tile for a row. */
export function IosIcon({ bg, color = "#FFFFFF", children }: { bg: string; color?: string; children: ReactNode }) {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-[7px] shadow-[inset_0_0_0_0.5px_var(--ios-sep)]" style={{ backgroundColor: bg, color }}>
      {children}
    </span>
  );
}

/** The black Add to Apple Wallet badge (drawn like Apple's; the official artwork isn't in the repo). */
export function WalletBadge({ href, label }: { href: string; label?: string }) {
  return (
    <a href={href} aria-label="Add to Apple Wallet" className="flex h-[54px] w-full items-center justify-center gap-3 rounded-[12px] bg-black text-white shadow-[inset_0_0_0_1px_#A6A6A6]">
      <span aria-hidden className="relative h-6 w-[30px] shrink-0 overflow-hidden rounded-[5px] bg-[#2B2B2B]">
        <i className="absolute inset-x-[3px] top-[3px] h-1 rounded-[2px] bg-[#3FA9F5]" />
        <i className="absolute inset-x-[3px] top-[7px] h-1 rounded-[2px] bg-[#F5B83F]" />
        <i className="absolute inset-x-[3px] top-[11px] h-1 rounded-[2px] bg-[#F25C54]" />
        <i className="absolute inset-x-0 bottom-0 h-2.5 rounded-b-[5px] bg-[#1A1A1A]" />
      </span>
      {label ? (
        <b className="text-[18px] font-semibold">{label}</b>
      ) : (
        <span className="flex flex-col text-left leading-[1.05]">
          <span className="text-[11px]">Add to</span>
          <b className="text-[20px] font-semibold tracking-[-0.01em]">Apple Wallet</b>
        </span>
      )}
    </a>
  );
}

/** The Google "G", unchanged. */
export const GoogleG = ({ className = "size-[18px]" }: { className?: string }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
