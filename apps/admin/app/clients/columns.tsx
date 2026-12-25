"use client";

import { ColumnDef } from "@tanstack/react-table";
import { format, parseISO } from "date-fns";
import { ArrowDown, ArrowUp, ExternalLink, Star } from "lucide-react";

import { Checkbox } from "@workspace/ui/components/checkbox";
import { cn } from "@workspace/ui/lib/utils";

import {
  LEAD_FIELDS,
  type LeadField,
  type LeadSort,
} from "@workspace/trpc/lib/lead-tracker/view-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { StatusSelect } from "@/components/clients/status-select";
import { useUpdateLead } from "@/components/clients/use-update-lead";

export type Lead = RouterOutputs["leadTracker"]["list"][number];

export type ClientsTableMeta = {
  sort: LeadSort | null;
  toggleSort: (fieldId: string) => void;
};

export const formatLeadDate = (value: string | null) =>
  value ? format(parseISO(value), "MMM d, yyyy") : null;

const Dash = () => <span className="text-muted-foreground">—</span>;

/** Stops a click on a control inside a row from opening the side panel. */
const NoRowClick = ({ children }: { children: React.ReactNode }) => (
  <div className="inline-flex" onClick={(e) => e.stopPropagation()}>
    {children}
  </div>
);

const SortHeader = ({
  field,
  meta,
}: {
  field: LeadField;
  meta?: ClientsTableMeta;
}) => {
  const dir = meta?.sort?.field === field.id ? meta.sort.dir : null;
  return (
    <button
      type="button"
      onClick={() => meta?.toggleSort(field.id)}
      className={cn(
        "hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap transition-colors",
        dir && "text-foreground"
      )}
    >
      {field.label}
      {dir === "asc" && <ArrowUp className="size-3" />}
      {dir === "desc" && <ArrowDown className="size-3" />}
    </button>
  );
};

const DesignReadyCell = ({ lead }: { lead: Lead }) => {
  const update = useUpdateLead();
  return (
    <NoRowClick>
      <Checkbox
        aria-label={`Design ready for ${lead.name}`}
        checked={lead.designReady}
        onCheckedChange={(checked) =>
          update.mutate({
            placeId: lead.placeId,
            patch: { designReady: checked === true },
          })
        }
      />
    </NoRowClick>
  );
};

const LinkCell = ({ href }: { href: string | null }) =>
  href ? (
    <NoRowClick>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs"
      >
        Open <ExternalLink className="size-3" />
      </a>
    </NoRowClick>
  ) : (
    <Dash />
  );

const renderCell = (field: LeadField, lead: Lead) => {
  switch (field.id) {
    case "name":
      return (
        <span className="block max-w-64 truncate font-medium">{lead.name}</span>
      );
    case "status":
      return (
        <NoRowClick>
          <StatusSelect
            placeId={lead.placeId}
            name={lead.name}
            status={lead.status}
          />
        </NoRowClick>
      );
    case "category":
      return (
        <span className="whitespace-nowrap capitalize">{lead.category}</span>
      );
    case "rating":
      return lead.rating ? (
        <span className="text-num inline-flex items-center gap-1">
          <Star className="text-muted-foreground size-3" />
          {lead.rating.toFixed(1)}
        </span>
      ) : (
        <Dash />
      );
    case "distanceMiles":
      return lead.distanceMiles == null ? (
        <Dash />
      ) : (
        <span className="text-num whitespace-nowrap">
          {lead.distanceMiles.toFixed(1)} mi
        </span>
      );
    case "designReady":
      return <DesignReadyCell lead={lead} />;
    case "reviewLink":
      return <LinkCell href={lead.reviewLink} />;
    case "googleMapsUrl":
      return <LinkCell href={lead.googleMapsUrl} />;
  }

  const value = field.value(lead);
  if (value == null || value === "") return <Dash />;
  if (field.type === "date") {
    return (
      <span className="text-muted-foreground whitespace-nowrap">
        {formatLeadDate(String(value))}
      </span>
    );
  }
  if (field.type === "number") {
    return <span className="text-num">{Number(value).toLocaleString()}</span>;
  }
  return (
    <span className="text-muted-foreground block max-w-56 truncate">
      {String(value)}
    </span>
  );
};

/** One column per Lead Tracker field; the page decides which show and in what order. */
export const columns: ColumnDef<Lead>[] = LEAD_FIELDS.map((field) => ({
  id: field.id,
  header: ({ table }) => (
    <SortHeader
      field={field}
      meta={table.options.meta as ClientsTableMeta | undefined}
    />
  ),
  cell: ({ row }) => renderCell(field, row.original),
}));
