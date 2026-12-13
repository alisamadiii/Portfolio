"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Globe, Upload } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { CARD_IMAGE_MAX_BYTES } from "@workspace/trpc/lib/loyalty/shared";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { SiteImageDialog } from "./site-image-dialog";

/**
 * Cover photo (Photo style) or poster artwork (Poster style): a thumbnail,
 * Upload / Replace and "Pick from your website". The server crops the photo
 * to the card and puts it on the draft.
 */
export function CardImageField({
  kind,
  label,
  note,
  hint,
  url,
  hasSite,
  onSet,
}: {
  kind: "cover" | "poster";
  label: string;
  note: string;
  hint: string;
  url: string | null;
  /** The project has a website to pick photos from. */
  hasSite: boolean;
  onSet: (image: { key: string; url: string }) => void;
}) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [dialog, setDialog] = useState(false);
  const [uploading, setUploading] = useState(false);
  const presign = useMutation(trpc.loyalty.settings.presignImage.mutationOptions());
  const set = useMutation(trpc.loyalty.settings.setCardImage.mutationOptions());
  const tall = kind === "poster";

  const upload = async (file: File) => {
    if (file.size > CARD_IMAGE_MAX_BYTES) return void toast.error("That photo is over 10 MB. Use a smaller file.");
    setUploading(true);
    try {
      const signed = await presign.mutateAsync({ projectId, filename: file.name, contentType: file.type, contentLength: file.size });
      // Presigned R2 URL: plain fetch, no auth header (S3 rejects it).
      const put = await fetch(signed.uploadUrl, { method: "PUT", headers: signed.headers, body: file });
      if (!put.ok) throw new Error("Upload failed.");
      onSet(await set.mutateAsync({ projectId, kind, key: signed.key }));
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't upload the photo."));
    } finally {
      setUploading(false);
    }
  };

  const pick = (picked: string) =>
    set.mutate(
      { projectId, kind, url: picked },
      {
        onSuccess: (image) => {
          onSet(image);
          setDialog(false);
        },
        onError: (e) => toast.error(handleCmsError(e, "Couldn't use that photo.")),
      }
    );

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm">
        <span className="font-semibold">{label}</span>
        <span className="text-dim"> · {note}</span>
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("hub-light shrink-0 overflow-hidden rounded-[6px] border border-line bg-subtle", tall ? "h-14 w-[38px]" : "h-[42px] w-[110px]")}>
          {url && (
            // eslint-disable-next-line @next/next/no-img-element -- R2 card image
            <img src={url} alt="" className="size-full object-cover" />
          )}
        </span>
        <label className={cn("inline-flex h-8 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-[13px] font-medium hover:bg-canvas", uploading && "pointer-events-none opacity-50")}>
          <Upload className="size-3.5" /> {uploading ? "Uploading…" : url ? "Replace" : "Upload"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
        </label>
        {hasSite && (
          <Button size="sm" icon={<Globe className="size-3.5" />} onClick={() => setDialog(true)}>
            Pick from your website
          </Button>
        )}
      </div>
      <span className="text-[13px] text-dim">{hint}</span>
      {hasSite && <SiteImageDialog open={dialog} onOpenChange={setDialog} tall={tall} busy={set.isPending && dialog} onPick={pick} />}
    </div>
  );
}
