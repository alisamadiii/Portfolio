import { Download, ExternalLink, Image, Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge } from "../components/ds/badge";
import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { KpiGrid } from "../components/ds/misc";
import type { PostAuditData } from "../content/jobs";
import { downloadCsv } from "../lib/csv";
import type { AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

const DASH = "—";
const DAY = 86400000;

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(a) - Date.parse(b)) / DAY);
}

export function PostReport({ rec }: { rec: AuditRecord }) {
  const p = rec.place!;
  const data = rec.data as PostAuditData;
  if (data.status === "collecting")
    return (
      <>
        <PageHeader title={p.name} suffix="Post audit" />
        <Card className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-dim">
          <Loader2 className="size-4 animate-spin" /> Reading posts in the other tab…
        </Card>
      </>
    );
  const posts = data.posts ?? [];
  const dated = posts.filter((x) => x.date).sort((a, b) => b.date!.localeCompare(a.date!));
  const latest = dated[0]?.date ?? null;
  const daysSince = latest ? Math.max(0, Math.round((Date.now() - Date.parse(latest)) / DAY)) : null;
  const gaps = dated.slice(1).map((x, i) => daysBetween(dated[i]!.date!, x.date!));
  const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
  const last90 = dated.filter((x) => Date.now() - Date.parse(x.date!) <= 90 * DAY).length;
  const ctas = new Map<string, number>();
  posts.forEach((x) => ctas.set(x.cta ?? "No button", (ctas.get(x.cta ?? "No button") ?? 0) + 1));

  const months: { label: string; count: number }[] = [];
  const now = new Date();
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.toISOString().slice(0, 7);
    months.push({ label: d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }), count: dated.filter((x) => x.date!.startsWith(key)).length });
  }

  return (
    <>
      <PageHeader
        title={p.name}
        suffix="Post audit"
        text={`${posts.length} most recent posts read · ${new Date(rec.createdAt).toLocaleString("en-US")}`}
        actions={
          <Button
            icon={<Download className="size-4" />}
            disabled={!posts.length}
            onClick={() =>
              downloadCsv(`posts-${p.name.replace(/\W+/g, "-")}.csv`, [
                ["Date", "Shown as", "Button", "Link", "Images", "Text"],
                ...posts.map((x) => [x.date, x.when, x.cta, x.ctaUrl, x.images, x.text]),
              ])
            }
          >
            Export CSV
          </Button>
        }
      />
      {data.status === "error" && <Card className="px-6 py-5 text-sm text-danger">The post scrape failed: {data.error}</Card>}
      {!posts.length && data.status === "done" && <Card className="px-6 py-10 text-center text-sm text-dim">No posts found on this profile.</Card>}
      {posts.length > 0 && (
        <>
          <KpiGrid
            items={[
              { label: "Last post", value: latest ? new Date(latest).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : DASH, sub: daysSince != null ? `${daysSince} days ago` : undefined },
              { label: "Posts, last 90 days", value: String(last90) },
              { label: "Average gap", value: avgGap != null ? `${avgGap.toFixed(1)} days` : DASH, sub: "Between the posts read" },
              { label: "With an image", value: `${Math.round((posts.filter((x) => x.images > 0).length / posts.length) * 100)}%` },
            ]}
          />
          <div className="grid grid-cols-[2fr_1fr] gap-6 max-lg:grid-cols-1">
            <Card>
              <CardHeader title="Posts per month" divided action={<span className="text-[13px] text-dim">Last 24 months</span>} />
              <div className="h-[220px] px-4 py-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={months} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid vertical={false} stroke="var(--color-divider)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-dim)" }} tickLine={false} axisLine={false} interval={2} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--color-dim)" }} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: "var(--color-subtle)" }} contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--color-line)" }} />
                    <Bar dataKey="count" name="Posts" fill="var(--color-coral)" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardHeader title="Buttons used" divided />
              <div className="flex flex-col gap-2 px-6 py-5 text-[13px]">
                {[...ctas].sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <span className="text-ink-3">{k}</span>
                    <span className="font-medium text-ink">{v}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <Card className="overflow-hidden">
            <CardHeader title="Posts" divided />
            {posts.map((x) => (
              <div key={x.id} className="flex flex-col gap-1.5 border-b border-divider px-6 py-4 last:border-b-0">
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-medium text-ink">{x.date ? new Date(x.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : x.when || DASH}</span>
                  {x.cta && <Badge tone="coral">{x.cta}</Badge>}
                  {x.images > 0 && (
                    <span className="inline-flex items-center gap-1 text-faint">
                      <Image className="size-3.5" /> {x.images}
                    </span>
                  )}
                  {x.ctaUrl && (
                    <a href={x.ctaUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-coral-text hover:text-coral-deep">
                      Link <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                <p className="whitespace-pre-line text-sm text-ink-3">{x.text || DASH}</p>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
