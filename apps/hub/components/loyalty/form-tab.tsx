"use client";

import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { toast } from "sonner";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { COLOR_PRESETS } from "@workspace/trpc/lib/ai-chat/shared";
import { DEFAULT_LOYALTY_DESIGN, defaultHeading, defaultSubheading, onAccent, type LoyaltyFormConfig } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { AccentPicker } from "@/components/ai-chat/accent-picker";
import { Toggle } from "@/components/ai-chat/toggle";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { FormFrame } from "./form-frame";
import { useLoyaltyDesign } from "./shared";

/** The sign-up form's look and fields. The preview is the real embed script; Publish makes it live everywhere. */
export function FormTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const { q, design, update, saving } = useLoyaltyDesign();
  const presign = useMutation(trpc.loyalty.settings.presignLogo.mutationOptions());

  const preview = useMemo<LoyaltyFormConfig | null>(() => {
    if (!design || !q.data) return null;
    const businessName = q.data.businessName?.trim() || "Our shop";
    return {
      ...q.data.preview,
      logoUrl: design.logoKey ? (q.data.draft.logoKey === design.logoKey ? q.data.preview.logoUrl : null) : q.data.projectLogoUrl,
      accent: design.accent,
      theme: design.theme,
      heading: design.heading.trim() || defaultHeading(q.data.businessName),
      subheading: design.subheading.trim() || defaultSubheading(design, q.data.preview.googleWallet),
      buttonLabel: design.buttonLabel.trim() || DEFAULT_LOYALTY_DESIGN.buttonLabel,
      showPhone: design.showPhone,
      showBirthday: design.showBirthday,
      poweredBy: design.poweredBy,
      card: { name: design.cardName.trim() || businessName, color: design.cardColor, stampsRequired: design.stampsRequired, rewardText: design.rewardText, stampIcon: design.stampIcon },
    };
  }, [design, q.data]);

  if (q.isPending || !design) return <Skeleton className="h-[520px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load the form.")}</p>;
  const data = q.data;

  const uploadLogo = async (file: File) => {
    try {
      const signed = await presign.mutateAsync({ projectId, filename: file.name, contentType: file.type, contentLength: file.size });
      // Presigned R2 URL: plain fetch, no auth header (S3 rejects it).
      const put = await fetch(signed.uploadUrl, { method: "PUT", headers: signed.headers, body: file });
      if (!put.ok) throw new Error("Upload failed.");
      update({ logoKey: signed.key });
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: trpc.loyalty.settings.pathKey() }), 700);
    } catch (e) {
      toast.error(handleCmsError(e, "Couldn't upload the logo."));
    }
  };

  return (
    <div className="flex flex-wrap items-start gap-5">
      <fieldset disabled={!data.canEdit} className="flex min-w-0 flex-[999_1_420px] flex-col gap-4">
        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Brand</h2>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Button color</span>
            <span className="text-[13px] text-dim">The button and highlights. Filled stamps on the card use it too.</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((c) => (
                <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => update({ accent: c })} className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface transition-shadow", design.accent.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink")} style={{ backgroundColor: c }} />
              ))}
              <AccentPicker value={design.accent} onChange={(accent) => update({ accent })} logoUrl={preview?.logoUrl ?? null} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Theme</span>
            <div className="self-start">
              <SegmentedTabs items={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "auto", label: "Match visitor's device" }]} value={design.theme} onChange={(id) => update({ theme: id as LoyaltyDesign["theme"] })} label="Theme" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Logo</span>
            <span className="text-[13px] text-dim">On the form and the Wallet card. Without one, your business logo from Settings is used.</span>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <span className={cn("flex size-10 items-center justify-center overflow-hidden rounded-[10px] text-[15px] font-semibold", preview?.logoUrl && "border border-line bg-white p-[3px]")} style={preview?.logoUrl ? undefined : { backgroundColor: design.accent, color: onAccent(design.accent) }}>
                {preview?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small R2 logo preview
                  <img src={preview.logoUrl} alt="" className="size-full object-contain" />
                ) : (
                  (data.businessName ?? "Y")[0]?.toUpperCase()
                )}
              </span>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3.5 text-sm font-medium hover:bg-canvas">
                <Upload className="size-4" /> Upload logo
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadLogo(f); e.target.value = ""; }} />
              </label>
              {design.logoKey && (
                <Button variant="ghost" size="sm" onClick={() => update({ logoKey: null })}>
                  Use the business logo
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Words</h2>
          <Field label="Heading" optional>
            <Input value={design.heading} onChange={(e) => update({ heading: e.target.value })} placeholder={defaultHeading(data.businessName)} maxLength={80} />
          </Field>
          <Field label="Text under it" optional>
            <Textarea value={design.subheading} onChange={(e) => update({ subheading: e.target.value })} placeholder={defaultSubheading(design, data.preview.googleWallet)} maxLength={200} rows={2} />
          </Field>
          <Field label="Button">
            <Input value={design.buttonLabel} onChange={(e) => update({ buttonLabel: e.target.value })} placeholder={DEFAULT_LOYALTY_DESIGN.buttonLabel} maxLength={30} />
          </Field>
        </Card>

        <Card>
          <CardHeader title="Fields" divided />
          <Row title="Name and email" text="Always asked. Email is how a customer gets their card back on a new phone." />
          <Row title="Phone" text="Optional for the customer. Helps match them to an existing contact in Inbox." checked={design.showPhone} onChange={(v) => update({ showPhone: v })} />
          <Row title="Birthday" text="Optional for the customer. Saved on the member for birthday offers later." checked={design.showBirthday} onChange={(v) => update({ showBirthday: v })} />
          <Row title="Show “Powered by Ali Samadi Agency”" text="Small line under the form." checked={design.poweredBy} onChange={(v) => update({ poweredBy: v })} />
        </Card>
      </fieldset>

      <aside className="flex max-w-[420px] flex-[1_1_320px] flex-col gap-2 max-md:max-w-none md:sticky md:top-[76px] md:self-start">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-dim">Live preview</span>
          <span className="text-faint">{saving ? "Saving…" : data.pending ? "Unpublished changes" : "Up to date"}</span>
        </div>
        <div className="h-[min(680px,calc(100dvh-140px))] overflow-hidden rounded-card border border-line bg-canvas">
          <FormFrame config={preview} businessName={data.businessName} className="h-full w-full border-0" />
        </div>
      </aside>
    </div>
  );
}

function Row({ title, text, checked, onChange }: { title: string; text: string; checked?: boolean; onChange?: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-divider px-6 py-4 first-of-type:border-t-0">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[13px] text-dim">{text}</span>
      </div>
      {onChange ? <Toggle checked={!!checked} onChange={onChange} label={title} /> : <span className="text-[13px] text-faint">Always on</span>}
    </div>
  );
}
