"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Check, Copy, ExternalLink, MapPin, Star } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Switch } from "@workspace/ui/components/switch";
import { Textarea } from "@workspace/ui/components/textarea";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterInputs, RouterOutputs } from "@workspace/trpc/routers/_app";

import { StatusBadge } from "@/components/status-badge";

import { StatusSelect } from "./status-select";
import { useUpdateLead } from "./use-update-lead";

type Lead = RouterOutputs["leadTracker"]["list"][number];
type Patch = RouterInputs["leadTracker"]["update"]["patch"];

const day = (value: string | null) =>
  value ? format(parseISO(value), "MMM d, yyyy") : "—";

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

/** A field that saves when you leave it, like a Notion property. */
const EditableText = ({
  id,
  label,
  value,
  onSave,
  required,
  multiline,
  placeholder,
}: {
  id: string;
  label: string;
  value: string | null;
  onSave: (value: string | null) => void;
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
}) => {
  const [draft, setDraft] = useState(value ?? "");
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value ?? "");
  }

  const commit = () => {
    const next = draft.trim();
    if (next === (value ?? "")) return;
    if (!next && required) return setDraft(value ?? "");
    onSave(next || null);
  };

  const props = {
    id,
    value: draft,
    placeholder,
    onBlur: commit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
  };

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </Label>
      {multiline ? (
        <Textarea {...props} rows={5} maxLength={5000} />
      ) : (
        <Input
          {...props}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      )}
    </div>
  );
};

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
    </Button>
  );
};

const LeadBody = ({
  lead,
  categories,
}: {
  lead: Lead;
  categories: string[];
}) => {
  const trpc = useTRPC();
  const update = useUpdateLead();
  const { data, isLoading, error } = useQuery(
    trpc.leadTracker.get.queryOptions({ placeId: lead.placeId })
  );

  const save = (patch: Patch) =>
    update.mutate(
      { placeId: lead.placeId, patch },
      { onSuccess: () => toast.success("Saved") }
    );

  const details = data?.lead.details;
  const hours = details?.regularOpeningHours?.weekdayDescriptions ?? [];
  const reviews = details?.reviews ?? [];
  const categoryItems = [...new Set([lead.category, ...categories])].map(
    (value) => ({ value, label: value })
  );

  return (
    <div className="flex flex-col gap-6 px-4 pb-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusSelect
          placeId={lead.placeId}
          name={lead.name}
          status={lead.status}
          className="ml-0"
        />
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={lead.designReady}
            onCheckedChange={(checked) => save({ designReady: checked })}
          />
          Design ready
        </label>
      </div>

      <Section title="Contact">
        <EditableText
          id="lead-name"
          label="Name"
          value={lead.name}
          required
          onSave={(name) => name && save({ name })}
        />
        <div className="grid grid-cols-2 gap-2">
          <EditableText
            id="lead-phone"
            label="Phone"
            value={lead.phone}
            placeholder="No phone"
            onSave={(phone) => save({ phone })}
          />
          <div className="flex flex-col gap-1">
            <Label className="text-muted-foreground text-xs">Category</Label>
            <Select
              items={categoryItems}
              value={lead.category}
              onValueChange={(category) =>
                category && category !== lead.category && save({ category })
              }
            >
              <SelectTrigger className="w-full capitalize">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categoryItems.map((item) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    className="capitalize"
                  >
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <EditableText
          id="lead-address"
          label="Address"
          value={lead.address}
          placeholder="No address"
          onSave={(address) => save({ address })}
        />
        {lead.phone && (
          <a
            href={`tel:${lead.phone}`}
            className="text-muted-foreground hover:text-foreground self-start text-xs underline-offset-2 hover:underline"
          >
            Call {lead.phone}
          </a>
        )}
      </Section>

      <Section title="Review link">
        <EditableText
          id="lead-review-link"
          label="The link on this business's NFC cards"
          value={lead.reviewLink}
          placeholder="https://…"
          onSave={(reviewLink) => save({ reviewLink })}
        />
        <div className="flex items-center gap-2">
          {lead.reviewLink && (
            <>
              <CopyButton text={lead.reviewLink} />
              <Button
                variant="outline"
                size="sm"
                render={
                  <a href={lead.reviewLink} target="_blank" rel="noreferrer" />
                }
              >
                <ExternalLink /> Open
              </Button>
            </>
          )}
          <span className="text-muted-foreground text-xs">
            {lead.nfcCardsWrittenAt
              ? `Cards written ${day(lead.nfcCardsWrittenAt)}`
              : "No cards written yet"}
          </span>
        </div>
      </Section>

      <Section title="Notes">
        <EditableText
          id="lead-notes"
          label="Only you see these"
          value={lead.notes}
          multiline
          placeholder="Who you talked to, what they said, when to come back…"
          onSave={(notes) => save({ notes })}
        />
      </Section>

      <Section title="Visits">
        {isLoading ? (
          <Skeleton className="h-12 rounded-lg" />
        ) : error ? (
          <p className="text-muted-foreground text-sm">{error.message}</p>
        ) : !data?.visits.length ? (
          <p className="text-muted-foreground text-sm">Not on a route yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {data.visits.map((visit) => (
              <li key={visit.id} className="px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{visit.routeName}</span>
                  <StatusBadge
                    tone={
                      visit.status === "visited"
                        ? "green"
                        : visit.status === "failed"
                          ? "red"
                          : "gray"
                    }
                  >
                    {visit.status === "pending" ? "Planned" : visit.status}
                  </StatusBadge>
                </div>
                <p className="text-muted-foreground text-xs">
                  {day(visit.visitedAt ?? visit.routeDate)}
                  {visit.failureReason && ` · ${visit.failureReason}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="From Google">
        {isLoading ? (
          <Skeleton className="h-24 rounded-lg" />
        ) : !details ? (
          <p className="text-muted-foreground text-sm">
            No Google details saved for this lead. Lead Finder keeps them only
            while a lead is being worked on.
          </p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            {details.websiteUri && (
              <a
                href={details.websiteUri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 self-start break-all underline-offset-2 hover:underline"
              >
                {details.websiteUri}{" "}
                <ExternalLink className="size-3 shrink-0" />
              </a>
            )}
            {details.editorialSummary?.text && (
              <p className="text-muted-foreground">
                {details.editorialSummary.text}
              </p>
            )}
            {hours.length > 0 && (
              <ul className="text-muted-foreground text-xs">
                {hours.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {reviews.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {reviews.map((review, index) => (
                  <li key={index} className="flex flex-col gap-1 px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium">
                        {review.authorAttribution?.displayName ?? "Google user"}
                      </span>
                      <span className="text-muted-foreground text-num inline-flex items-center gap-1">
                        <Star className="size-3" /> {review.rating ?? "—"}
                        {review.relativePublishTimeDescription &&
                          ` · ${review.relativePublishTimeDescription}`}
                      </span>
                    </div>
                    {review.text?.text && (
                      <p className="text-muted-foreground line-clamp-4 text-xs">
                        {review.text.text}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data?.lead.detailsFetchedAt && (
              <p className="text-muted-foreground text-xs">
                Fetched {day(data.lead.detailsFetchedAt)}
              </p>
            )}
          </div>
        )}
      </Section>

      <p className="text-muted-foreground text-xs">
        First seen {day(lead.firstSeenAt)} · updated {day(lead.updatedAt)}
      </p>
    </div>
  );
};

/** The side panel for one lead, the web twin of the Agency app's detail screen. */
export const LeadSheet = ({
  lead,
  categories,
  onClose,
}: {
  lead: Lead | null;
  categories: string[];
  onClose: () => void;
}) => (
  <Sheet open={!!lead} onOpenChange={(open) => !open && onClose()}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
      {lead && (
        <>
          <SheetHeader>
            <SheetTitle>{lead.name}</SheetTitle>
            <p className="text-muted-foreground text-xs">
              <span className="capitalize">{lead.category}</span>
              {lead.rating ? ` · ${lead.rating.toFixed(1)} stars` : ""}
              {lead.reviewCount
                ? ` · ${lead.reviewCount.toLocaleString()} reviews`
                : ""}
              {lead.distanceMiles != null &&
                ` · ${lead.distanceMiles.toFixed(1)} mi away`}
            </p>
            {lead.googleMapsUrl && (
              <a
                href={lead.googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 self-start text-xs underline-offset-2 hover:underline"
              >
                <MapPin className="size-3" />
                {lead.address ?? "Open in Google Maps"}
              </a>
            )}
          </SheetHeader>
          <LeadBody key={lead.placeId} lead={lead} categories={categories} />
        </>
      )}
    </SheetContent>
  </Sheet>
);
