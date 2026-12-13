"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { Check, CameraOff, Gift, Pause, Plus, ScanLine, Undo2 } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { boldTint, rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { UNDO_UI_MS } from "@workspace/trpc/lib/loyalty/stamps";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { Avatar } from "../shared";
import { IosCover, IosGroup, IosLogo, IosNav, IosStamps, ios, iosTheme, onColor, passLook } from "./ios";

type View = RouterOutputs["loyalty"]["scan"]["lookup"];
type Done = { kind: "stamp" | "redeem"; at: number };
type Camera = "starting" | "on" | "blocked";

const stampedAt = () => Date.now();

/**
 * /s/<token>: the counter scanner, iOS style (LOYALTY-SPEC §5, screen 10).
 * Camera full screen with glass bars; a found card slides up as a sheet with
 * one huge Add a stamp; Stamp added / Reward given with an Undo pill (5 s
 * ring). Type code works without the camera; a paused card says so. Light and
 * dark like the other public pages (the card's theme setting; auto = device).
 */
export function ScannerPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const open = useQuery(trpc.loyalty.scan.open.queryOptions({ staffToken: token }, { retry: false }));
  const [member, setMember] = useState<View | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [camera, setCamera] = useState<Camera>("starting");

  const lookup = useMutation(
    trpc.loyalty.scan.lookup.mutationOptions({
      onSuccess: (v) => {
        setMember(v);
        setDone(null);
        setError(null);
        setTyping(false);
      },
      onError: (e) => setError(e.message),
    })
  );
  const act = useMutation(
    trpc.loyalty.scan.act.mutationOptions({
      onSuccess: (v, vars) => {
        setMember(v);
        setError(null);
        setDone(vars.action === "undo" ? null : { kind: vars.action, at: stampedAt() });
        if (navigator.vibrate) navigator.vibrate(60);
      },
      onError: (e) => setError(e.message),
    })
  );

  const onCode = useCallback(
    (code: string) => {
      if (lookup.isPending || member) return;
      lookup.mutate({ staffToken: token, serial: code.trim() });
    },
    [lookup, member, token]
  );
  const next = () => {
    setMember(null);
    setDone(null);
    setError(null);
  };

  if (open.isPending) return <main className={cn("min-h-dvh", iosTheme("auto"))} />;
  if (open.isError) {
    const paused = open.error.data?.code === "PRECONDITION_FAILED";
    return (
      <main className={cn("relative flex min-h-dvh items-center justify-center bg-[image:var(--ios-stage)] px-6", iosTheme("auto"))}>
        <GlassCard
          icon={paused ? <Pause className="size-6" /> : <ScanLine className="size-6" />}
          title={paused ? "Stamps are paused" : "This scanner link doesn't work"}
          text={paused ? "The owner paused the card in the Hub. Cards stay in Wallet; stamps come back when it's on again." : open.error.message}
        />
      </main>
    );
  }

  const o = open.data;
  const busy = act.isPending;
  const design = { stampsRequired: o.required, stampIcon: o.stampIcon, accent: o.accent, cardColor: o.cardColor, rewardText: o.rewardText, cardStyle: o.cardStyle, coverUrl: o.coverUrl };
  const name = o.businessName ?? "Scanner";

  if (camera === "blocked" && !member) {
    return (
      <main className={cn("min-h-dvh", iosTheme(o.theme))}>
        <IosNav logoUrl={o.logoUrl} name="Scanner" />
        <div className="mx-auto flex max-w-[440px] flex-col gap-5 px-4 pb-10 pt-4">
          <div className="flex flex-col items-center gap-2 rounded-[12px] bg-[var(--ios-cell)] px-5 py-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-secondary)]">
              <CameraOff className="size-6" />
            </span>
            <b className="text-[20px] font-semibold">Camera is off</b>
            <p className="text-[15px] text-[var(--ios-secondary)]">
              Allow the camera for this page: <b className="text-[var(--ios-label)]">Settings › Safari › Camera</b>. Or type the code under the QR.
            </p>
          </div>
          <CodeForm onFind={onCode} busy={lookup.isPending} error={error} accent={o.accent} />
        </div>
      </main>
    );
  }

  return (
    <main className={cn("fixed inset-0 overflow-hidden", iosTheme(o.theme))}>
      <CameraView onCode={onCode} onState={setCamera} accent={o.accent} />

      {/* Glass top bar */}
      <div className={cn("absolute inset-x-3 top-3 z-10 flex items-center gap-2.5 rounded-[14px] bg-[var(--ios-bar)] px-3 py-2.5 shadow-[inset_0_0_0_0.5px_var(--ios-sep)]", ios.glass)}>
        <IosLogo logoUrl={o.logoUrl} name={name} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <b className="text-[15px] font-semibold">Scanner</b>
          <span className="truncate text-[12px] text-[var(--ios-secondary)]">
            {o.required} stamps = {o.rewardText}
          </span>
        </span>
        <button type="button" onClick={() => setTyping(true)} className="text-[15px] text-[var(--ios-link)]">
          Type code
        </button>
      </div>

      {!member && camera === "on" && (
        <p className={cn("absolute bottom-10 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--ios-bar)] px-4 py-2 text-[15px] shadow-[inset_0_0_0_0.5px_var(--ios-sep)]", ios.glass)}>
          {lookup.isPending ? "Finding the card…" : "Point at the QR on the card"}
        </p>
      )}
      {!member && !typing && error && (
        <p className="absolute inset-x-6 bottom-24 z-10 rounded-[12px] bg-[var(--ios-danger)] px-4 py-2.5 text-center text-[15px] text-white">{error}</p>
      )}

      {typing && !member && (
        <Sheet>
          <div className="mb-2 grid h-11 grid-cols-[1fr_auto_1fr] items-center">
            <button type="button" onClick={() => setTyping(false)} className="justify-self-start text-[17px] text-[var(--ios-link)]">
              Cancel
            </button>
            <b className="text-[17px] font-semibold">Type the code</b>
          </div>
          <CodeForm onFind={onCode} busy={lookup.isPending} error={error} accent={o.accent} autoFocus />
        </Sheet>
      )}

      {member && (
        <Sheet key={member.id}>
          {done?.kind === "redeem" ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <span className={cn("flex size-[68px] items-center justify-center rounded-full", ios.pop)} style={{ backgroundColor: o.accent, color: onColor(o.accent) }}>
                <Gift className="size-8" />
              </span>
              <b className="text-[24px] font-bold tracking-[-0.02em]">Reward given</b>
              <p className="text-[15px] text-[var(--ios-secondary)]">
                {o.rewardText} for {member.name}. The card starts over at {Math.min(member.stamps, o.required)} of {o.required}.
              </p>
              <StampsCard design={design} stamps={member.stamps} note="Fresh card" />
              <SheetButton dark onClick={next} icon={<ScanLine className="size-5" />}>
                Scan next card
              </SheetButton>
              <UndoPill key={done.at} busy={busy} onUndo={() => act.mutate({ staffToken: token, memberId: member.id, action: "undo" })} />
            </div>
          ) : done?.kind === "stamp" ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <span className={cn("flex size-[68px] items-center justify-center rounded-full bg-[var(--ios-success)] text-white", ios.pop)}>
                <Check className="size-9" strokeWidth={3} />
              </span>
              <b className="text-[24px] font-bold tracking-[-0.02em]">Stamp added</b>
              <p className="text-[15px] text-[var(--ios-secondary)]">
                {member.name} has {Math.min(member.stamps, o.required)} of {o.required}.{member.full ? " The reward is ready." : ""}
              </p>
              <StampsCard design={design} stamps={member.stamps} note={member.full ? "Full card" : `${o.required - member.stamps} to go`} popIndex={member.stamps - 1} />
              {member.full && (
                <SheetButton color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "redeem" })} icon={<Gift className="size-5" />}>
                  Give reward now
                </SheetButton>
              )}
              <SheetButton fill onClick={next} icon={<ScanLine className="size-5" />}>
                Scan next card
              </SheetButton>
              <UndoPill key={done.at} busy={busy} onUndo={() => act.mutate({ staffToken: token, memberId: member.id, action: "undo" })} />
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              <span className="flex items-center gap-1.5 text-[15px] font-medium text-[var(--ios-success)]">
                <Check className="size-4" strokeWidth={3} /> Card found
              </span>
              <div className="flex items-center gap-3">
                <Avatar name={member.name} size={52} />
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-[22px] font-bold leading-tight tracking-[-0.02em]">{member.name}</b>
                  <span className="text-[15px] text-[var(--ios-secondary)]">
                    {member.lastVisitAt ? `Last visit ${formatDistanceToNowStrict(parseISO(member.lastVisitAt), { addSuffix: true })}` : "First visit"}
                  </span>
                </span>
              </div>
              <StampsCard design={design} stamps={member.stamps} note={member.full ? "Reward ready" : `${o.required - member.stamps} to go`} size={38} />
              {error && <p className="text-center text-[15px] text-[var(--ios-danger)]">{error}</p>}
              {member.full ? (
                <SheetButton tall color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "redeem" })} icon={<Gift className="size-6" />}>
                  Give {rewardInSentence(o.rewardText)}
                </SheetButton>
              ) : (
                <SheetButton tall color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "stamp" })} icon={<Plus className="size-6" />}>
                  Add a stamp
                </SheetButton>
              )}
              <button type="button" onClick={next} className="text-center text-[17px] text-[var(--ios-link)]">
                Not {member.name.split(/\s+/)[0]}? Scan again
              </button>
            </div>
          )}
        </Sheet>
      )}
    </main>
  );
}

function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-20 max-h-[88dvh] overflow-y-auto rounded-t-[20px] bg-[var(--ios-bg)] px-4 pb-8 pt-2 text-[var(--ios-label)] shadow-[0_-8px_30px_rgba(0,0,0,0.14),inset_0_0.5px_0_var(--ios-edge)]", ios.sheet, ios.raised)}>
      <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-[var(--ios-tertiary)] opacity-60" />
      <div className="mx-auto max-w-[440px]">{children}</div>
    </div>
  );
}

function StampsCard({ design, stamps, note, size = 34, popIndex }: { design: Parameters<typeof IosStamps>[0]["design"]; stamps: number; note: string; size?: number; popIndex?: number }) {
  return (
    <div
      className="relative flex w-full flex-col gap-3 overflow-hidden rounded-[14px] p-4 text-left shadow-[inset_0_0_0_0.5px_var(--ios-edge)]"
      style={{ ...passLook(design), ...(design.cardStyle === "bold" && { backgroundImage: `linear-gradient(135deg, ${design.cardColor}, ${boldTint(design.cardColor)})` }) }}
    >
      {(design.cardStyle === "photo" || design.cardStyle === "poster") && <IosCover url={design.coverUrl} />}
      <span className="relative flex justify-between text-[15px]">
        <b className="font-semibold">
          {Math.min(stamps, design.stampsRequired)} of {design.stampsRequired} stamps
        </b>
        <span className="opacity-80">{note}</span>
      </span>
      <div className="relative">
        <IosStamps design={design} stamps={Math.min(stamps, design.stampsRequired)} size={size} popIndex={popIndex} />
      </div>
    </div>
  );
}

function SheetButton({
  children,
  icon,
  onClick,
  disabled,
  color,
  dark,
  fill,
  tall,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  color?: string;
  dark?: boolean;
  fill?: boolean;
  tall?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center justify-center gap-2 rounded-[14px] font-semibold disabled:opacity-60",
        tall ? "h-[58px] text-[19px]" : "h-[50px] text-[17px]",
        dark && "bg-[var(--ios-label)] text-[var(--ios-bg)]",
        fill && "bg-[var(--ios-fill)] text-[var(--ios-label)]"
      )}
      style={color ? { backgroundColor: color, color: onColor(color) } : undefined}
    >
      {icon}
      {children}
    </button>
  );
}

/** Undo with a ring that drains in 5 s; gone after that (the server allows a little longer). */
function UndoPill({ busy, onUndo }: { busy: boolean; onUndo: () => void }) {
  const [left, setLeft] = useState(Math.round(UNDO_UI_MS / 1000));
  useEffect(() => {
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (left <= 0) return <span className="h-9" />;
  return (
    <button type="button" disabled={busy} onClick={onUndo} className="flex h-9 items-center gap-2 rounded-full bg-[var(--ios-fill)] pl-1.5 pr-4 text-[15px] font-medium text-[var(--ios-label)]">
      <span className="relative flex size-6 items-center justify-center text-[11px] font-semibold">
        <svg viewBox="0 0 20 20" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="10" cy="10" r="8" fill="none" stroke="var(--ios-sep)" strokeWidth="2" />
          <circle cx="10" cy="10" r="8" fill="none" stroke="var(--ios-link)" strokeWidth="2" strokeDasharray="50.3" className={ios.ring} />
        </svg>
        {left}
      </span>
      <Undo2 className="size-4" /> Undo
    </button>
  );
}

function CodeForm({ onFind, busy, error, accent, autoFocus }: { onFind: (code: string) => void; busy: boolean; error: string | null; accent: string; autoFocus?: boolean }) {
  const [code, setCode] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) onFind(code);
      }}
    >
      <IosGroup header="Type the code">
        <label className="flex min-h-[44px] items-center gap-3 px-4">
          <span className="w-[88px] shrink-0 text-[17px]">Code</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="QY9L SJQ9 RF"
            autoCapitalize="characters"
            autoFocus={autoFocus}
            maxLength={20}
            aria-label="Card code"
            className="h-11 min-w-0 flex-1 bg-transparent text-[17px] tracking-[0.06em] outline-none placeholder:text-[var(--ios-tertiary)]"
          />
        </label>
      </IosGroup>
      {error && <p className="text-center text-[15px] text-[var(--ios-danger)]">{error}</p>}
      <button type="submit" disabled={!code.trim() || busy} className="h-[50px] rounded-[14px] text-[17px] font-semibold disabled:opacity-55" style={{ backgroundColor: accent, color: onColor(accent) }}>
        {busy ? "Finding…" : "Find card"}
      </button>
    </form>
  );
}

function GlassCard({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className={cn("flex max-w-[320px] flex-col items-center gap-2.5 rounded-[20px] bg-[var(--ios-bar)] px-6 py-7 text-center shadow-[inset_0_0_0_0.5px_var(--ios-sep)]", ios.glass)}>
      <span className="flex size-12 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ios-orange)_22%,transparent)] text-[var(--ios-orange)]">{icon}</span>
      <b className="text-[20px] font-semibold">{title}</b>
      <p className="text-[15px] text-[var(--ios-secondary)]">{text}</p>
    </div>
  );
}

/** The back camera full screen, reading QR codes with qr-scanner (works in iOS Safari). */
function CameraView({ onCode, onState, accent }: { onCode: (code: string) => void; onState: (s: Camera) => void; accent: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  const stateRef = useRef(onState);
  handler.current = onCode;
  stateRef.current = onState;
  const [on, setOn] = useState(false);

  useEffect(() => {
    let scanner: { start: () => Promise<void>; destroy: () => void } | null = null;
    let cancelled = false;
    let last = "";
    void import("qr-scanner").then(async ({ default: QrScanner }) => {
      if (cancelled || !video.current) return;
      const s = new QrScanner(
        video.current,
        (r) => {
          if (r.data && r.data !== last) {
            last = r.data;
            handler.current(r.data);
            setTimeout(() => (last = ""), 3000);
          }
        },
        { preferredCamera: "environment", maxScansPerSecond: 8 }
      );
      scanner = s;
      try {
        await s.start();
        if (!cancelled) {
          setOn(true);
          stateRef.current("on");
        }
      } catch {
        if (!cancelled) stateRef.current("blocked");
      }
    });
    return () => {
      cancelled = true;
      scanner?.destroy();
    };
  }, []);

  return (
    <div className="absolute inset-0 bg-[image:var(--ios-stage)]">
      <video ref={video} className="size-full object-cover" muted playsInline />
      {on && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <div className="relative size-[240px]">
            {["left-0 top-0 rounded-tl-[18px] border-l-4 border-t-4", "right-0 top-0 rounded-tr-[18px] border-r-4 border-t-4", "bottom-0 left-0 rounded-bl-[18px] border-b-4 border-l-4", "bottom-0 right-0 rounded-br-[18px] border-b-4 border-r-4"].map((c) => (
              <span key={c} className={cn("absolute size-12 border-white", c)} />
            ))}
            <span className={cn("absolute inset-x-5 top-1/2 h-[3px] rounded-full", ios.scan)} style={{ backgroundColor: accent }} />
          </div>
        </div>
      )}
    </div>
  );
}
