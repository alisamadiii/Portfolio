"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { BUSINESS_LIMITS } from "@workspace/trpc/lib/project-business-shared";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { NameLinkHint, useNameCheck } from "@/components/project/name-link-hint";

const EMPTY = {
  name: "",
  phone: "",
  address: "",
  hours: "",
  businessCategory: "",
  shortBio: "",
  description: "",
  serviceArea: "",
};
type DraftKey = keyof typeof EMPTY;
const KEYS = Object.keys(EMPTY) as DraftKey[];

/**
 * The business details every app reads (hub_project): name, phone, address
 * and hours. One card for project Settings and Business info › Your
 * business. Feeds the [[business …]] template placeholders, appointments
 * booked from Leads, the review page and the site switcher. Owner or admin
 * edits; everyone else sees it read-only.
 */
export function BusinessCard({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const business = useQuery(trpc.project.business.get.queryOptions({ projectId }));
  const canEdit = business.data?.canEdit ?? false;

  const [draft, setDraft] = useState(EMPTY);
  useEffect(() => {
    if (!business.data) return;
    const b = business.data;
    setDraft(Object.fromEntries(KEYS.map((k) => [k, b[k] ?? ""])) as typeof EMPTY);
  }, [business.data]);

  const save = useMutation(
    trpc.project.business.set.mutationOptions({
      onSuccess: async () => {
        toast.success("Business details saved.");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.project.business.pathKey() }),
          // The switcher and page titles show the name.
          queryClient.invalidateQueries({ queryKey: trpc.cms.repos.listMine.queryKey() }),
        ]);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const saved = business.data;
  const dirty = !!saved && KEYS.some((k) => draft[k].trim() !== (saved[k] ?? ""));
  const nameChanged = !!saved && draft.name.trim() !== (saved.name ?? "");
  const nameCheck = useNameCheck(draft.name, projectId);
  const set = (key: DraftKey) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <Card>
      <CardHeader title="Business details" divided />
      {business.isPending ? (
        <div className="p-6">
          <Skeleton className="h-64 w-full rounded-inner" />
        </div>
      ) : (
        <form
          className="flex flex-col gap-5 px-6 py-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty) save.mutate({ projectId, ...draft });
          }}
        >
          <p className="text-[13px] text-dim">
            {canEdit
              ? "Used across the hub: templates and appointments in Leads, your review page, and emails sent on your behalf."
              : "Only the site owner can change this in Settings."}
          </p>
          {canEdit && (
            <p className="rounded-inner border border-line bg-canvas px-4 py-3 text-[13px] text-dim">
              Don&apos;t want to type these? Find your business under{" "}
              <a href="#google-listing" className="font-medium text-coral-text underline-offset-2 hover:underline">
                Google listing
              </a>{" "}
              below and every field fills in from Google.
            </p>
          )}
          <Field label="Business name" hint="The name customers know you by.">
            <Input
              value={draft.name}
              maxLength={BUSINESS_LIMITS.name}
              placeholder="Acme Plumbing"
              disabled={!canEdit}
              onChange={set("name")}
              aria-invalid={nameChanged && nameCheck.taken}
            />
            <NameLinkHint check={nameCheck} />
          </Field>
          <Field label="Phone" optional>
            <Input
              type="tel"
              value={draft.phone}
              maxLength={BUSINESS_LIMITS.phone}
              placeholder="(555) 123-4567"
              disabled={!canEdit}
              onChange={set("phone")}
              className="max-w-xs"
            />
          </Field>
          <Field label="Address" optional hint="Appointments booked from Leads default to it.">
            <Input
              value={draft.address}
              maxLength={BUSINESS_LIMITS.address}
              placeholder="123 Main St, Orlando, FL 32801"
              disabled={!canEdit}
              onChange={set("address")}
            />
          </Field>
          <Field label="Opening hours" optional hint="One line per day works best.">
            <Textarea
              rows={3}
              value={draft.hours}
              maxLength={BUSINESS_LIMITS.hours}
              placeholder={"Mon to Fri, 9am to 5pm\nSat, 10am to 2pm"}
              disabled={!canEdit}
              onChange={set("hours")}
            />
          </Field>
          <Field label="Main category" optional hint="As on Google, e.g. Website designer. Ranking checks every listing against these details.">
            <Input
              value={draft.businessCategory}
              maxLength={BUSINESS_LIMITS.businessCategory}
              placeholder="Plumber"
              disabled={!canEdit}
              onChange={set("businessCategory")}
              className="max-w-sm"
            />
          </Field>
          <Field label="Short bio" optional hint="One or two lines. Most listing sites allow 160 characters.">
            <Textarea
              rows={2}
              value={draft.shortBio}
              maxLength={BUSINESS_LIMITS.shortBio}
              disabled={!canEdit}
              onChange={set("shortBio")}
            />
          </Field>
          <Field label="Description" optional hint="The longer one. Google allows 750 characters.">
            <Textarea
              rows={4}
              value={draft.description}
              maxLength={BUSINESS_LIMITS.description}
              disabled={!canEdit}
              onChange={set("description")}
            />
          </Field>
          <Field label="Service area" optional hint="The towns you serve, comma separated.">
            <Input
              value={draft.serviceArea}
              maxLength={BUSINESS_LIMITS.serviceArea}
              placeholder="Jacksonville, St. Johns County, Orange Park"
              disabled={!canEdit}
              onChange={set("serviceArea")}
            />
          </Field>
          {canEdit && (
            <div>
              <Button type="submit" variant="primary" disabled={!dirty || save.isPending || (nameChanged && (nameCheck.taken || nameCheck.checking))}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );
}
