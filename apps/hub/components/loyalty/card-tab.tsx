"use client";

import { useState } from "react";
import { MapPin, Plus, X } from "lucide-react";

import { LOYALTY_STAMP_ICONS, type LoyaltyLocation } from "@workspace/drizzle/schema";
import { COLOR_PRESETS } from "@workspace/trpc/lib/ai-chat/shared";
import { MAX_STAMPS, MIN_STAMPS, defaultNearbyText } from "@workspace/trpc/lib/loyalty/shared";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { AccentPicker } from "@/components/ai-chat/accent-picker";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { Field, Input } from "@/components/ds/ui/field";
import { handleCmsError } from "@/lib/trpc-errors";

import { LockScreenPreview, PassPreview, StampIcon, useLoyaltyDesign } from "./shared";

const CARD_COLORS = ["#221F1C", "#1F4D3A", "#3D5A73", "#5A3A2E", "#7A4A6B", "#FFFFFF"] as const;

/** "lat, lng" or a Google Maps link with @lat,lng / ?q=lat,lng in it. */
export const parseLatLng = (raw: string): { lat: number; lng: number } | null => {
  const m = raw.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
};

/** What the Wallet card shows: name, stamps, reward, colors, shop locations. */
export function CardTab() {
  const { q, design, update, saving } = useLoyaltyDesign();
  if (q.isPending || !design) return <Skeleton className="h-[520px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load the card.")}</p>;
  const data = q.data;
  const logoUrl = design.logoKey ? data.preview.logoUrl : data.projectLogoUrl;
  const geo = data.limits.geo;

  return (
    <div className="flex flex-wrap items-start gap-5">
      <fieldset disabled={!data.canEdit} className="flex min-w-0 flex-[999_1_420px] flex-col gap-4">
        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Card</h2>
          <Field label="Card name" hint="Shown on the card when there's no logo." optional>
            <Input value={design.cardName} onChange={(e) => update({ cardName: e.target.value })} placeholder={data.businessName ?? "Your business"} maxLength={40} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
            <Field label="Stamps to fill">
              <Input
                type="number"
                min={MIN_STAMPS}
                max={MAX_STAMPS}
                value={design.stampsRequired}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (Number.isFinite(n)) update({ stampsRequired: Math.min(MAX_STAMPS, Math.max(MIN_STAMPS, n)) });
                }}
              />
            </Field>
            <Field label="Reward" hint="What a full card gets.">
              <Input value={design.rewardText} onChange={(e) => update({ rewardText: e.target.value })} placeholder="A free coffee" maxLength={60} />
            </Field>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Stamp</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {LOYALTY_STAMP_ICONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`Stamp ${name}`}
                  aria-pressed={design.stampIcon === name}
                  onClick={() => update({ stampIcon: name })}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-control border text-ink",
                    design.stampIcon === name ? "border-coral bg-coral-soft" : "border-line-strong bg-surface hover:bg-canvas"
                  )}
                >
                  <StampIcon name={name} className="size-5" />
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-5 p-6">
          <h2 className="text-base font-semibold">Colors</h2>
          <ColorRow label="Card" text="The card's background. Text on it turns ink or white, whichever reads better." value={design.cardColor} presets={CARD_COLORS} logoUrl={logoUrl} onChange={(cardColor) => update({ cardColor })} />
          <ColorRow label="Stamps" text="Filled stamps, and the button on your sign-up form." value={design.accent} presets={COLOR_PRESETS} logoUrl={logoUrl} onChange={(accent) => update({ accent })} />
        </Card>

        <LocationsCard
          locations={design.locations}
          max={data.limits.locations}
          geo={geo}
          nearbyText={design.nearbyText}
          placeholder={defaultNearbyText(data.businessName)}
          onChange={(locations) => update({ locations })}
          onText={(nearbyText) => update({ nearbyText })}
        />
      </fieldset>

      <aside className="flex max-w-[380px] flex-[1_1_300px] flex-col gap-3 max-md:max-w-none md:sticky md:top-[76px] md:self-start">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-dim">Preview</span>
          <span className="text-faint">{saving ? "Saving…" : data.pending ? "Unpublished changes" : "Up to date"}</span>
        </div>
        <div className="flex flex-col items-center gap-4 rounded-card border border-line bg-canvas p-5">
          <PassPreview design={design} businessName={data.businessName} logoUrl={logoUrl} />
          {geo && design.locations.length > 0 && (
            <LockScreenPreview businessName={data.businessName} text={design.nearbyText.trim() || defaultNearbyText(data.businessName)} logoUrl={logoUrl} accent={design.accent} />
          )}
        </div>
      </aside>
    </div>
  );
}

function ColorRow({ label, text, value, presets, logoUrl, onChange }: { label: string; text: string; value: string; presets: readonly string[]; logoUrl: string | null; onChange: (hex: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <span className="text-[13px] text-dim">{text}</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {presets.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            onClick={() => onChange(c)}
            className={cn("size-8 rounded-full border border-line ring-offset-2 ring-offset-surface transition-shadow", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink")}
            style={{ backgroundColor: c }}
          />
        ))}
        <AccentPicker value={value} onChange={onChange} logoUrl={logoUrl} />
      </div>
    </div>
  );
}

function LocationsCard({
  locations,
  max,
  geo,
  nearbyText,
  placeholder,
  onChange,
  onText,
}: {
  locations: LoyaltyLocation[];
  max: number;
  geo: boolean;
  nearbyText: string;
  placeholder: string;
  onChange: (next: LoyaltyLocation[]) => void;
  onText: (text: string) => void;
}) {
  const [label, setLabel] = useState("");
  const [where, setWhere] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const point = parseLatLng(where);
    if (!point) return setError("Paste the numbers from Google Maps, like 30.3322, -81.6557.");
    onChange([...locations, { ...point, label: label.trim() || `Location ${locations.length + 1}` }]);
    setLabel("");
    setWhere("");
    setError(null);
  };
  const full = locations.length >= max;

  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Near your shop</h2>
        {!geo && <Badge tone="neutral">Pro and Business</Badge>}
      </div>
      <p className="-mt-3 text-[13px] text-dim">
        When a customer with the card walks near a location, their iPhone can show the card on the lock screen with your message. The phone does the matching; we never see where anyone is.
        {!geo && " Your plan saves the locations but doesn't show the card nearby."}
      </p>
      {locations.length > 0 && (
        <ul className="flex flex-col divide-y divide-divider rounded-control border border-line">
          {locations.map((l, i) => (
            <li key={`${l.lat},${l.lng},${i}`} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <MapPin className="size-4 shrink-0 text-dim" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{l.label}</span>
              <span className="text-[13px] text-faint">
                {l.lat.toFixed(4)}, {l.lng.toFixed(4)}
              </span>
              <button type="button" aria-label={`Remove ${l.label}`} className="text-faint hover:text-danger" onClick={() => onChange(locations.filter((_, j) => j !== i))}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="text-[13px] text-dim">
          Your plan holds {max} {max === 1 ? "location" : "locations"}.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
            <Field label="Name" optional>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Main Street" maxLength={80} />
            </Field>
            <Field label="Where" hint="In Google Maps, right-click your shop and click the numbers to copy them.">
              <Input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="30.3322, -81.6557" />
            </Field>
          </div>
          {error && <p className="text-[13px] text-danger">{error}</p>}
          <Button size="sm" icon={<Plus className="size-3.5" />} className="self-start" onClick={add} disabled={!where.trim()}>
            Add location
          </Button>
        </div>
      )}
      <Field label="Lock-screen message" hint="Up to 80 characters." optional>
        <Input value={nearbyText} onChange={(e) => onText(e.target.value)} placeholder={placeholder} maxLength={80} disabled={!geo} />
      </Field>
    </Card>
  );
}
