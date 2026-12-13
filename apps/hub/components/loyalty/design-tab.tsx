"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Eye, MapPin, Palette, Search, Upload, User, X } from "lucide-react";
import { toast } from "sonner";

import { LOYALTY_CARD_STYLES, LOYALTY_STAMP_ICONS, type LoyaltyCardStyle, type LoyaltyDesign, type LoyaltyLocation } from "@workspace/drizzle/schema";
import { useTRPC } from "@workspace/trpc/client";
import { HEX_RE } from "@workspace/trpc/lib/ai-chat/shared";
import {
  DEFAULT_LOYALTY_DESIGN,
  LOYALTY_DESIGN_KEYS,
  NEARBY_MAX,
  PHOTO_PASS_COLOR,
  STAMP_CHOICES,
  boldTint,
  defaultHeading,
  defaultNearbyText,
  defaultSubheading,
  onAccent,
  type LoyaltyFormConfig,
} from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { Toggle } from "@/components/ai-chat/toggle";
import { Button } from "@/components/ds/ui/button";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { CardImageField } from "./card-image-field";
import { FormFrame } from "./form-frame";
import { Avatar, LockScreenPreview, LogoTile, PhoneFrame, StampCard, StampIcon, useInvalidateLoyalty, useLoyaltyDesign, type CardImages } from "./shared";

const CARD_COLORS = ["#221F1C", "#1F4D3A", "#3D5A73", "#5A3A2E", "#7A4A6B", "#FFFFFF"] as const;
const STAMP_COLORS = ["#F2B33D", "#FC8464", "#2563EB", "#16A34A", "#7C3AED", "#E11D48"] as const;

type View = "wallet" | "signup" | "lock" | "scanner";
const VIEWS: { id: View; label: string; short: string }[] = [
  { id: "wallet", label: "Wallet card", short: "Card" },
  { id: "signup", label: "Sign-up page", short: "Sign-up" },
  { id: "lock", label: "Lock screen", short: "Lock" },
  { id: "scanner", label: "Scanner", short: "Scanner" },
];

const CARD_STYLES: Record<LoyaltyCardStyle, { label: string; text: string }> = {
  clean: { label: "Clean", text: "Solid color and stamps" },
  photo: { label: "Photo + stamps", text: "Your photo behind the stamps" },
  bold: { label: "Bold", text: "Big number and a progress bar" },
  poster: { label: "Poster", text: "Artwork fills the whole card" },
};

const SECTIONS = [
  { id: "card", label: "Card", icon: CreditCard },
  { id: "colors", label: "Colors", icon: Palette },
  { id: "signup", label: "Sign-up page", icon: User },
  { id: "near", label: "Near your shop", icon: MapPin },
] as const;

/**
 * Design: one settings column (card, colors, sign-up page, near your shop)
 * and one phone preview that switches Wallet card · Sign-up page · Lock
 * screen · Scanner. Every edit is a draft until Publish.
 */
export function DesignTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const invalidate = useInvalidateLoyalty();
  const { q, design, update, reset, saving } = useLoyaltyDesign();
  const [view, setView] = useState<View>("wallet");
  const [sheet, setSheet] = useState(false);
  /** Card images set in this visit (key → URL), shown before the next refetch. */
  const [fresh, setFresh] = useState<Record<string, string>>({});

  const publish = useMutation(
    trpc.loyalty.settings.publish.mutationOptions({
      onSuccess: async (published) => {
        toast.success("Published. Cards in Wallet update in a minute.");
        reset(published);
        await invalidate();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't publish.")),
    })
  );
  const discard = useMutation(
    trpc.loyalty.settings.discardDraft.mutationOptions({
      onSuccess: async () => {
        if (q.data) reset({ ...DEFAULT_LOYALTY_DESIGN, ...q.data.published });
        await queryClient.invalidateQueries({ queryKey: trpc.loyalty.settings.pathKey() });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't discard.")),
    })
  );

  const logoUrl = design && q.data ? (design.logoKey ? (q.data.draft.logoKey === design.logoKey ? q.data.preview.logoUrl : null) : q.data.projectLogoUrl) : null;

  const imageUrl = (key: string | null, draftKey: "coverKey" | "posterKey", draftUrl: "coverUrl" | "posterUrl") =>
    key && q.data ? (fresh[key] ?? (q.data.draft[draftKey] === key ? q.data[draftUrl] : null)) : null;
  const coverUrl = imageUrl(design?.coverKey ?? null, "coverKey", "coverUrl");
  const posterUrl = imageUrl(design?.posterKey ?? null, "posterKey", "posterUrl");

  const formPreview = useMemo<LoyaltyFormConfig | null>(() => {
    if (!design || !q.data) return null;
    const businessName = q.data.businessName?.trim() || "Our shop";
    return {
      ...q.data.preview,
      logoUrl,
      accent: design.accent,
      theme: design.theme,
      heading: design.heading.trim() || defaultHeading(q.data.businessName),
      subheading: design.subheading.trim() || defaultSubheading(design, q.data.preview.googleWallet),
      buttonLabel: design.buttonLabel.trim() || DEFAULT_LOYALTY_DESIGN.buttonLabel,
      showPhone: design.showPhone,
      showBirthday: design.showBirthday,
      card: {
        name: design.cardName.trim() || businessName,
        color: design.cardColor,
        stampsRequired: design.stampsRequired,
        rewardText: design.rewardText,
        stampIcon: design.stampIcon,
        style: design.cardStyle,
        coverUrl,
        posterUrl,
      },
    };
  }, [design, q.data, logoUrl, coverUrl, posterUrl]);

  if (q.isPending || !design) return <Skeleton className="m-7 h-[520px] rounded-card" />;
  if (q.isError) return <p className="p-7 text-sm text-dim">{handleCmsError(q.error, "Couldn't load the design.")}</p>;
  const data = q.data;
  const published = { ...DEFAULT_LOYALTY_DESIGN, ...data.published };
  const changes = LOYALTY_DESIGN_KEYS.filter((k) => JSON.stringify(design[k]) !== JSON.stringify(published[k])).length;
  const neverPublished = !data.publishedAt;
  const images: CardImages = { coverUrl, posterUrl };
  const setImage = (key: "coverKey" | "posterKey") => (image: { key: string; url: string }) => {
    setFresh((f) => ({ ...f, [image.key]: image.url }));
    update({ [key]: image.key });
  };

  const preview = (
    <Preview
      view={view}
      setView={setView}
      design={design}
      businessName={data.businessName}
      logoUrl={logoUrl}
      images={images}
      form={formPreview}
      publishBar={
        <PublishBar
          changes={neverPublished ? Math.max(changes, 1) : changes}
          saving={saving}
          canEdit={data.canEdit}
          busy={publish.isPending || discard.isPending}
          blocked={design.cardStyle === "poster" && !design.posterKey ? "Add poster artwork to publish the Poster style" : undefined}
          onPublish={() => publish.mutate({ projectId })}
          onDiscard={neverPublished ? undefined : () => discard.mutate({ projectId })}
        />
      }
    />
  );

  return (
    <div className="flex min-h-0 flex-1">
      <section className="min-h-0 w-full overflow-y-auto border-line bg-surface lg:w-[clamp(440px,40vw,560px)] lg:shrink-0 lg:border-r">
        <nav aria-label="Design sections" className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-line bg-surface px-4 py-3 [scrollbar-width:none] sm:px-7">
          {SECTIONS.map((sct) => (
            <a key={sct.id} href={`#loyalty-${sct.id}`} className="flex h-8 shrink-0 items-center gap-1.5 rounded-control bg-subtle px-3 text-[13px] text-ink-3 hover:text-ink">
              <sct.icon className="size-3.5" aria-hidden />
              {sct.label}
            </a>
          ))}
        </nav>
        <fieldset disabled={!data.canEdit} className="flex flex-col pb-24 lg:pb-10">
          <CardSection
            design={design}
            update={update}
            businessName={data.businessName}
            logoUrl={logoUrl}
            hasOwnLogo={!!design.logoKey}
            images={images}
            hasSite={!!data.websiteUrl}
            onCover={setImage("coverKey")}
            onPoster={setImage("posterKey")}
          />
          <ColorsSection design={design} update={update} />
          <SignupSection design={design} update={update} businessName={data.businessName} googleWallet={data.preview.googleWallet} />
          <NearSection design={design} update={update} businessName={data.businessName} limits={data.limits} />
        </fieldset>
      </section>

      <section className="hidden min-h-0 flex-1 overflow-y-auto bg-subtle lg:block">
        <div className="flex flex-col items-center gap-5 px-6 py-6">{preview}</div>
      </section>

      {/* Phone / tablet: the preview opens as a bottom sheet. */}
      <div className="lg:hidden">
        {!sheet && (
          <Button variant="dark" icon={<Eye className="size-4" />} className="fixed bottom-5 right-5 z-30 shadow-lg" onClick={() => setSheet(true)}>
            Preview{changes > 0 ? ` · ${changes}` : ""}
          </Button>
        )}
        {sheet && (
          <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/35" onClick={() => setSheet(false)}>
            <div className="flex max-h-[88dvh] flex-col items-center gap-4 overflow-y-auto rounded-t-[18px] bg-subtle px-4 pb-6 pt-3" onClick={(e) => e.stopPropagation()}>
              <button type="button" aria-label="Close preview" onClick={() => setSheet(false)} className="h-1.5 w-10 shrink-0 rounded-full bg-line-strong" />
              {preview}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Preview ────────────────────────────────────────────────────

function Preview({
  view,
  setView,
  design,
  businessName,
  logoUrl,
  images,
  form,
  publishBar,
}: {
  view: View;
  setView: (v: View) => void;
  design: LoyaltyDesign;
  businessName: string | null;
  logoUrl: string | null;
  images: CardImages;
  form: LoyaltyFormConfig | null;
  publishBar: ReactNode;
}) {
  return (
    <>
      <SegmentedTabs label="Preview" value={view} onChange={(id) => setView(id as View)} items={VIEWS.map((v) => ({ id: v.id, label: v.label }))} />
      <PhoneFrame className="max-[380px]:w-[300px]">
        {view === "wallet" && (
          <div className="flex h-full flex-col gap-3 px-4 pt-12">
            <div className="flex items-center justify-between">
              <span className="text-[17px] font-semibold">Wallet</span>
              <span className="text-[15px] text-[#007AFF]">Done</span>
            </div>
            <StampCard design={design} businessName={businessName} logoUrl={logoUrl} images={images} stamps={3} memberName="Jordan Lee" code="QY9LSJQ9RF" />
            {design.cardStyle === "poster" && <p className="text-[12px] text-[#6B6460]">On iOS 26 or older, this card shows the Photo style.</p>}
          </div>
        )}
        {view === "signup" && <FormFrame page config={form} businessName={businessName} className="h-full w-full border-0 bg-white pt-9" />}
        {view === "lock" && (
          <div className="h-full">
            <LockScreenPreview businessName={businessName} logoUrl={logoUrl} text={design.nearbyText.trim() || defaultNearbyText(businessName)} />
            <p className="px-5 pt-4 text-center text-[12px] text-dim">Shows when a member is near a saved location (Pro and Business).</p>
          </div>
        )}
        {view === "scanner" && <ScannerMock design={design} businessName={businessName} logoUrl={logoUrl} images={images} />}
      </PhoneFrame>
      {publishBar}
    </>
  );
}

function ScannerMock({ design, businessName, logoUrl, images }: { design: LoyaltyDesign; businessName: string | null; logoUrl: string | null; images: CardImages }) {
  const stamps = Math.max(0, design.stampsRequired - 1);
  return (
    <div className="flex h-full flex-col gap-4 bg-white px-4 pb-6 pt-12">
      <span className="text-[13px] font-medium text-success-text">✓ Card found</span>
      <div className="flex items-center gap-3">
        <Avatar name="Maria Lopez" size={40} />
        <span className="flex flex-col">
          <span className="text-[18px] font-semibold">Maria Lopez</span>
          <span className="text-[12px] text-dim">Last visit 1 day ago</span>
        </span>
      </div>
      <StampCard design={design} businessName={businessName} logoUrl={logoUrl} images={images} stamps={stamps} />
      <span
        className="mt-auto flex h-[60px] items-center justify-center rounded-[10px] text-[17px] font-semibold"
        style={{ backgroundColor: design.accent, color: onAccent(design.accent) }}
      >
        + Add a stamp
      </span>
      <span className="text-center text-[13px] text-dim underline">Not Maria? Scan again</span>
    </div>
  );
}

function PublishBar({
  changes,
  saving,
  canEdit,
  busy,
  blocked,
  onPublish,
  onDiscard,
}: {
  changes: number;
  saving: boolean;
  canEdit: boolean;
  busy: boolean;
  /** Why Publish is off (Poster style without artwork). */
  blocked?: string;
  onPublish: () => void;
  onDiscard?: () => void;
}) {
  return (
    <div className="flex w-full max-w-[520px] flex-col gap-2">
      <div className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3">
        <span className={cn("size-2 shrink-0 rounded-full", changes || blocked ? "bg-warning" : "bg-success")} aria-hidden />
        <span className="min-w-0 flex-1 text-sm">
          {saving ? "Saving…" : blocked ? blocked : changes ? `${changes} ${changes === 1 ? "change" : "changes"} not published` : "Everything is published"}
        </span>
        {canEdit && (
          <>
            {onDiscard && (
              <Button size="sm" disabled={!changes || busy} onClick={onDiscard}>
                Discard
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={!changes || busy || saving || !!blocked} onClick={onPublish}>
              {busy ? "Publishing…" : "Publish"}
            </Button>
          </>
        )}
      </div>
      <p className="text-center text-[13px] text-dim">Publish updates the card in every member&apos;s Wallet and the sign-up page.</p>
    </div>
  );
}

// ─── Settings sections ──────────────────────────────────────────

type SectionProps = { design: LoyaltyDesign; update: (patch: Partial<LoyaltyDesign>) => void };

function Section({ id, title, text, children }: { id: string; title: string; text: string; children: ReactNode }) {
  return (
    <div id={`loyalty-${id}`} className="flex scroll-mt-16 flex-col gap-5 border-b border-line px-4 py-7 sm:px-7">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-[13px] text-dim">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** The small picture on a Card style tile: the strip in that style at 3 of 5 stamps. */
function StyleThumb({ style, design, images }: { style: LoyaltyCardStyle; design: LoyaltyDesign; images: CardImages }) {
  const dots = (ring: string) => (
    <span className="relative flex items-center gap-1 px-2">
      {[0, 1, 2, 3, 4].map((i) =>
        i < 3 ? (
          <span key={i} className="size-2.5 rounded-full" style={{ backgroundColor: design.accent }} />
        ) : (
          <span key={i} className="size-2.5 rounded-full border border-dashed border-current/60" style={{ color: ring }} />
        )
      )}
    </span>
  );
  const photo = (url: string | null, shade: boolean) =>
    url && (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element -- R2 card image */}
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
        {shade && <span className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.62),rgba(0,0,0,0.15))]" />}
      </>
    );
  return (
    <span
      aria-hidden
      className="hub-light relative flex h-12 w-full items-center overflow-hidden rounded-[6px]"
      style={
        style === "clean"
          ? { backgroundColor: design.cardColor }
          : style === "bold"
            ? { backgroundImage: `linear-gradient(135deg, ${design.cardColor}, ${boldTint(design.cardColor)})`, color: onAccent(design.cardColor) }
            : { backgroundColor: PHOTO_PASS_COLOR }
      }
    >
      {style === "clean" && dots(onAccent(design.cardColor))}
      {style === "photo" && (
        <>
          {photo(images.coverUrl, true)}
          {dots("#FFFFFF")}
        </>
      )}
      {style === "bold" && (
        <span className="flex w-full flex-col gap-1 px-2">
          <span className="text-[15px] font-bold leading-none">3 / {design.stampsRequired}</span>
          <span className="h-1 overflow-hidden rounded-full bg-current/20">
            <span className="block h-full rounded-full" style={{ width: `${(3 / design.stampsRequired) * 100}%`, backgroundColor: design.accent }} />
          </span>
        </span>
      )}
      {style === "poster" && (
        <>
          {photo(images.posterUrl, false)}
          <span className="relative mx-auto size-4 rounded-[3px] bg-white" />
        </>
      )}
    </span>
  );
}

function CardSection({
  design,
  update,
  businessName,
  logoUrl,
  hasOwnLogo,
  images,
  hasSite,
  onCover,
  onPoster,
}: SectionProps & {
  businessName: string | null;
  logoUrl: string | null;
  hasOwnLogo: boolean;
  images: CardImages;
  hasSite: boolean;
  onCover: (image: { key: string; url: string }) => void;
  onPoster: (image: { key: string; url: string }) => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const presign = useMutation(trpc.loyalty.settings.presignLogo.mutationOptions());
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
    <Section id="card" title="Card" text="What customers collect and what they get.">
      <Field label="Card name" hint="Shown when there's no logo." optional>
        <Input value={design.cardName} onChange={(e) => update({ cardName: e.target.value })} placeholder={businessName ?? "Your business"} maxLength={40} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Stamps to fill</span>
          <SegmentedTabs
            label="Stamps to fill"
            value={String(design.stampsRequired)}
            onChange={(id) => update({ stampsRequired: Number(id) })}
            items={STAMP_CHOICES.map((n) => ({ id: String(n), label: String(n) }))}
          />
        </div>
        <Field label="Reward">
          <Input value={design.rewardText} onChange={(e) => update({ rewardText: e.target.value })} placeholder="A free coffee" maxLength={60} />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Card style</span>
        <span className="-mt-1 text-[13px] text-dim">How the Wallet card looks.</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LOYALTY_CARD_STYLES.map((style) => (
            <button
              key={style}
              type="button"
              aria-pressed={design.cardStyle === style}
              onClick={() => update({ cardStyle: style })}
              className={cn(
                "flex flex-col gap-1.5 rounded-control p-2 text-left",
                design.cardStyle === style ? "border-2 border-coral bg-coral-soft p-[7px]" : "border border-line-strong bg-surface hover:bg-canvas"
              )}
            >
              <StyleThumb style={style} design={design} images={images} />
              <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold">
                {CARD_STYLES[style].label}
                {style === "poster" && <span className="rounded bg-subtle px-1 text-[10px] font-medium text-ink-3">iOS 27+</span>}
              </span>
              <span className="text-[12px] leading-snug text-dim">{CARD_STYLES[style].text}</span>
            </button>
          ))}
        </div>
      </div>
      {(design.cardStyle === "photo" || design.cardStyle === "poster") && (
        <CardImageField
          kind="cover"
          label="Cover photo"
          note={design.cardStyle === "poster" ? "for iPhones on iOS 26 or older. Without one, they get your poster artwork" : "for the Photo style"}
          hint="Wide photo, at least 1125 × 432 px. We darken it so the stamps stay readable."
          url={images.coverUrl}
          hasSite={hasSite}
          onSet={onCover}
        />
      )}
      {design.cardStyle === "poster" && (
        <CardImageField
          kind="poster"
          label="Poster artwork"
          note="for the Poster style"
          hint="Tall photo or illustration with no text on it. Your logo, stamps and QR code sit on top. iPhones on iOS 26 or older show the Photo style instead."
          url={images.posterUrl}
          hasSite={hasSite}
          onSet={onPoster}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Stamp</span>
        <span className="-mt-1 text-[13px] text-dim">The last circle shows a gift, so the reward is on the card.</span>
        <div className="flex flex-wrap gap-2">
          {LOYALTY_STAMP_ICONS.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={`Stamp ${name}`}
              aria-pressed={design.stampIcon === name}
              onClick={() => update({ stampIcon: name })}
              className={cn(
                "flex size-10 items-center justify-center rounded-control text-ink",
                design.stampIcon === name ? "border-2 border-coral bg-coral-soft" : "border border-line-strong bg-surface hover:bg-canvas"
              )}
            >
              <StampIcon name={name} className="size-5" />
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Logo</span>
        <div className="flex flex-wrap items-center gap-3">
          <LogoTile logoUrl={logoUrl} name={design.cardName || businessName || "Logo"} size={40} />
          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-[13px] font-medium hover:bg-canvas">
            <Upload className="size-3.5" /> Replace
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadLogo(f);
                e.target.value = "";
              }}
            />
          </label>
          {hasOwnLogo ? (
            <Button variant="ghost" size="sm" onClick={() => update({ logoKey: null })}>
              Use the logo from Business info
            </Button>
          ) : (
            <span className="text-[13px] text-dim">From Business info</span>
          )}
        </div>
      </div>
    </Section>
  );
}

function ColorsSection({ design, update }: SectionProps) {
  return (
    <Section id="colors" title="Colors" text="Text on each color turns ink or white, whichever reads better.">
      <ColorRow label="Card" value={design.cardColor} presets={CARD_COLORS} onChange={(cardColor) => update({ cardColor })} />
      <ColorRow label="Stamps and buttons" text="Filled stamps, and the button on your sign-up page." value={design.accent} presets={STAMP_COLORS} onChange={(accent) => update({ accent })} />
    </Section>
  );
}

function ColorRow({ label, text, value, presets, onChange }: { label: string; text?: string; value: string; presets: readonly string[]; onChange: (hex: string) => void }) {
  const [hex, setHex] = useState(value.toUpperCase());
  useEffect(() => setHex(value.toUpperCase()), [value]);
  const commit = () => {
    const v = hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
    if (HEX_RE.test(v)) onChange(v.toUpperCase());
    else setHex(value.toUpperCase());
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {text && <span className="-mt-1 text-[13px] text-dim">{text}</span>}
      <div className="flex flex-wrap items-center gap-2.5">
        {presets.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            aria-pressed={value.toLowerCase() === c.toLowerCase()}
            onClick={() => onChange(c)}
            className={cn("size-8 rounded-full border border-line ring-offset-2 ring-offset-surface", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink")}
            style={{ backgroundColor: c }}
          />
        ))}
        <label className="flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5">
          <span className="size-4 rounded-[4px] border border-line" style={{ backgroundColor: value }} aria-hidden />
          <input
            value={hex}
            onChange={(e) => setHex(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && commit()}
            aria-label={`${label} hex color`}
            className="w-[76px] bg-transparent text-sm uppercase outline-none"
            maxLength={7}
          />
        </label>
      </div>
    </div>
  );
}

function SignupSection({ design, update, businessName, googleWallet }: SectionProps & { businessName: string | null; googleWallet: boolean }) {
  return (
    <Section id="signup" title="Sign-up page" text="What people see after they scan your QR.">
      <Field label="Heading" optional>
        <Input value={design.heading} onChange={(e) => update({ heading: e.target.value })} placeholder={defaultHeading(businessName)} maxLength={80} />
      </Field>
      <Field label="Text under it" optional>
        <Textarea value={design.subheading} onChange={(e) => update({ subheading: e.target.value })} placeholder={defaultSubheading(design, googleWallet)} maxLength={200} rows={2} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Button">
          <Input value={design.buttonLabel} onChange={(e) => update({ buttonLabel: e.target.value })} placeholder={DEFAULT_LOYALTY_DESIGN.buttonLabel} maxLength={30} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Theme</span>
          <SegmentedTabs
            label="Theme"
            value={design.theme}
            onChange={(id) => update({ theme: id as LoyaltyDesign["theme"] })}
            items={[
              { id: "light", label: "Light" },
              { id: "dark", label: "Dark" },
              { id: "auto", label: "Match device" },
            ]}
          />
        </div>
      </div>
      <div className="divide-y divide-divider rounded-card border border-line">
        <Row title="Name and email" text="Always asked. Email brings the card back on a new phone." />
        <Row title="Phone" text="Matches them to a contact in Inbox." checked={design.showPhone} onChange={(v) => update({ showPhone: v })} />
        <Row title="Birthday" text="Saved for birthday offers later." checked={design.showBirthday} onChange={(v) => update({ showBirthday: v })} />
      </div>
    </Section>
  );
}

function Row({ title, text, checked, onChange }: { title: string; text: string; checked?: boolean; onChange?: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-[13px] text-dim">{text}</span>
      </div>
      {onChange ? <Toggle checked={!!checked} onChange={onChange} label={title} /> : <span className="shrink-0 text-[13px] text-dim">Always on</span>}
    </div>
  );
}

/** A z15 OpenStreetMap tile around the pin (no map library for a 64px thumbnail). */
const tileUrl = (lat: number, lng: number) => {
  const z = 15;
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
};

function NearSection({
  design,
  update,
  businessName,
  limits,
}: SectionProps & { businessName: string | null; limits: { locations: number; geo: boolean } }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const results = useQuery({ ...trpc.loyalty.places.search.queryOptions({ projectId, query: debounced }), enabled: debounced.length >= 3 });
  const full = design.locations.length >= limits.locations;

  const add = (p: { label: string; address: string; lat: number; lng: number }) => {
    const next: LoyaltyLocation = { lat: p.lat, lng: p.lng, label: p.label || `Location ${design.locations.length + 1}`, address: p.address };
    update({ locations: [...design.locations, next] });
    setQuery("");
    setDebounced("");
  };

  return (
    <Section
      id="near"
      title="Near your shop"
      text="When a member walks near your shop, their iPhone can show the card on the lock screen. The phone does the matching; we never see where anyone is."
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Locations</span>
          <span className="text-[13px] text-dim">Basic: 1 location · Pro: 3 · Business: 10.</span>
        </div>
        {!full && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search an address" className="pl-9" aria-label="Search an address" />
            {debounced.length >= 3 && (
              <div className="absolute inset-x-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-card border border-line bg-surface shadow-lg">
                {results.isPending ? (
                  <p className="px-3 py-2.5 text-[13px] text-dim">Searching…</p>
                ) : results.isError ? (
                  <p className="px-3 py-2.5 text-[13px] text-danger">{handleCmsError(results.error, "Couldn't search.")}</p>
                ) : results.data.length === 0 ? (
                  <p className="px-3 py-2.5 text-[13px] text-dim">No matches. Try the full street address.</p>
                ) : (
                  results.data.map((p) => (
                    <button key={p.id} type="button" onClick={() => add(p)} className="flex w-full flex-col px-3 py-2 text-left hover:bg-canvas">
                      <span className="text-sm font-medium">{p.label}</span>
                      <span className="text-[13px] text-dim">{p.address}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
        {design.locations.map((l, i) => (
          <div key={`${l.lat},${l.lng},${i}`} className="flex items-center gap-3 rounded-card border border-line p-2.5">
            <span className="relative size-16 shrink-0 overflow-hidden rounded-[8px] bg-canvas" title="© OpenStreetMap">
              {/* eslint-disable-next-line @next/next/no-img-element -- static map tile */}
              <img src={tileUrl(l.lat, l.lng)} alt="" className="size-full object-cover opacity-80" loading="lazy" />
              <MapPin className="absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 fill-coral-soft text-coral-deep" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold">{l.label}</span>
              <span className="truncate text-[13px] text-dim">{l.address ?? `${l.lat.toFixed(4)}, ${l.lng.toFixed(4)}`}</span>
            </span>
            <button
              type="button"
              aria-label={`Remove ${l.label}`}
              className="flex size-8 items-center justify-center rounded-control text-dim hover:bg-subtle hover:text-danger"
              onClick={() => update({ locations: design.locations.filter((_, j) => j !== i) })}
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
        {full && (
          <p className="text-[13px] text-dim">
            Your plan holds {limits.locations} {limits.locations === 1 ? "location" : "locations"}.
          </p>
        )}
      </div>
      <Field label="Lock-screen message" optional hint={limits.geo ? undefined : "Shows on the lock screen with the Pro and Business plans."}>
        <span className="flex flex-col gap-1">
          <Input value={design.nearbyText} onChange={(e) => update({ nearbyText: e.target.value })} placeholder={defaultNearbyText(businessName)} maxLength={NEARBY_MAX} />
          <span className="self-end text-[12px] text-faint">
            {(design.nearbyText || defaultNearbyText(businessName)).length} / {NEARBY_MAX}
          </span>
        </span>
      </Field>
    </Section>
  );
}
