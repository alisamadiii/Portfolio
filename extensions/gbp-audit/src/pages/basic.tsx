import { useState, type ReactNode } from "react";
import {
  BadgeCheck,
  Building2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Fingerprint,
  Globe,
  Hash,
  Home,
  Link2,
  ListChecks,
  MapPin,
  MessageSquareText,
  Phone,
  Sparkles,
  Star,
  Tag,
  Wrench,
} from "lucide-react";

import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { UnderlineTabs } from "../components/ds/tabs";
import { placeToMarkdown } from "../lib/ai-export";
import type { Place } from "../lib/google/place";
import { buildLinkGroups, type LinkGroup } from "../lib/links";
import type { AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

const DASH = "—";

export function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-control text-faint opacity-0 hover:bg-hover hover:text-ink group-hover:opacity-100"
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
    </button>
  );
}

function Fact({ icon, label, help, children, copy }: { icon: ReactNode; label: string; help: string; children: ReactNode; copy?: string | null }) {
  return (
    <div className="group flex min-w-0 gap-3">
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-1 text-sm font-semibold text-ink" title={help}>
          {label}
          {copy && <CopyButton value={copy} />}
        </span>
        <div className="min-w-0 break-words text-[13px] leading-relaxed text-ink-3">{children}</div>
      </div>
    </div>
  );
}

const v = (s: string | number | null | undefined) => (s == null || s === "" ? DASH : String(s));

function todayName() {
  return new Date().toLocaleDateString("en-US", { weekday: "long" });
}

function ProfileGrid({ p }: { p: Place }) {
  const today = p.hours?.find((h) => h.day === todayName());
  const icon = (I: typeof Home) => <I className="size-4" />;
  return (
    <div className="grid grid-cols-3 gap-x-8 gap-y-7 px-6 py-6 max-lg:grid-cols-2 max-md:grid-cols-1">
      <Fact icon={icon(Home)} label="Address" help="Address shown on the profile." copy={p.address}>
        {v(p.address)}
      </Fact>
      <Fact icon={icon(Globe)} label="Website" help="Website link on the profile." copy={p.website}>
        {p.website ? (
          <a href={p.website} target="_blank" rel="noreferrer" className="text-coral-text hover:text-coral-deep">
            {p.website}
          </a>
        ) : (
          DASH
        )}
      </Fact>
      <Fact icon={icon(Phone)} label="Phone" help="Primary phone number." copy={p.phoneE164 ?? p.phone}>
        {p.phone ? `${p.phone}${p.phoneE164 ? ` (${p.phoneE164})` : ""}` : DASH}
      </Fact>
      <Fact icon={icon(BadgeCheck)} label="Business status" help="Claimed = someone manages this profile. Unclaimed listings show 'Own this business?' on Google.">
        {p.claimed ? <span className="font-medium text-success-text">Claimed</span> : <span className="font-medium text-danger">Unclaimed</span>}
      </Fact>
      <Fact icon={icon(MapPin)} label="Latitude / longitude" help="Pin location on Google Maps." copy={p.lat != null ? `${p.lat}, ${p.lng}` : null}>
        {p.lat != null ? `${p.lat}, ${p.lng}` : DASH}
      </Fact>
      <Fact icon={icon(Clock)} label="Business hours" help="Weekly hours as Google shows them.">
        {p.hours ? (
          <div className="flex flex-col">
            {today && (
              <span>
                <span className="font-medium text-ink">Today:</span> {today.text}
              </span>
            )}
            {p.hours.map((h) => (
              <span key={h.day}>
                <span className="font-medium text-ink">{h.day}:</span> {h.text}
              </span>
            ))}
          </div>
        ) : (
          DASH
        )}
      </Fact>
      <Fact icon={icon(Star)} label="Reviews" help="Total Google reviews." copy={p.reviewCount != null ? String(p.reviewCount) : null}>
        {v(p.reviewCount?.toLocaleString("en-US"))}
      </Fact>
      <Fact icon={icon(MessageSquareText)} label="Rating" help="Average star rating.">
        {v(p.rating)}
      </Fact>
      <Fact icon={icon(Building2)} label="Business Profile ID" help="Id used inside Google Business Profile manager." copy={p.profileId}>
        {v(p.profileId)}
      </Fact>
      <Fact icon={icon(Fingerprint)} label="Place ID" help="Google Places API id." copy={p.placeId}>
        {v(p.placeId)}
      </Fact>
      <Fact icon={icon(Hash)} label="Knowledge Graph ID" help="kgmid of the knowledge panel." copy={p.kgId}>
        {v(p.kgId)}
      </Fact>
      <Fact icon={icon(Link2)} label="CID" help="Google customer id (maps?cid=…)." copy={p.cid}>
        {v(p.cid)}
      </Fact>
      <Fact icon={icon(Tag)} label={`Categories (${p.categories.length})`} help="First one is the primary category." copy={p.categories.join(", ")}>
        {p.categories.length ? (
          <ul className="flex flex-col">
            {p.categories.map((c, i) => (
              <li key={c}>
                {c}
                {i === 0 && <span className="text-faint"> · primary</span>}
              </li>
            ))}
          </ul>
        ) : (
          DASH
        )}
      </Fact>
      <Fact
        icon={icon(Wrench)}
        label="Services"
        help="Services the owner listed, by category. Google only shares these with signed-in browsers: sign in to Google if this is empty."
        copy={p.services.length ? p.services.flatMap((g) => g.services).join(", ") : null}
      >
        {p.services.length ? (
          <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-2">
            {p.services.map((g) => (
              <div key={g.category}>
                <span className="font-medium text-ink">{g.category}</span>
                <ul>
                  {g.services.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <span title="Not in the data Google sent. Sign in to Google in this browser and run the audit again.">{DASH}</span>
        )}
      </Fact>
      <Fact icon={icon(ListChecks)} label="Attributes" help="Attributes Google shows for this profile.">
        {p.attributes.length ? (
          <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-2">
            {p.attributes.map((g) => (
              <div key={g.id}>
                <span className="font-medium text-ink">{g.label}</span>
                <ul>
                  {g.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          DASH
        )}
      </Fact>
    </div>
  );
}

function LinkGrid({ group }: { group: LinkGroup }) {
  return (
    <Card>
      <CardHeader title={group.title} divided />
      <div className="grid grid-cols-3 gap-x-8 gap-y-5 px-6 py-5 max-lg:grid-cols-2 max-md:grid-cols-1">
        {group.links.map((l) => (
          <div key={l.id} className="group flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-1 text-sm font-medium text-ink" title={l.help}>
              {l.label}
              {l.href && <CopyButton value={l.href} />}
            </span>
            {l.href ? (
              <a
                href={l.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-w-0 items-start gap-1 break-all text-[13px] text-coral-text hover:text-coral-deep"
              >
                {l.href}
                <ExternalLink className="mt-0.5 size-3 shrink-0" />
              </a>
            ) : (
              <span className="text-[13px] text-faint">{DASH}</span>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Copies the whole profile as Markdown, ready to paste into Claude. */
function CopyForAi({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="dark"
      icon={done ? <Check className="size-4" /> : <Sparkles className="size-4" />}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied" : "Copy for AI"}
    </Button>
  );
}

export function BasicAudit({ rec }: { rec: AuditRecord }) {
  // Audits saved by older builds lack newer fields.
  const p: Place = { ...rec.place!, services: rec.place!.services ?? [], attributes: rec.place!.attributes ?? [] };
  const groups = buildLinkGroups(p);
  const [tab, setTab] = useState("profile");
  const shown = tab === "profile" ? groups.slice(0, 2) : groups.slice(2);
  return (
    <>
      <PageHeader
        title={p.name}
        suffix="Basic audit"
        text={`Audited ${new Date(rec.createdAt).toLocaleString("en-US")}`}
        actions={<CopyForAi text={placeToMarkdown(p, { capturedAt: rec.createdAt })} />}
      />
      <Card>
        <CardHeader title="Profile" divided />
        <ProfileGrid p={p} />
      </Card>
      <UnderlineTabs
        label="Links"
        value={tab}
        onChange={setTab}
        items={[
          { id: "profile", label: "Google and directories" },
          { id: "external", label: "External audits" },
        ]}
      />
      {shown.map((g) => (
        <LinkGrid key={g.id} group={g} />
      ))}
    </>
  );
}
