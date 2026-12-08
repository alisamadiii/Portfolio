"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Copy, Download, Globe, Lock, Mail, ScanLine } from "lucide-react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { onAccent, rewardInSentence } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button, ButtonAnchor, buttonClass } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { PosterButton } from "./poster-button";
import { API_URL, LogoTile, useInvalidateLoyalty } from "./shared";

const copy = (text: string, what = "Copied.") => navigator.clipboard.writeText(text).then(() => toast.success(what));

/** Share: the counter poster + sign-up link, the website code, and the staff scanner link. */
export function ShareTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const invalidate = useInvalidateLoyalty();
  const links = useQuery(trpc.loyalty.links.get.queryOptions({ projectId }));
  const settings = useQuery(trpc.loyalty.settings.get.queryOptions({ projectId }));
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [domains, setDomains] = useState<string | null>(null);
  const [embed, setEmbed] = useState<"inline" | "button">("inline");

  const reset = useMutation(
    trpc.loyalty.links.resetScanner.mutationOptions({
      onSuccess: async () => {
        toast.success("New scanner link made. The old one stopped working.");
        await invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't reset the link.")),
    })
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

  if (links.isPending || settings.isPending) return <Skeleton className="m-7 h-[420px] rounded-card" />;
  if (links.isError || settings.isError) return <p className="p-7 text-sm text-dim">{handleCmsError(links.error ?? settings.error, "Couldn't load the links.")}</p>;
  const { joinUrl, scannerUrl } = links.data;
  const s = settings.data;
  const d = s.published;
  const shortLink = joinUrl.replace(/^https?:\/\//, "");
  const site = s.websiteUrl?.replace(/^https?:\/\//, "").replace(/\/$/, "") ?? null;

  const downloadPng = () => {
    const canvas = qrRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "loyalty-qr.png";
    a.click();
  };

  const snippet =
    embed === "inline"
      ? `<div data-ah-loyalty></div>\n<script src="${API_URL}/loyalty-widget.js" data-key="${projectId}" defer></script>`
      : `<div data-ah-loyalty></div>\n<script src="${API_URL}/loyalty-widget.js" data-key="${projectId}" data-mode="button" defer></script>`;
  const mailto = `mailto:?subject=${encodeURIComponent(`Add our loyalty card sign-up to the website`)}&body=${encodeURIComponent(
    `Hi,\n\nPlease paste this where the loyalty card sign-up form should appear on ${site ?? "our website"}:\n\n${snippet}\n\nThanks!`
  )}`;
  const domainText = domains ?? s.allowedDomains.join(", ");
  const fg = onAccent(d.cardColor);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-5 px-4 py-6 sm:px-7">
        {!s.publishedAt && (
          <Card soft className="px-6 py-4 text-sm">
            Publish the card first (Design tab). Until then customers see the default design.
          </Card>
        )}

        {/* At the counter */}
        <Card className="flex flex-wrap items-center gap-8 p-6">
          <div className="mx-auto flex w-[220px] shrink-0 flex-col items-center gap-3 rounded-[8px] px-5 py-5 text-center shadow-[0_8px_24px_rgba(34,31,28,0.12)]" style={{ backgroundColor: d.cardColor, color: fg }}>
            <LogoTile logoUrl={s.logoUrl} name={d.cardName || s.businessName || "Logo"} size={30} />
            <span className="text-[16px] font-semibold leading-tight">
              Collect {d.stampsRequired} stamps, get {rewardInSentence(d.rewardText)}
            </span>
            <span className="rounded-[8px] bg-white p-2">
              <QRCodeSVG value={joinUrl} size={104} marginSize={0} />
            </span>
            <span className="rounded-[4px] px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: d.accent, color: onAccent(d.accent) }}>
              Scan to join
            </span>
            <span className="text-[10px] opacity-80">Your card lives in Apple Wallet</span>
          </div>
          <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4">
            <div className="flex flex-col items-start gap-2">
              <span className="rounded bg-coral-soft px-2 py-0.5 text-xs font-medium text-coral-deep">Start here</span>
              <h2 className="text-[20px] font-semibold">At the counter</h2>
              <p className="max-w-[560px] text-sm text-ink-3">
                Print the poster and put it by the register. Customers scan it, fill in their name and email, and the card lands in Apple Wallet.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <PosterButton />
              <Button icon={<Download className="size-4" />} onClick={downloadPng}>
                QR code (PNG)
              </Button>
              <ButtonAnchor href={joinUrl} target="_blank" rel="noreferrer" icon={<ArrowUpRight className="size-4" />}>
                Open sign-up page
              </ButtonAnchor>
            </div>
            <Field label="Sign-up link" hint="Post it on Instagram, in your bio, or in a text to customers.">
              <span className="flex min-w-0 gap-2">
                <Input readOnly value={shortLink} className="min-w-0 flex-1" onFocus={(e) => e.target.select()} />
                <Button icon={<Copy className="size-4" />} onClick={() => void copy(joinUrl, "Link copied.")}>
                  Copy
                </Button>
              </span>
            </Field>
            <QRCodeCanvas ref={qrRef} value={joinUrl} size={1024} marginSize={2} className="hidden" aria-hidden />
          </div>
        </Card>

        <div className="grid gap-5 xl:grid-cols-2">
          {/* On your website */}
          <Card className="flex min-w-0 flex-col gap-4 p-6">
            <CardTitleRow icon={<Globe className="size-[18px]" strokeWidth={1.8} />} title="On your website" text={site ? `Show the sign-up form on ${site}.` : "Show the sign-up form on your website."} />
            <div className="self-start">
              <SegmentedTabs
                label="How it shows"
                value={embed}
                onChange={(id) => setEmbed(id as "inline" | "button")}
                items={[
                  { id: "inline", label: "Form on the page" },
                  { id: "button", label: "A button that opens it" },
                ]}
              />
            </div>
            <div className="relative rounded-[10px] bg-[#221F1C] p-4 pr-12">
              <pre className="whitespace-pre-wrap break-all font-mono text-[12.5px] leading-relaxed text-[#EDE9E3]">{snippet}</pre>
              <button type="button" aria-label="Copy code" onClick={() => void copy(snippet, "Code copied.")} className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-control border border-white/20 text-white/80 hover:bg-white/10">
                <Copy className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a href={mailto} className={buttonClass("outline", "md")}>
                <Mail className="size-4" /> Send to my developer
              </a>
              <span className="text-[13px] text-dim">Opens your email with the code ready to send.</span>
            </div>
            <div className="border-t border-line pt-4">
              <Field label="Other websites" hint="The form works on your own domain. Add others, separated by commas." optional>
                <span className="flex gap-2">
                  <Input value={domainText} onChange={(e) => setDomains(e.target.value)} placeholder="shop.example.com" disabled={!s.canEdit} />
                  <Button
                    disabled={domains === null || saveDomains.isPending || !s.canEdit}
                    onClick={() => saveDomains.mutate({ projectId, domains: domainText.split(",").map((x) => x.trim()).filter(Boolean) })}
                  >
                    Save
                  </Button>
                </span>
              </Field>
            </div>
          </Card>

          {/* Staff scanner */}
          {scannerUrl ? (
            <Card className="flex min-w-0 flex-col gap-4 p-6">
              <CardTitleRow icon={<ScanLine className="size-[18px]" strokeWidth={1.8} />} title="Staff scanner" text="Adds stamps. Works on any phone or tablet, no app." />
              <div className="flex flex-wrap items-center gap-6">
                <span className="rounded-card border border-line bg-white p-3">
                  <QRCodeSVG value={scannerUrl} size={128} marginSize={0} />
                </span>
                <ol className="flex min-w-0 flex-[1_1_220px] list-decimal flex-col gap-2 pl-5 text-sm text-ink-3">
                  <li>Scan this with the counter phone.</li>
                  <li>
                    Tap <b className="text-ink">Share → Add to Home Screen</b>.
                  </li>
                  <li>
                    Point it at a customer&apos;s card and tap <b className="text-ink">Add a stamp</b>.
                  </li>
                </ol>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => void copy(scannerUrl, "Scanner link copied.")}>
                  Copy link
                </Button>
                <ButtonAnchor size="sm" href={scannerUrl} target="_blank" rel="noreferrer" icon={<ArrowUpRight className="size-3.5" />}>
                  Open scanner
                </ButtonAnchor>
              </div>
              <p className="flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-[13px] text-warning-text">
                <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  Anyone with this link can add stamps. If it leaks, make a new one:{" "}
                  <button type="button" className="font-semibold underline" disabled={reset.isPending} onClick={() => setResetOpen(true)}>
                    Reset link
                  </button>
                </span>
              </p>
            </Card>
          ) : (
            <Card soft className="p-6 text-sm text-dim">
              Only full-access members see the staff scanner link.
            </Card>
          )}
        </div>
      </div>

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

function CardTitleRow({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-coral-soft text-coral-deep">{icon}</span>
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-[13px] text-dim">{text}</p>
      </div>
    </div>
  );
}
