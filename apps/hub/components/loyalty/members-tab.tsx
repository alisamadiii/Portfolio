"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Search, Stamp } from "lucide-react";
import Link from "next/link";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { Input } from "@/components/ds/ui/field";
import { EmptyState, KpiGrid } from "@/components/ds/ui/misc";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

type Member = RouterOutputs["loyalty"]["members"]["list"]["rows"][number];

/** Everyone who joined, with their stamps. Each row opens the person in Inbox. */
export function MembersTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const q = useQuery({ ...trpc.loyalty.members.list.queryOptions({ projectId, search: search.trim() || undefined, page }), placeholderData: keepPreviousData });

  if (q.isPending) return <Skeleton className="h-[420px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load members.")}</p>;
  const d = q.data;

  const columns: Column<Member>[] = [
    {
      key: "name",
      header: "Name",
      width: "minmax(180px, 1.4fr)",
      cell: (m) => (
        <span className="flex min-w-0 flex-col">
          {m.leadId ? (
            <Link href={`/inbox?c=lead-${m.leadId}`} className="truncate font-medium text-ink hover:text-coral-text">
              {m.name}
            </Link>
          ) : (
            <span className="truncate font-medium text-ink">{m.name}</span>
          )}
          <span className="truncate text-xs text-dim">{m.email}</span>
        </span>
      ),
    },
    { key: "phone", header: "Phone", width: "minmax(120px, 1fr)", cell: (m) => m.phone ?? "—" },
    {
      key: "stamps",
      header: "Stamps",
      width: "100px",
      cell: (m) => (
        <span className={m.stamps >= d.required ? "font-medium text-coral-text" : undefined}>
          {Math.min(m.stamps, d.required)}/{d.required}
        </span>
      ),
    },
    { key: "rewards", header: "Rewards used", width: "110px", cell: (m) => m.rewardsRedeemed },
    { key: "last", header: "Last visit", width: "130px", cell: (m) => (m.lastStampAt ? `${formatDistanceToNowStrict(new Date(m.lastStampAt))} ago` : "—") },
    { key: "joined", header: "Joined", width: "130px", cell: (m) => `${formatDistanceToNowStrict(new Date(m.createdAt))} ago` },
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiGrid
        items={[
          { label: "Members", value: d.total.toLocaleString("en-US") },
          { label: "Joined, last 30 days", value: d.last30.joins.toLocaleString("en-US") },
          { label: "Stamps, last 30 days", value: d.last30.stamps.toLocaleString("en-US") },
          { label: "Rewards given, last 30 days", value: d.last30.redeems.toLocaleString("en-US") },
        ]}
      />
      <Card>
        <div className="flex items-center gap-2 border-b border-divider px-6 py-3">
          <Search className="size-4 text-faint" aria-hidden />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder="Search name, email, phone or card code"
            className="h-8 border-0 px-0 focus:ring-0"
          />
        </div>
        <DataTable
          columns={columns}
          rows={d.rows}
          rowKey={(m) => m.id}
          empty={
            <EmptyState
              icon={<Stamp className="size-5" />}
              title={search ? "No one matches" : "No members yet"}
              text={search ? "Try another name or email." : "Share your sign-up link or put the poster on the counter. New members show up here."}
            />
          }
        />
        {(page > 0 || d.hasMore) && (
          <div className="flex justify-end gap-2 border-t border-divider px-6 py-3">
            <Button size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button size="sm" disabled={!d.hasMore} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
