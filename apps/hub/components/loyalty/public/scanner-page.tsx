"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { Check, Gift, Pause, Plus, ScanLine, Undo2 } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import { onAccent, rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { UNDO_UI_MS } from "@workspace/trpc/lib/loyalty/stamps";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Input } from "@/components/ds/ui/field";

import { Avatar, LogoTile, StampCard, StampGrid } from "../shared";

type View = RouterOutputs["loyalty"]["scan"]["lookup"];
type Open = RouterOutputs["loyalty"]["scan"]["open"];
type Done = { kind: "stamp" | "redeem"; at: number };

const stampedAt = () => Date.now();

/**
 * /s/<token>: the counter scanner (a web page staff add to the home screen).
 * Scanning → Card found → one big Add a stamp → Stamp added (Give reward now
 * when full) or Reward given, each with Undo for 5 seconds. Manual code entry
 * when the camera can't read; a paused card says so.
 */
export function ScannerPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const open = useQuery(trpc.loyalty.scan.open.queryOptions({ staffToken: token }, { retry: false }));
  const [member, setMember] = useState<View | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  const lookup = useMutation(
    trpc.loyalty.scan.lookup.mutationOptions({
      onSuccess: (v) => {
        setMember(v);
        setDone(null);
        setError(null);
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
    setManual("");
  };

  if (open.isPending) {
    return (
      <main className="min-h-dvh bg-white p-4">
        <Skeleton className="mx-auto h-[480px] max-w-[440px] rounded-card" />
      </main>
    );
  }
  if (open.isError) {
    const paused = open.error.data?.code === "PRECONDITION_FAILED";
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-white px-6 text-center">
        {paused && (
          <span className="flex size-16 items-center justify-center rounded-full bg-warning-soft text-warning-text">
            <Pause className="size-7" />
          </span>
        )}
        <h1 className="text-lg font-semibold">{paused ? "The card is paused" : "This scanner link doesn't work"}</h1>
        <p className="max-w-[340px] text-sm text-dim">{paused ? "The owner paused the loyalty card. Cards stay in Wallet; stamps start again when it's back on." : open.error.message}</p>
      </main>
    );
  }

  const o = open.data;
  const busy = act.isPending;
  const design = { stampsRequired: o.required, stampIcon: o.stampIcon, accent: o.accent, cardColor: o.cardColor, rewardText: o.rewardText, cardName: "" };
  const onStamp = onAccent(o.accent);

  return (
    <main className="min-h-dvh bg-white px-4 pb-8 pt-5">
      <div className="mx-auto flex min-h-[calc(100dvh-52px)] w-full max-w-[440px] flex-col gap-4">
        <header className="flex items-center gap-2.5">
          <LogoTile logoUrl={o.logoUrl} name={o.businessName ?? "Scanner"} size={28} />
          <span className="flex-1 text-sm font-medium">Scanner</span>
          <span className="truncate text-xs text-dim">
            {o.required} = {rewardInSentence(o.rewardText)}
          </span>
        </header>

        {!member ? (
          <>
            <CameraScanner onCode={onCode} paused={lookup.isPending} />
            {error && <p className="text-center text-sm text-danger">{error}</p>}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (manual.trim()) onCode(manual);
              }}
            >
              <Input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="Or type the code" autoCapitalize="characters" maxLength={20} aria-label="Card code" />
              <button type="submit" disabled={!manual.trim() || lookup.isPending} className="h-9 shrink-0 rounded-control border border-line-strong px-4 text-sm font-medium disabled:opacity-50">
                Find
              </button>
            </form>
          </>
        ) : done?.kind === "redeem" ? (
          <Result
            icon={
              <span className="flex size-20 items-center justify-center rounded-full" style={{ backgroundColor: o.accent, color: onStamp }}>
                <Gift className="size-9" />
              </span>
            }
            title="Reward given"
            text={`${o.rewardText} for ${member.name}. The card starts over at ${Math.min(member.stamps, o.required)} of ${o.required}.`}
          >
            <div className="mx-auto w-full max-w-[300px]">
              <StampCard design={design} businessName={o.businessName} logoUrl={o.logoUrl} stamps={member.stamps} memberName={member.name} />
            </div>
            <div className="mt-auto flex flex-col gap-2">
              <BigButton dark onClick={next} icon={<ScanLine className="size-5" />}>
                Scan next card
              </BigButton>
              <UndoLink key={done.at} busy={busy} onUndo={() => act.mutate({ staffToken: token, memberId: member.id, action: "undo" })} />
            </div>
          </Result>
        ) : done?.kind === "stamp" ? (
          <Result
            icon={
              <span className="flex size-20 items-center justify-center rounded-full bg-success-soft text-success-text">
                <Check className="size-10" strokeWidth={2.4} />
              </span>
            }
            title="Stamp added"
            text={
              <>
                {member.name} now has{" "}
                <b className="text-ink">
                  {Math.min(member.stamps, o.required)} of {o.required}
                </b>
                .{member.full ? " The reward is ready." : ""}
              </>
            }
          >
            {member.full && (
              <p className="flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-[13px] text-warning-text">
                <Gift className="mt-0.5 size-4 shrink-0" />
                Give {rewardInSentence(o.rewardText)} now, or on the next visit.
              </p>
            )}
            <div className="mt-auto flex flex-col gap-2">
              {member.full && (
                <BigButton color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "redeem" })} icon={<Gift className="size-5" />}>
                  Give reward now
                </BigButton>
              )}
              <BigButton outline={member.full} dark={!member.full} onClick={next} icon={<ScanLine className="size-5" />}>
                Scan next card
              </BigButton>
              <UndoLink key={done.at} busy={busy} onUndo={() => act.mutate({ staffToken: token, memberId: member.id, action: "undo" })} />
            </div>
          </Result>
        ) : (
          <section className="flex flex-1 flex-col gap-4">
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-success-text">
              <Check className="size-4" /> Card found
            </span>
            <div className="flex items-center gap-3">
              <Avatar name={member.name} size={48} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[22px] font-semibold leading-tight">{member.name}</span>
                <span className="text-[13px] text-dim">
                  {member.lastVisitAt ? `Last visit ${formatDistanceToNowStrict(parseISO(member.lastVisitAt), { addSuffix: true })}` : "First visit"}
                </span>
              </span>
            </div>
            <div className="flex flex-col gap-3 rounded-[14px] p-4" style={{ backgroundColor: o.cardColor, color: onAccent(o.cardColor) }}>
              <span className="flex justify-between text-[13px] font-semibold">
                <span>
                  {Math.min(member.stamps, o.required)} of {o.required} stamps
                </span>
                <span className="font-normal opacity-80">{member.full ? "Reward ready" : `${o.required - member.stamps} to go`}</span>
              </span>
              <StampGrid design={design} stamps={Math.min(member.stamps, o.required)} size={34} />
            </div>
            {error && <p className="text-center text-sm text-danger">{error}</p>}
            <div className="mt-auto flex flex-col gap-3">
              {member.full ? (
                <BigButton tall color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "redeem" })} icon={<Gift className="size-6" />}>
                  Give reward
                </BigButton>
              ) : (
                <BigButton tall color={o.accent} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "stamp" })} icon={<Plus className="size-6" />}>
                  Add a stamp
                </BigButton>
              )}
              <button type="button" onClick={next} className="text-center text-sm text-dim underline underline-offset-4">
                Not {member.name.split(/\s+/)[0]}? Scan again
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function Result({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: React.ReactNode; children: React.ReactNode }) {
  return (
    <section role="status" className="flex flex-1 flex-col gap-4 pt-6 text-center">
      <div className="flex justify-center">{icon}</div>
      <h1 className="text-[24px] font-semibold">{title}</h1>
      <p className="text-[15px] text-ink-3">{text}</p>
      {children}
    </section>
  );
}

function BigButton({
  children,
  icon,
  onClick,
  disabled,
  color,
  dark,
  outline,
  tall,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  color?: string;
  dark?: boolean;
  outline?: boolean;
  tall?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center justify-center gap-2 rounded-[10px] font-semibold disabled:opacity-60",
        tall ? "h-[72px] text-[19px]" : "h-12 text-base",
        dark && "bg-ink text-white",
        outline && "border border-line-strong bg-white text-ink"
      )}
      style={color ? { backgroundColor: color, color: onAccent(color) } : undefined}
    >
      {icon}
      {children}
    </button>
  );
}

/** Undo with a 5-second countdown; gone after that (the server still allows a little longer). */
function UndoLink({ busy, onUndo }: { busy: boolean; onUndo: () => void }) {
  const [left, setLeft] = useState(Math.round(UNDO_UI_MS / 1000));
  useEffect(() => {
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (left <= 0) return <span className="h-6" />;
  return (
    <button type="button" disabled={busy} onClick={onUndo} className="flex items-center justify-center gap-1.5 text-sm text-dim">
      <Undo2 className="size-4" />
      <span className="underline underline-offset-4">Undo</span> · {left}s
    </button>
  );
}

/** The phone's back camera, reading QR codes with qr-scanner (works in iOS Safari). */
function CameraScanner({ onCode, paused }: { onCode: (code: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  handler.current = onCode;
  const [state, setState] = useState<"starting" | "on" | "blocked">("starting");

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
        if (!cancelled) setState("on");
      } catch {
        if (!cancelled) setState("blocked");
      }
    });
    return () => {
      cancelled = true;
      scanner?.destroy();
    };
  }, []);

  return (
    <div className={cn("relative overflow-hidden rounded-[16px] bg-[radial-gradient(circle_at_50%_45%,#4A4440,#1E1B19)]", paused && "opacity-70")}>
      <video ref={video} className="aspect-[3/4] w-full object-cover" muted playsInline />
      {state === "on" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <div className="relative size-[58%]">
            {["left-0 top-0 border-l-[3px] border-t-[3px] rounded-tl-[10px]", "right-0 top-0 border-r-[3px] border-t-[3px] rounded-tr-[10px]", "bottom-0 left-0 border-b-[3px] border-l-[3px] rounded-bl-[10px]", "bottom-0 right-0 border-b-[3px] border-r-[3px] rounded-br-[10px]"].map((c) => (
              <span key={c} className={cn("absolute size-9 border-white", c)} />
            ))}
            <span className="absolute inset-x-3 top-1/2 h-0.5 bg-[#F2B33D] motion-safe:animate-pulse" />
          </div>
        </div>
      )}
      <p className="absolute inset-x-0 bottom-4 px-6 text-center text-sm text-white/90">
        {state === "starting" ? "Starting the camera…" : state === "blocked" ? "Camera blocked. Allow camera access in the browser settings, or type the code below." : "Point at the QR on the card"}
      </p>
    </div>
  );
}
