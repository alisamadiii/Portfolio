"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, FileText, RotateCcw } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { defaultHeading } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Toggle } from "@/components/ai-chat/toggle";
import { CopyBlock } from "@/components/agency/install-snippet";
import { Button, ButtonAnchor } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { API_URL } from "./shared";

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Copied."));

/** Where customers sign up (link, QR, poster, website form) and the staff scanner link. */
export function ShareTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const links = useQuery(trpc.loyalty.links.get.queryOptions({ projectId }));
  const settings = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [domains, setDomains] = useState<string | null>(null);
  const [posterBusy, setPosterBusy] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: trpc.loyalty.pathKey() });
  const reset = useMutation(
    trpc.loyalty.links.resetScanner.mutationOptions({
      onSuccess: async () => {
        toast.success("New scanner link made. The old one stopped working.");
        await invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't reset the link.")),
    })
  );
  const setEnabled = useMutation(
    trpc.loyalty.settings.setEnabled.mutationOptions({ onSuccess: () => void invalidate(), onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")) })
  );
  const saveDomains = useMutation(
    trpc.loyalty.settings.setAllowedDomains.mutationOptions({
      onSuccess: async () => {
        toast.success("Saved.");
        setDomains(null);
        await invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save the domains.")),
    })
  );

  if (links.isPending || settings.isPending) return <Skeleton className="h-[420px] rounded-card" />;
  if (links.isError || settings.isError) return <p className="text-sm text-dim">{handleCmsError(links.error ?? settings.error, "Couldn't load the links.")}</p>;
  const { joinUrl, scannerUrl } = links.data;
  const s = settings.data;
  const notPublished = !s.publishedAt;

  const downloadPng = () => {
    const canvas = qrRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "loyalty-qr.png";
    a.click();
  };

  const downloadPoster = async () => {
    const canvas = qrRef.current;
    if (!canvas) return;
    setPosterBusy(true);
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
        logoUrl: s.preview.logoUrl && /\.(png|jpe?g)(\?|$)/i.test(s.preview.logoUrl) ? s.preview.logoUrl : null,
        url: joinUrl.replace(/^https?:\/\//, ""),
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
      setPosterBusy(false);
    }
  };

  const inline = `<div data-ah-loyalty></div>\n<script src="${API_URL}/loyalty-widget.js" data-key="${projectId}" defer></script>`;
  const button = `<div data-ah-loyalty></div>\n<script src="${API_URL}/loyalty-widget.js" data-key="${projectId}" data-mode="button" defer></script>`;
  const domainText = domains ?? s.allowedDomains.join(", ");

  return (
    <div className="flex flex-col gap-4">
      {notPublished && (
        <Card soft className="px-6 py-4 text-sm">
          Publish the card first (Card tab, top right). Until then customers see the default design.
        </Card>
      )}

      <Card className="flex items-center justify-between gap-4 px-6 py-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Card is on</span>
          <span className="text-[13px] text-dim">Off pauses new sign-ups and the scanner. Cards already in Wallet keep showing.</span>
        </div>
        <Toggle checked={s.enabled} onChange={(enabled) => setEnabled.mutate({ projectId, enabled })} label="Card is on" disabled={!s.canEdit} />
      </Card>

      <Card>
        <CardHeader title="At the counter" divided />
        <div className="flex flex-wrap items-start gap-6 px-6 py-5">
          <div className="rounded-[10px] border border-line bg-white p-3">
            <QRCodeCanvas ref={qrRef} value={joinUrl} size={168} marginSize={1} />
          </div>
          <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-3">
            <p className="text-sm text-dim">Customers scan this and land on your sign-up page. Print the poster for the counter, or post the QR on Instagram.</p>
            <div className="flex min-w-0 items-center gap-2">
              <Input readOnly value={joinUrl} className="min-w-0 flex-1 text-[13px]" onFocus={(e) => e.target.select()} />
              <Button size="md" icon={<Copy className="size-4" />} onClick={() => void copy(joinUrl)}>
                Copy
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={<FileText className="size-4" />} disabled={posterBusy} onClick={() => void downloadPoster()}>
                {posterBusy ? "Making poster…" : "Download poster (PDF)"}
              </Button>
              <Button icon={<Download className="size-4" />} onClick={downloadPng}>
                QR code (PNG)
              </Button>
              <ButtonAnchor href={joinUrl} target="_blank" rel="noreferrer" icon={<ExternalLink className="size-4" />}>
                Open page
              </ButtonAnchor>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="On your website" divided />
        <div className="flex flex-col gap-4 px-6 py-5 text-sm">
          <p className="text-dim">
            <span className="font-medium text-ink">The form on a page.</span> Paste where the form should appear.
          </p>
          <CopyBlock code={inline} />
          <p className="text-dim">
            <span className="font-medium text-ink">Or a button</span> that opens the form in a window.
          </p>
          <CopyBlock code={button} />
          <Field
            label="Other websites"
            hint="The form works on your own website's domain. Add any other domains here, separated by commas."
            optional
          >
            <div className="flex gap-2">
              <Input value={domainText} onChange={(e) => setDomains(e.target.value)} placeholder="shop.example.com" disabled={!s.canEdit} />
              <Button
                disabled={domains === null || saveDomains.isPending || !s.canEdit}
                onClick={() => saveDomains.mutate({ projectId, domains: domainText.split(",").map((d) => d.trim()).filter(Boolean) })}
              >
                Save
              </Button>
            </div>
          </Field>
        </div>
      </Card>

      {scannerUrl && (
        <Card>
          <CardHeader title="Staff scanner" divided />
          <div className="flex flex-col gap-3 px-6 py-5">
            <p className="text-sm text-dim">
              Open this link on the counter phone or tablet and add it to the home screen. Staff point the camera at a customer&apos;s card and tap once to add a stamp. Anyone with the link can add stamps, so share it only with your team.
            </p>
            <div className="flex min-w-0 items-center gap-2">
              <Input readOnly value={scannerUrl} className="min-w-0 flex-1 text-[13px]" onFocus={(e) => e.target.select()} />
              <Button icon={<Copy className="size-4" />} onClick={() => void copy(scannerUrl)}>
                Copy
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonAnchor href={scannerUrl} target="_blank" rel="noreferrer" icon={<ExternalLink className="size-4" />}>
                Open scanner
              </ButtonAnchor>
              <Button variant="ghost" icon={<RotateCcw className="size-4" />} disabled={reset.isPending} onClick={() => setResetOpen(true)}>
                Reset link
              </Button>
            </div>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset the scanner link?"
        description="The current link stops working on every phone right away. Share the new link with your team."
        confirmLabel="Reset link"
        danger
        onConfirm={() => reset.mutate({ projectId })}
      />
    </div>
  );
}
