"use client";

import { Users } from "lucide-react";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { Card, CardHeader } from "@/components/ds/ui/card";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { EmptyState } from "@/components/ds/ui/misc";

type Competitor = RouterOutputs["localRank"]["getScan"]["competitors"][number];

/** Who takes the top spots across the grid in this scan. */
export function CompetitorsCard({ competitors, pointCount }: { competitors: Competitor[]; pointCount: number }) {
  const columns: Column<Competitor>[] = [
    { key: "title", header: "Business", cell: (c) => <span className="font-medium text-ink">{c.title}</span> },
    {
      key: "top3",
      header: "In top 3",
      align: "end",
      width: "110px",
      cell: (c) => `${c.top3Count} of ${pointCount}`,
    },
    { key: "avg", header: "Avg rank", align: "end", width: "90px", cell: (c) => `#${c.avgRank}` },
  ];
  return (
    <Card>
      <CardHeader title="Who ranks around you" divided />
      {competitors.length === 0 ? (
        <EmptyState icon={<Users className="size-5" />} title="No competitors yet" text="Run a scan to see who ranks around you." />
      ) : (
        <DataTable columns={columns} rows={competitors} rowKey={(c) => c.key} minWidth={320} />
      )}
    </Card>
  );
}
