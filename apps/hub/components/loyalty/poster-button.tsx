"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { defaultHeading } from "@workspace/trpc/lib/loyalty/shared";

import { Button, type ButtonSize, type ButtonVariant } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

/** "Download poster (PDF)": the counter poster with the sign-up QR (Share tab, Members empty state). */
export function PosterButton({ label = "Download poster (PDF)", variant = "primary", size = "md" }: { label?: string; variant?: ButtonVariant; size?: ButtonSize }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const settings = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const links = useQuery(trpc.loyalty.links.get.queryOptions({ projectId }));
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    const canvas = qrRef.current;
    const s = settings.data;
    if (!canvas || !s || !links.data) return;
    setBusy(true);
    try {
      const [{ pdf }, { LoyaltyPoster }] = await Promise.all([import("@react-pdf/renderer"), import("./poster")]);
      const props = {
        businessName: s.businessName ?? "Our shop",
        heading: s.published.heading.trim() || defaultHeading(s.businessName),
        reward: s.published.rewardText,
        stamps: s.published.stampsRequired,
        accent: s.published.accent,
        cardColor: s.published.cardColor,
        qrDataUrl: canvas.toDataURL("image/png"),
        logoUrl: s.logoUrl && /\.(png|jpe?g)(\?|$)/i.test(s.logoUrl) ? s.logoUrl : null,
        url: links.data.joinUrl.replace(/^https?:\/\//, ""),
        googleWallet: s.preview.googleWallet,
      };
      // A logo the PDF can't load (CORS, format) falls back to the name.
      const blob = await pdf(<LoyaltyPoster {...props} />)
        .toBlob()
        .catch(() => pdf(<LoyaltyPoster {...props} logoUrl={null} />).toBlob());
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "loyalty-poster.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't make the poster."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {links.data && <QRCodeCanvas ref={qrRef} value={links.data.joinUrl} size={512} marginSize={1} className="hidden" aria-hidden />}
      <Button variant={variant} size={size} icon={<Printer className="size-4" />} disabled={busy || !settings.data || !links.data} onClick={() => void download()}>
        {busy ? "Making poster…" : label}
      </Button>
    </>
  );
}
