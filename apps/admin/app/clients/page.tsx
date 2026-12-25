"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { parseAsJson, parseAsString, useQueryState } from "nuqs";

import { Button } from "@workspace/ui/components/button";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { useTRPC } from "@workspace/trpc/client";
import {
  LEAD_TRACKER_STATUS_META,
  LEAD_TRACKER_STATUSES,
} from "@workspace/trpc/lib/lead-tracker/shared";
import {
  DEFAULT_LEAD_FILTERS,
  DEFAULT_LEAD_LAYOUT,
  filterLeads,
  nextLeadSort,
  normalizeLeadLayout,
  parseLeadFilters,
  parseLeadSort,
  serializeLeadSort,
  sortLeads,
  type LeadColumnLayout,
} from "@workspace/trpc/lib/lead-tracker/view-shared";

import { AdminDataTable } from "@/components/admin-table";
import { AddLeadDialog } from "@/components/clients/add-lead-dialog";
import { LeadSheet } from "@/components/clients/lead-sheet";
import {
  ClientsToolbar,
  type SelectOptions,
} from "@/components/clients/toolbar";
import { Content } from "@/components/content-admin";

import { columns, type ClientsTableMeta } from "./columns";

const LAYOUT_KEY = "admin.clients.columns.v1";
const PAGE_SIZE = 100;

/** Which columns show and in what order, kept in this browser only. */
const useColumnLayout = () => {
  const [layout, setLayout] = useState<LeadColumnLayout>(DEFAULT_LEAD_LAYOUT);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LAYOUT_KEY);
      if (saved) setLayout(normalizeLeadLayout(JSON.parse(saved)));
    } catch {
      // Private window or bad JSON: the default layout is fine.
    }
  }, []);

  const save = (next: LeadColumnLayout) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
    } catch {
      // Not saved; it still applies until the page reloads.
    }
  };

  return [layout, save] as const;
};

export default function ClientsPage() {
  const trpc = useTRPC();
  const { data, isLoading, error } = useQuery({
    ...trpc.leadTracker.list.queryOptions(),
    retry: false,
  });
  const settings = useQuery({
    ...trpc.leadTracker.settings.queryOptions(),
    enabled: !!data,
  });

  const [search, setSearch] = useQueryState("q", parseAsString.withDefault(""));
  const [filters, setFilters] = useQueryState(
    "f",
    parseAsJson(parseLeadFilters).withDefault(DEFAULT_LEAD_FILTERS)
  );
  const [sortParam, setSortParam] = useQueryState("sort", parseAsString);
  const [openId, setOpenId] = useQueryState("lead", parseAsString);
  const [layout, setLayout] = useColumnLayout();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [adding, setAdding] = useState(false);

  const sort = parseLeadSort(sortParam);
  const setSort = (next: typeof sort) => setSortParam(serializeLeadSort(next));

  const rows = useMemo(
    () => sortLeads(filterLeads(data ?? [], filters, search), sort),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, filters, search, sortParam]
  );
  const visible = useMemo(() => rows.slice(0, limit), [rows, limit]);

  const categories = useMemo(() => {
    const all = [
      ...(settings.data?.categories ?? []),
      ...(data ?? []).map((lead) => lead.category),
    ];
    return [...new Set(all)].sort((a, b) => a.localeCompare(b));
  }, [data, settings.data]);

  const options: SelectOptions = useMemo(
    () => ({
      status: LEAD_TRACKER_STATUSES.map((value) => ({
        value,
        label: LEAD_TRACKER_STATUS_META[value].label,
      })),
      category: categories.map((value) => ({ value, label: value })),
    }),
    [categories]
  );

  const meta: ClientsTableMeta = {
    sort,
    toggleSort: (fieldId) => setSort(nextLeadSort(sort, fieldId)),
  };

  const table = useReactTable({
    data: visible,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (lead) => lead.placeId,
    state: {
      columnOrder: layout.order,
      columnVisibility: Object.fromEntries(
        layout.hidden.map((id) => [id, false])
      ),
    },
    meta,
  });

  const openLead = data?.find((lead) => lead.placeId === openId) ?? null;
  const notConnected = error?.data?.code === "PRECONDITION_FAILED";
  const filtered =
    search.trim().length > 0 ||
    JSON.stringify(filters) !== JSON.stringify(DEFAULT_LEAD_FILTERS);

  return (
    <Content className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Clients</h1>
        {data && (
          <span className="text-num text-muted-foreground text-xs">
            {rows.length === data.length
              ? `${data.length} leads`
              : `${rows.length} of ${data.length} leads`}
          </span>
        )}
        <div className="flex-1" />
        <Button size="sm" disabled={!data} onClick={() => setAdding(true)}>
          <Plus /> Add lead
        </Button>
      </div>

      {notConnected ? (
        <div className="flex flex-col items-center gap-1 rounded-lg border px-6 py-16 text-center">
          <p className="font-medium">Lead Tracker is not connected</p>
          <p className="text-muted-foreground max-w-md text-sm">
            This page reads the leads the Agency app saves. Set
            LEAD_TRACKER_DATABASE_URL on the api and restart it.
          </p>
        </div>
      ) : isLoading ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : error ? (
        <div className="flex flex-col items-center gap-1 rounded-lg border px-6 py-16 text-center">
          <p className="font-medium">Could not load the leads</p>
          <p className="text-muted-foreground max-w-md text-sm">
            {error.message}
          </p>
        </div>
      ) : (
        <>
          <ClientsToolbar
            search={search}
            onSearch={(value) => setSearch(value || null)}
            filters={filters}
            onFilters={setFilters}
            sort={sort}
            onSort={setSort}
            layout={layout}
            onLayout={setLayout}
            options={options}
          />

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border px-6 py-16 text-center">
              <p className="text-muted-foreground text-sm">
                {data?.length ? "No leads match." : "No leads yet."}
              </p>
              {filtered && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch(null);
                    setFilters(null);
                  }}
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <AdminDataTable
              table={table}
              onRowClick={(row) => setOpenId(row.original.placeId)}
              footer={
                <>
                  <span className="text-num">
                    Showing {visible.length} of {rows.length}
                  </span>
                  {rows.length > visible.length && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setLimit(limit + PAGE_SIZE)}
                    >
                      Show {Math.min(PAGE_SIZE, rows.length - visible.length)}{" "}
                      more
                    </Button>
                  )}
                </>
              }
            />
          )}
        </>
      )}

      <LeadSheet
        lead={openLead}
        categories={categories}
        onClose={() => setOpenId(null)}
      />

      {adding && (
        <AddLeadDialog
          categories={categories}
          onClose={() => setAdding(false)}
          onAdded={(placeId) => {
            setAdding(false);
            setOpenId(placeId);
          }}
        />
      )}
    </Content>
  );
}
