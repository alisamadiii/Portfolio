"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPinned } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";

import { KpiGrid } from "@/components/ds/ui/misc";

import { SectionCard } from "./section-card";

/** Local Rank on Home: the latest average rank per keyword. */
export function LocalRankSection({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const data = useQuery(trpc.localRank.get.queryOptions({ projectId }, { retry: false, staleTime: 5 * 60_000 }));
  const keywords = data.data?.config?.keywords.slice(0, 3) ?? [];
  const latest = data.data?.latestByKeyword ?? {};
  const items = keywords.length
    ? keywords.map((k) => {
        const scan = latest[k];
        const done = scan?.status === "done";
        return {
          label: k,
          value: done && scan.avgRank != null ? `#${scan.avgRank}` : "—",
          sub: done && scan.top3Pct != null ? `Top 3 at ${Math.round(scan.top3Pct)}% of points` : undefined,
        };
      })
    : [{ label: "Average rank", value: "—" }];
  return (
    <SectionCard
      title="Local Rank"
      icon={<MapPinned className="size-4" strokeWidth={1.8} />}
      href="/local-rank"
      linkLabel="Open Local Rank"
      loading={data.isPending}
    >
      <KpiGrid bare dim={items.every((i) => i.value === "—")} items={items} />
    </SectionCard>
  );
}
