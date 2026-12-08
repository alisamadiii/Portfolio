import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Play } from "lucide-react";

import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { Field, Input, Select } from "../components/ds/field";
import { KpiGrid } from "../components/ds/misc";
import { cn } from "../lib/cn";
import { send } from "../lib/messages";
import { gridPoints, rankSearchUrl, type RankCheck, type RankData } from "../lib/rank";
import { saveAudit, type AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

function tone(c: RankCheck) {
  if (c.status !== "done") return "bg-subtle text-faint";
  if (c.rank == null) return "bg-danger-soft text-danger";
  if (c.rank <= 3) return "bg-success-soft text-success-text";
  if (c.rank <= 10) return "bg-warning-soft text-ink-3";
  return "bg-danger-soft text-danger";
}

export function RankReport({ rec }: { rec: AuditRecord }) {
  const p = rec.place!;
  const data = rec.data as Partial<RankData>;
  const [keyword, setKeyword] = useState(data.keyword ?? p.categories[0] ?? "");
  const [size, setSize] = useState(String(data.size ?? 3));
  const [spacing, setSpacing] = useState(String(data.spacingMiles ?? 1));
  const running = useRef(false);
  const checks = data.checks ?? [];
  const pending = checks.findIndex((c) => c.status === "pending");
  const active = checks.some((c) => c.status === "running");

  async function start() {
    if (p.lat == null || p.lng == null) return;
    const pts = gridPoints(p.lat, p.lng, Number(size), Number(spacing));
    await saveAudit<RankData>({
      ...(rec as AuditRecord<RankData>),
      data: {
        keyword,
        size: Number(size),
        spacingMiles: Number(spacing),
        checks: pts.map((pt) => ({ ...pt, status: "pending", rank: null, total: 0, top: [] })),
      },
    });
  }

  // One background tab at a time: open the next pending point when the last one reported.
  useEffect(() => {
    if (pending < 0 || active || running.current || !data.keyword) return;
    running.current = true;
    const c = checks[pending]!;
    const next = structuredClone(rec) as AuditRecord<RankData>;
    next.data.checks[pending]!.status = "running";
    saveAudit(next)
      .then(() =>
        send({
          type: "open-job",
          url: rankSearchUrl(data.keyword!, c.lat, c.lng),
          active: false,
          job: { kind: "rank", auditId: rec.id, checkIndex: pending, featureId: p.featureId, name: p.name },
        })
      )
      .finally(() => {
        running.current = false;
      });
  }, [pending, active, data.keyword, checks, rec, p.featureId, p.name]);

  const done = checks.filter((c) => c.status === "done");
  const ranked = done.filter((c) => c.rank != null).map((c) => c.rank!);
  const n = data.size ?? 3;
  const center = checks[Math.floor(checks.length / 2)];

  return (
    <>
      <PageHeader title={p.name} suffix="Rank check" text="Ranks on Google Maps for a keyword, searched from points around the business." />
      <Card>
        <div className="flex flex-wrap items-end gap-4 px-6 py-5">
          <Field label="Keyword" className="min-w-[260px] flex-1">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="dentist" />
          </Field>
          <Field label="Grid" className="w-32">
            <Select value={size} onChange={(e) => setSize(e.target.value)}>
              <option value="1">1 point</option>
              <option value="3">3 × 3</option>
              <option value="5">5 × 5</option>
            </Select>
          </Field>
          <Field label="Spacing" className="w-32">
            <Select value={spacing} onChange={(e) => setSpacing(e.target.value)} disabled={size === "1"}>
              {["0.5", "1", "2", "3", "5"].map((s) => (
                <option key={s} value={s}>
                  {s} mi
                </option>
              ))}
            </Select>
          </Field>
          <Button variant="primary" icon={<Play className="size-4" />} disabled={!keyword.trim() || p.lat == null || (pending >= 0 && done.length < checks.length)} onClick={start}>
            Run
          </Button>
        </div>
      </Card>
      {checks.length > 0 && (
        <>
          <KpiGrid
            items={[
              { label: "Points checked", value: `${done.length} of ${checks.length}` },
              { label: "At the business", value: center?.status === "done" ? (center.rank ? `#${center.rank}` : "Not in top 20") : "—" },
              { label: "Average rank", value: ranked.length ? (ranked.reduce((a, b) => a + b, 0) / ranked.length).toFixed(1) : "—", sub: "Points where it shows up" },
              { label: "In the top 3", value: done.length ? `${ranked.filter((r) => r <= 3).length} of ${done.length}` : "—" },
            ]}
          />
          <Card>
            <CardHeader title={`“${data.keyword}”`} divided action={<span className="text-[13px] text-dim">North is up · {data.spacingMiles} mi apart</span>} />
            <div className="flex flex-wrap gap-8 px-6 py-6">
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n}, 56px)` }}>
                {checks.map((c, i) => (
                  <a
                    key={i}
                    href={rankSearchUrl(data.keyword!, c.lat, c.lng)}
                    target="_blank"
                    rel="noreferrer"
                    title={`${c.label}${c.top.length ? `\nTop 3: ${c.top.join(", ")}` : ""}`}
                    className={cn("flex size-14 items-center justify-center rounded-inner text-[15px] font-semibold", tone(c), i === Math.floor(checks.length / 2) && "ring-2 ring-ink")}
                  >
                    {c.status === "running" ? <Loader2 className="size-4 animate-spin" /> : c.status === "done" ? (c.rank ?? "20+") : "·"}
                  </a>
                ))}
              </div>
              <div className="min-w-[280px] flex-1">
                <table className="w-full text-left text-[13px]">
                  <thead className="text-xs text-dim">
                    <tr className="border-b border-divider">
                      <th className="py-2 font-medium">Point</th>
                      <th className="py-2 font-medium">Rank</th>
                      <th className="py-2 font-medium">Top 3 there</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((c, i) => (
                      <tr key={i} className="border-b border-divider last:border-b-0">
                        <td className="py-2 pr-3 text-ink">{c.label}</td>
                        <td className="py-2 pr-3 font-medium text-ink">{c.status === "done" ? (c.rank ? `#${c.rank}` : "20+") : c.status === "running" ? "Checking" : "—"}</td>
                        <td className="py-2 pr-3 text-dim">{c.top.join(", ") || "—"}</td>
                        <td className="py-2">
                          <a href={rankSearchUrl(data.keyword!, c.lat, c.lng)} target="_blank" rel="noreferrer" aria-label="Open this search" className="text-faint hover:text-ink">
                            <ExternalLink className="size-3.5" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
