import { useMemo, useState } from "react";
import { Download, ExternalLink, Star } from "lucide-react";

import { Badge } from "../components/ds/badge";
import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { KpiGrid } from "../components/ds/misc";
import { SegmentedTabs } from "../components/ds/tabs";
import type { LocalScanData, ScanRow } from "../content/local-scan";
import { cn } from "../lib/cn";
import { downloadCsv } from "../lib/csv";
import type { AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

const DASH = "—";

function avg(xs: number[]) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/** Category → how many of the scanned profiles use it (primary / any). */
export function categoryUsage(rows: ScanRow[]) {
  const m = new Map<string, { primary: number; any: number }>();
  for (const r of rows) {
    r.place?.categories.forEach((c, i) => {
      const e = m.get(c) ?? { primary: 0, any: 0 };
      e.any++;
      if (i === 0) e.primary++;
      m.set(c, e);
    });
  }
  return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.any - a.any || b.primary - a.primary);
}

export function LocalScanReport({ rec }: { rec: AuditRecord }) {
  const data = rec.data as LocalScanData;
  const [filter, setFilter] = useState("organic");
  const organic = data.rows.filter((r) => !r.sponsored);
  const rows = filter === "organic" ? organic : data.rows;
  const usage = useMemo(() => categoryUsage(organic), [organic]);

  const reviews = organic.map((r) => r.place?.reviewCount).filter((n): n is number => n != null);
  const ratings = organic.map((r) => r.place?.rating).filter((n): n is number => n != null);
  const cats = organic.map((r) => r.place?.categories.length).filter((n): n is number => n != null);
  const fmt = (n: number | null, d = 0) => (n == null ? DASH : n.toLocaleString("en-US", { maximumFractionDigits: d }));

  function exportCsv() {
    downloadCsv(`local-scan-${data.query.replace(/\W+/g, "-")}.csv`, [
      ["Rank", "Sponsored", "Name", "Primary category", "All categories", "Rating", "Reviews", "Website", "Phone", "Address", "Claimed", "Place ID", "CID"],
      ...data.rows.map((r) => [
        r.sponsored ? "" : String(r.rank),
        r.sponsored ? "yes" : "",
        r.place?.name ?? r.name,
        r.place?.categories[0] ?? "",
        r.place?.categories.join("; ") ?? "",
        r.place?.rating ?? "",
        r.place?.reviewCount ?? "",
        r.place?.website ?? "",
        r.place?.phone ?? "",
        r.place?.address ?? "",
        r.place ? (r.place.claimed ? "yes" : "no") : "",
        r.place?.placeId ?? "",
        r.place?.cid ?? "",
      ]),
    ]);
  }

  return (
    <>
      <PageHeader
        title={`“${data.query || "Search"}”`}
        suffix="Local scan"
        text={`${organic.length} organic results${data.rows.length > organic.length ? ` and ${data.rows.length - organic.length} ads` : ""} · ${new Date(rec.createdAt).toLocaleString("en-US")}`}
        actions={
          <Button icon={<Download className="size-4" />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      />
      <KpiGrid
        items={[
          { label: "Average reviews", value: fmt(avg(reviews)) },
          { label: "Average rating", value: fmt(avg(ratings), 2) },
          { label: "Average categories", value: fmt(avg(cats), 1) },
          { label: "Claimed", value: `${organic.filter((r) => r.place?.claimed).length} of ${organic.length}` },
        ]}
      />
      <Card className="overflow-hidden">
        <CardHeader
          title="Profiles"
          divided
          action={
            <SegmentedTabs
              label="Filter"
              value={filter}
              onChange={setFilter}
              items={[
                { id: "organic", label: "Organic", count: organic.length },
                { id: "all", label: "With ads", count: data.rows.length },
              ]}
            />
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-[13px]">
            <thead className="bg-sidebar text-xs font-medium text-dim">
              <tr className="h-[38px] border-b border-divider">
                <th className="w-14 px-6 font-medium">Rank</th>
                <th className="px-3 font-medium">Business</th>
                <th className="px-3 font-medium">Categories</th>
                <th className="w-20 px-3 text-right font-medium">Rating</th>
                <th className="w-24 px-3 text-right font-medium">Reviews</th>
                <th className="w-24 px-3 font-medium">Status</th>
                <th className="w-10 px-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.url}-${i}`} className="border-b border-divider align-top last:border-b-0 hover:bg-sidebar">
                  <td className="px-6 py-3.5 font-semibold text-ink">{r.sponsored ? <Badge tone="warning">Ad</Badge> : r.rank}</td>
                  <td className="px-3 py-3.5">
                    <div className="font-medium text-ink">{r.place?.name ?? r.name}</div>
                    <div className="text-dim">{r.place?.address ?? DASH}</div>
                    {r.place?.website && (
                      <a href={r.place.website} target="_blank" rel="noreferrer" className="text-coral-text hover:text-coral-deep">
                        {new URL(r.place.website).hostname.replace(/^www\./, "")}
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {r.place?.categories.map((c, j) => (
                        <span
                          key={c}
                          className={cn(
                            "inline-flex h-[22px] items-center gap-1 rounded px-2 text-xs font-medium",
                            j === 0 ? "bg-coral-soft text-coral-deep" : "bg-badge-neutral text-ink-3"
                          )}
                        >
                          {j === 0 && <Star className="size-3 fill-current" />}
                          {c}
                        </span>
                      )) ?? DASH}
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-right text-ink">{r.place?.rating ?? DASH}</td>
                  <td className="px-3 py-3.5 text-right text-ink">{r.place?.reviewCount?.toLocaleString("en-US") ?? DASH}</td>
                  <td className="px-3 py-3.5">
                    {r.place ? r.place.claimed ? <Badge tone="success">Claimed</Badge> : <Badge tone="warning">Unclaimed</Badge> : DASH}
                  </td>
                  <td className="px-3 py-3.5">
                    <a href={r.url} target="_blank" rel="noreferrer" aria-label="Open on Google Maps" className="text-faint hover:text-ink">
                      <ExternalLink className="size-4" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Categories used by these profiles" divided />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="bg-sidebar text-xs text-dim">
              <tr className="h-[38px] border-b border-divider">
                <th className="px-6 font-medium">Category</th>
                <th className="w-40 px-3 text-right font-medium">As primary</th>
                <th className="w-40 px-6 text-right font-medium">Used by</th>
              </tr>
            </thead>
            <tbody>
              {usage.map((u) => (
                <tr key={u.name} className="h-11 border-b border-divider last:border-b-0">
                  <td className="px-6 font-medium text-ink">{u.name}</td>
                  <td className="px-3 text-right text-ink-3">{u.primary}</td>
                  <td className="px-6 text-right text-ink-3">
                    {u.any} of {organic.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
