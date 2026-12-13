"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { CARD_IMAGE_MIN_WIDTH } from "@workspace/trpc/lib/loyalty/shared";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/**
 * "Pick from your website": the photos found on the project's site. Photos
 * narrower than the card needs (or that don't load) drop out of the grid.
 */
export function SiteImageDialog({
  open,
  onOpenChange,
  tall,
  busy,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Poster artwork: tall tiles instead of wide ones. */
  tall?: boolean;
  /** The picked photo is being cropped and saved. */
  busy: boolean;
  onPick: (url: string) => void;
}) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const q = useQuery({ ...trpc.loyalty.settings.siteImages.queryOptions({ projectId }), enabled: open, staleTime: 5 * 60_000 });
  const [hidden, setHidden] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const hide = (url: string) => setHidden((h) => (h.includes(url) ? h : [...h, url]));
  const images = (q.data?.images ?? []).filter((url) => !hidden.includes(url));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="md:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pick from your website</DialogTitle>
          <DialogDescription>{tall ? "Pick a photo with no text on it. We crop it to the card." : "Pick a wide photo. We crop it to the card and darken it so the stamps stay readable."}</DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <p className="py-10 text-center text-[13px] text-dim">Looking through your website…</p>
        ) : q.isError ? (
          <p className="py-10 text-center text-[13px] text-danger">{handleCmsError(q.error, "Couldn't read your website.")}</p>
        ) : images.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-dim">No photos big enough on your website. Upload one instead.</p>
        ) : (
          <div className="max-h-[60dvh] overflow-y-auto">
            <div className={cn("grid gap-2", tall ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3")}>
              {images.map((url) => (
                <button
                  key={url}
                  type="button"
                  disabled={busy}
                  aria-label="Use this photo"
                  onClick={() => {
                    setPicked(url);
                    onPick(url);
                  }}
                  className={cn(
                    "relative block overflow-hidden rounded-[8px] border border-line bg-canvas hover:border-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:pointer-events-none",
                    busy && picked !== url && "opacity-50"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- photos on the client's own site */}
                  <img
                    src={url}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={cn("block w-full object-cover", tall ? "aspect-[1035/1515]" : "aspect-[375/144]")}
                    onLoad={(e) => e.currentTarget.naturalWidth < CARD_IMAGE_MIN_WIDTH && hide(url)}
                    onError={() => hide(url)}
                  />
                  {busy && picked === url && <span className="absolute inset-0 flex items-center justify-center bg-surface/80 text-[13px] font-medium">Saving…</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
