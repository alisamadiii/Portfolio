"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { ArrowUpRight, Copy, Download, MapPin, QrCode, RefreshCw } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { cn } from "@workspace/ui/lib/utils";

import { Button, ButtonAnchor, buttonClass } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";

import { GoogleTabs, MODE_LABEL, PinTile, Stars, useInvalidateGoogle, type GoogleData } from "./shared";

/**
 * Top of both tabs: the business bar (name, rating, address, sync state,
 * reply mode) with Open on Maps · Review link · Sync now, then the tabs.
 */
export function GoogleFrame({ data, children }: { data: GoogleData; children: ReactNode }) {
  const listing = data.connection ?? data.apify;
  const name = data.connection?.name ?? data.projectName ?? "Google reviews";
  const lastSyncedAt = listing?.lastSyncedAt ?? null;
  const error = listing?.lastError ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface">
      <header className="shrink-0 border-b border-line px-4 pt-[18px] sm:px-7">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <PinTile>
            <MapPin className="size-5" strokeWidth={1.8} />
          </PinTile>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-[20px] font-semibold tracking-[-0.01em]">{name}</h1>
              {listing?.rating != null && (
                <span className="inline-flex items-center gap-1.5 text-sm">
                  <Stars rating={Math.round(listing.rating)} size="md" />
                  <span className="font-semibold">{listing.rating.toFixed(1)}</span>
                  {listing.total != null && <span className="text-dim">({listing.total})</span>}
                </span>
              )}
            </div>
            <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-dim">
              {data.connection?.address && <span>{data.connection.address} ·</span>}
              {error ? (
                <Link href="/google/settings" className="inline-flex items-center gap-1.5 text-danger hover:underline">
                  <span className="size-1.5 rounded-full bg-danger" aria-hidden />
                  Sync paused, reconnect
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-success-text">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden />
                  {lastSyncedAt
                    ? `Synced ${formatDistanceToNow(parseISO(lastSyncedAt), { addSuffix: true })}`
                    : "Bringing in your reviews…"}
                </span>
              )}
              {data.connection && <span>· AI replies: {MODE_LABEL[data.settings.mode]}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {listing?.mapsUri && (
              <ButtonAnchor
                size="sm"
                href={listing.mapsUri}
                target="_blank"
                rel="noreferrer"
                icon={<ArrowUpRight className="size-3.5" />}
              >
                Open on Maps
              </ButtonAnchor>
            )}
            {listing?.reviewLink && <ReviewLinkButton url={listing.reviewLink} name={name} />}
            <SyncNowButton />
          </div>
        </div>
        <div className="mt-3">
          <GoogleTabs />
        </div>
      </header>
      {children}
    </div>
  );
}

function SyncNowButton() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateGoogle();
  const sync = useMutation(
    trpc.google.syncNow.mutationOptions({
      onSuccess: ({ added }) => {
        toast.success(added ? `${added} new review${added === 1 ? "" : "s"}` : "You're up to date");
        void invalidate();
      },
      onError: (error) => toast.error(error.message),
    })
  );
  return (
    <Button size="sm" disabled={sync.isPending} onClick={() => sync.mutate({ projectId })}>
      <RefreshCw className={cn("size-3.5", sync.isPending && "animate-spin")} />
      Sync now
    </Button>
  );
}

/** The link customers use to leave a review: copy it or download a QR code. */
function ReviewLinkButton({ url, name }: { url: string; name: string }) {
  const qr = useRef<HTMLDivElement>(null);
  const download = () => {
    const canvas = qr.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-review-qr.png`;
    a.click();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Review link copied");
  };
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className={buttonClass("outline", "sm")} />}>
        <QrCode className="size-3.5" />
        Review link
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[300px] max-w-[calc(100vw-2rem)] gap-3 p-4">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-ink">Your review link</span>
          <span className="text-[13px] text-dim">Send it to happy customers, or print the QR code.</span>
        </div>
        <div ref={qr} className="flex justify-center rounded-inner border border-line bg-surface p-3">
          <QRCodeCanvas value={url} size={176} marginSize={1} />
        </div>
        <div className="truncate rounded-control bg-subtle px-2.5 py-2 text-[13px] text-ink-3" title={url}>
          {url}
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="flex-1" onClick={copy}>
            <Copy className="size-3.5" />
            Copy link
          </Button>
          <Button size="sm" className="flex-1" onClick={download}>
            <Download className="size-3.5" />
            QR code
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
