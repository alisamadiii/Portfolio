"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Plus } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { COMPARE_FIELDS, LISTING_SITES, listingMono, listingSite } from "@workspace/trpc/lib/ranking/compare";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { cn } from "@workspace/ui/lib/utils";

import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";

import { SiteLogo, type RankingData, type RankingListingData } from "./shared";

const STATUS = {
  live: { label: "Live", tone: "success" },
  submitted: { label: "Submitted", tone: "amber" },
  not_started: { label: "Not started", tone: "neutral" },
} as const;

/** Listings section: the sites the business is on, with Compare listings and Add listing. */
export function Listings({ data, canEdit, onCompare }: { data: RankingData; canEdit: boolean; onCompare: () => void }) {
  const [editing, setEditing] = useState<RankingListingData | "new" | null>(null);
  return (
    <div className="border-t border-divider">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
        <span className="text-[11px] font-semibold tracking-[0.08em] text-dim uppercase">Your listings</span>
        <div className="flex gap-2">
          <Button size="sm" variant="dark" icon={<ArrowLeftRight className="size-3.5" />} onClick={onCompare}>
            Compare listings
          </Button>
          {canEdit && (
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setEditing("new")}>
              Add listing
            </Button>
          )}
        </div>
      </div>
      {data.listings.length === 0 && (
        <p className="border-t border-divider px-5 py-6 text-sm text-dim">
          No listings yet. {canEdit ? "Add the sites this business is on (Yelp, BBB, Facebook, …)." : "Your agency adds them here."}
        </p>
      )}
      {data.listings.map((l) => {
        const site = listingSite(l.site);
        const status = STATUS[l.status];
        const line = l.mismatch
          ? l.note || "The name or phone here doesn't match your Business info."
          : l.note || (l.status === "not_started" ? "Not started yet" : !l.pasted ? "Paste its details in Compare listings to check name and phone." : "");
        const Row = canEdit ? "button" : "div";
        return (
          <Row
            key={l.id}
            {...(canEdit ? { type: "button" as const, onClick: () => setEditing(l) } : {})}
            className={cn(
              "flex min-h-[56px] w-full items-center gap-3 border-t border-divider px-5 py-2.5 text-left",
              l.mismatch && "bg-danger-tint",
              canEdit && "hover:bg-sidebar focus-visible:bg-sidebar focus-visible:outline-none"
            )}
          >
            <SiteLogo mono={listingMono(site, l.name)} bg={site.logoBg} fg={site.logoFg} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-ink">{l.name}</span>
              {line && <span className={cn("truncate text-[13px]", l.mismatch ? "text-danger-text" : "text-dim")}>{line}</span>}
            </span>
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
          </Row>
        );
      })}
      {editing && <ListingDialog listing={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Add or edit a listing: site, status, link, note, and the details pasted from the site. */
function ListingDialog({ listing, onClose }: { listing: RankingListingData | null; onClose: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const queryClient = useQueryClient();
  const [site, setSite] = useState(listing?.site ?? "yelp");
  const [name, setName] = useState(listing?.name ?? listingSite("yelp").name);
  const [status, setStatus] = useState<RankingListingData["status"]>(listing?.status ?? "not_started");
  const [url, setUrl] = useState(listing?.url ?? "");
  const [note, setNote] = useState(listing?.note ?? "");
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(listing?.values ?? {}).map(([k, v]) => [k, v ?? ""]))
  );
  const fields = COMPARE_FIELDS.filter((f) => listingSite(site).fields.includes(f.id) && f.id !== "logo");

  const done = () => {
    void queryClient.invalidateQueries({ queryKey: trpc.ranking.get.queryKey({ projectId }) });
    onClose();
  };
  const add = useMutation(trpc.ranking.listing.add.mutationOptions());
  const update = useMutation(trpc.ranking.listing.update.mutationOptions());
  const setVals = useMutation(trpc.ranking.listing.setValues.mutationOptions());
  const remove = useMutation(
    trpc.ranking.listing.remove.mutationOptions({ onSuccess: done, onError: (e) => toast.error(e.message) })
  );
  const busy = add.isPending || update.isPending || setVals.isPending || remove.isPending;

  const save = async () => {
    const base = { projectId, site, name: name.trim(), status, url: url.trim() || null, note: note.trim() || null };
    try {
      const id = listing ? (await update.mutateAsync({ ...base, id: listing.id }), listing.id) : (await add.mutateAsync(base)).id;
      const pasted = Object.fromEntries(fields.map((f) => [f.id, values[f.id]?.trim() || null]));
      const changed = fields.some((f) => (values[f.id] ?? "") !== (listing?.values[f.id] ?? ""));
      if (changed) await setVals.mutateAsync({ projectId, id, values: pasted });
      done();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the listing.");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{listing ? `Edit ${listing.name}` : "Add listing"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Site">
              <Select
                value={site}
                onChange={(e) => {
                  const next = e.target.value;
                  if (!name.trim() || name === listingSite(site).name) setName(next === "other" ? "" : listingSite(next).name);
                  setSite(next);
                }}
              >
                {LISTING_SITES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value as RankingListingData["status"])}>
                <option value="not_started">Not started</option>
                <option value="submitted">Submitted</option>
                <option value="live">Live</option>
              </Select>
            </Field>
          </div>
          <Field label="Name shown in the list">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field label="Link to the listing">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" />
          </Field>
          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Waiting for their review (sent Dec 9)" />
          </Field>
          <div className="flex flex-col gap-3 rounded-card bg-subtle p-3.5">
            <span className="text-[13px] font-medium text-ink">What the site shows now</span>
            <span className="-mt-2 text-[13px] text-dim">Paste it as it is on the site. Compare listings checks it against Business info.</span>
            {fields.map((f) => (
              <Field key={f.id} label={f.label}>
                {f.id === "description" || f.id === "shortBio" ? (
                  <Textarea rows={2} value={values[f.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))} />
                ) : (
                  <Input value={values[f.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))} />
                )}
              </Field>
            ))}
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {listing ? (
            <Button variant="ghost" disabled={busy} onClick={() => remove.mutate({ projectId, id: listing.id })}>
              Remove
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={busy || !name.trim()} onClick={() => void save()}>
            {listing ? "Save" : "Add listing"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
