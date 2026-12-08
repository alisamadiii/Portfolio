"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, Gift, Plus, Undo2 } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { Input } from "@/components/ds/ui/field";

type View = RouterOutputs["loyalty"]["scan"]["lookup"];

/**
 * /s/<token>: the counter scanner. The camera reads the code on a customer's
 * card (Wallet pass or web card), then one tap adds a stamp or gives the
 * reward. Undo for 30 seconds. Manual code entry when the camera can't read.
 */
export function ScannerPage({ token }: { token: string }) {
  const trpc = useTRPC();
  const open = useQuery(trpc.loyalty.scan.open.queryOptions({ staffToken: token }, { retry: false }));
  const [member, setMember] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  const lookup = useMutation(
    trpc.loyalty.scan.lookup.mutationOptions({
      onSuccess: (v) => {
        setMember(v);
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
        setFlash(vars.action === "stamp" ? (v.full ? "Stamp added. The card is full!" : "Stamp added") : vars.action === "redeem" ? "Reward given" : "Undone");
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

  if (open.isPending) {
    return (
      <main className="min-h-dvh bg-canvas p-4">
        <Skeleton className="mx-auto h-[480px] max-w-[440px] rounded-card" />
      </main>
    );
  }
  if (open.isError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <p className="max-w-[360px] text-center text-sm text-dim">{open.error.message}</p>
      </main>
    );
  }

  const busy = act.isPending;
  return (
    <main className="min-h-dvh bg-canvas px-4 py-5">
      <div className="mx-auto flex w-full max-w-[440px] flex-col gap-4">
        <header className="flex flex-col gap-0.5">
          <h1 className="text-lg font-semibold">{open.data.businessName ?? "Stamp scanner"}</h1>
          <span className="text-[13px] text-dim">
            {open.data.required} stamps = {open.data.rewardText}
          </span>
        </header>

        {member ? (
          <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold">{member.name}</p>
                <p className="text-[13px] text-dim">
                  {member.rewardsRedeemed} {member.rewardsRedeemed === 1 ? "reward" : "rewards"} used
                </p>
              </div>
              <p className="text-right">
                <span className="block text-[28px] font-semibold leading-none">
                  {Math.min(member.stamps, member.required)}/{member.required}
                </span>
                <span className="text-[13px] text-dim">stamps</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: member.required }, (_, i) => (
                <span key={i} className={cn("size-6 rounded-full", i < member.stamps ? "bg-coral" : "border-2 border-dashed border-line-strong")} />
              ))}
            </div>
            {flash && <p className="rounded-[8px] bg-coral-soft px-3 py-2 text-center text-sm font-medium text-ink">{flash}</p>}
            {error && <p className="text-center text-sm text-danger">{error}</p>}
            {member.full ? (
              <Button variant="primary" className="h-14 text-base" icon={<Gift className="size-5" />} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "redeem" })}>
                Give reward: {member.rewardText}
              </Button>
            ) : (
              <Button variant="primary" className="h-14 text-base" icon={<Plus className="size-5" />} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "stamp" })}>
                Add a stamp
              </Button>
            )}
            <div className="flex gap-2">
              {member.undoable && (
                <Button className="flex-1" icon={<Undo2 className="size-4" />} disabled={busy} onClick={() => act.mutate({ staffToken: token, memberId: member.id, action: "undo" })}>
                  Undo {member.undoable.type === "stamp" ? "stamp" : "reward"}
                </Button>
              )}
              <Button
                variant="dark"
                className="flex-1"
                icon={<Camera className="size-4" />}
                onClick={() => {
                  setMember(null);
                  setFlash(null);
                  setError(null);
                }}
              >
                Scan next
              </Button>
            </div>
          </section>
        ) : (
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
              <Input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="Or type the code under the QR" autoCapitalize="characters" maxLength={20} />
              <Button type="submit" disabled={!manual.trim() || lookup.isPending}>
                Find
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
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
        { preferredCamera: "environment", highlightScanRegion: true, highlightCodeOutline: true, maxScansPerSecond: 8 }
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
    <div className={cn("relative overflow-hidden rounded-card border border-line bg-ink", paused && "opacity-70")}>
      <video ref={video} className="aspect-square w-full object-cover" muted playsInline />
      {state !== "on" && (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/80">
          {state === "starting" ? "Starting the camera…" : "Camera blocked. Allow camera access in the browser settings, or type the code below."}
        </p>
      )}
    </div>
  );
}
