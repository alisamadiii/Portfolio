import { useMemo, useState } from "react";
import { Download, Loader2, Star } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { KpiGrid } from "../components/ds/misc";
import { SegmentedTabs } from "../components/ds/tabs";
import type { ReviewAuditData } from "../content/jobs";
import { downloadCsv } from "../lib/csv";
import type { Review } from "../lib/google/reviews-dom";
import { topPhrases, topWords } from "../lib/keywords";
import type { AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

const DASH = "—";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : DASH);

/** Reviews per month for the last `months` months (from approximate dates). */
export function perMonth(reviews: Review[], months = 24, now = new Date()) {
  const out: { month: string; label: string; count: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    out.push({ month: key, label: d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }), count: 0 });
  }
  const idx = new Map(out.map((o, i) => [o.month, i]));
  for (const r of reviews) {
    const i = r.approxDate ? idx.get(r.approxDate.slice(0, 7)) : undefined;
    if (i !== undefined) out[i]!.count++;
  }
  return out;
}

function Stars({ n }: { n: number | null }) {
  if (n == null) return <span className="text-faint">{DASH}</span>;
  return (
    <span className="inline-flex items-center gap-0.5 text-coral">
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={i < n ? "size-3.5 fill-current" : "size-3.5 text-line-strong"} />
      ))}
    </span>
  );
}

export function ReviewReport({ rec }: { rec: AuditRecord }) {
  const p = rec.place!;
  const data = rec.data as ReviewAuditData;
  const [filter, setFilter] = useState("all");
  const reviews = data.reviews ?? [];
  const texts = useMemo(() => reviews.map((r) => r.text).filter(Boolean), [reviews]);
  const words = useMemo(() => topWords(texts, 60), [texts]);
  const phrases = useMemo(() => topPhrases(texts, 30), [texts]);
  const months = useMemo(() => perMonth(reviews), [reviews]);

  if (data.status === "collecting")
    return (
      <>
        <PageHeader title={p.name} suffix="Review audit" />
        <Card className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-dim">
          <Loader2 className="size-4 animate-spin" /> Reading reviews in the other tab…
        </Card>
      </>
    );

  const n = reviews.length;
  const total = data.total ?? p.reviewCount ?? n;
  const replied = reviews.filter((r) => r.ownerReply).length;
  const last12 = months.slice(-12).reduce((s, m) => s + m.count, 0);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, count: reviews.filter((r) => r.rating === s).length }));
  const maxDist = Math.max(1, ...dist.map((d) => d.count));
  const negative = reviews.filter((r) => (r.rating ?? 5) <= 2);
  const shown = filter === "all" ? reviews : filter === "unreplied" ? reviews.filter((r) => !r.ownerReply) : reviews.filter((r) => String(r.rating) === filter);

  function exportCsv() {
    downloadCsv(`reviews-${p.name.replace(/\W+/g, "-")}.csv`, [
      ["Rating", "Date (approx.)", "When", "Author", "Local Guide", "Author reviews", "Photos", "Review", "Owner reply", "Reply when"],
      ...reviews.map((r) => [r.rating, r.approxDate, r.when, r.author, r.localGuide ? "yes" : "", r.authorReviews, r.photos, r.text, r.ownerReply, r.ownerReplyWhen]),
    ]);
  }

  return (
    <>
      <PageHeader
        title={p.name}
        suffix="Review audit"
        text={`${n.toLocaleString("en-US")} newest of ${total.toLocaleString("en-US")} reviews read${n < total ? " (stats below cover the reviews read)" : ""} · ${new Date(rec.createdAt).toLocaleString("en-US")}`}
        actions={
          <Button icon={<Download className="size-4" />} onClick={exportCsv} disabled={!n}>
            Export CSV
          </Button>
        }
      />
      {data.status === "error" && <Card className="px-6 py-5 text-sm text-danger">The review scrape failed: {data.error}</Card>}
      <KpiGrid
        items={[
          { label: "Rating", value: data.rating != null ? String(data.rating) : p.rating != null ? String(p.rating) : DASH, sub: `${total.toLocaleString("en-US")} reviews on Google` },
          { label: "Reviews, last 12 months", value: n ? String(last12) : DASH, sub: n ? `${(last12 / 12).toFixed(1)} per month` : undefined },
          { label: "Owner reply rate", value: pct(replied, n), sub: `${replied} of ${n} replied` },
          { label: "Negative (1–2 stars)", value: pct(negative.length, n), sub: `${negative.length} reviews, ${negative.filter((r) => !r.ownerReply).length} without a reply` },
        ]}
      />
      <div className="grid grid-cols-[1fr_2fr] gap-6 max-lg:grid-cols-1">
        <Card>
          <CardHeader title="Rating breakdown" divided />
          <div className="flex flex-col gap-2.5 px-6 py-5">
            {dist.map((d) => (
              <div key={d.s} className="flex items-center gap-3 text-[13px]">
                <span className="w-10 text-ink-3">{d.s} star</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-divider">
                  <div className="h-full rounded-full bg-coral" style={{ width: `${(d.count / maxDist) * 100}%` }} />
                </div>
                <span className="w-16 text-right text-ink-3">
                  {d.count} <span className="text-faint">{pct(d.count, n)}</span>
                </span>
              </div>
            ))}
            <div className="mt-2 border-t border-divider pt-3 text-[13px] text-dim">
              {pct(reviews.filter((r) => r.localGuide).length, n)} from Local Guides · {pct(reviews.filter((r) => r.photos > 0).length, n)} with photos · {pct(reviews.filter((r) => !r.text).length, n)} rating only
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Reviews per month" divided action={<span className="text-[13px] text-dim">Last 24 months, dates are approximate</span>} />
          <div className="h-[220px] px-4 py-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke="var(--color-divider)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-dim)" }} tickLine={false} axisLine={false} interval={2} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--color-dim)" }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "var(--color-subtle)" }} contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--color-line)" }} />
                <Bar dataKey="count" name="Reviews" fill="var(--color-coral)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="grid grid-cols-2 gap-6 max-lg:grid-cols-1">
        <Card>
          <CardHeader title="Top words" divided />
          <div className="flex flex-wrap gap-1.5 px-6 py-5">
            {words.length ? words.map((w) => (
              <span key={w.term} className="inline-flex h-[22px] items-center gap-1 rounded bg-badge-neutral px-2 text-xs font-medium text-ink-3">
                {w.term} <span className="text-faint">{w.count}</span>
              </span>
            )) : <span className="text-[13px] text-dim">{DASH}</span>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Top phrases" divided />
          <div className="flex flex-wrap gap-1.5 px-6 py-5">
            {phrases.length ? phrases.map((w) => (
              <span key={w.term} className="inline-flex h-[22px] items-center gap-1 rounded bg-coral-soft px-2 text-xs font-medium text-coral-deep">
                {w.term} <span className="opacity-70">{w.count}</span>
              </span>
            )) : <span className="text-[13px] text-dim">{DASH}</span>}
          </div>
        </Card>
      </div>
      <Card className="overflow-hidden">
        <CardHeader
          title="Reviews"
          divided
          action={
            <SegmentedTabs
              label="Filter"
              value={filter}
              onChange={setFilter}
              items={[
                { id: "all", label: "All", count: n },
                { id: "unreplied", label: "No reply", count: n - replied },
                ...[5, 4, 3, 2, 1].map((s) => ({ id: String(s), label: `${s}★`, count: dist.find((d) => d.s === s)!.count })),
              ]}
            />
          }
        />
        {shown.slice(0, 300).map((r) => (
          <div key={r.id} className="flex flex-col gap-1.5 border-b border-divider px-6 py-4 last:border-b-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <Stars n={r.rating} />
              <span className="font-medium text-ink">{r.author}</span>
              <span className="text-dim">{r.authorMeta}</span>
              <span className="text-faint">
                {r.when}
                {r.edited ? " · edited" : ""}
                {r.photos ? ` · ${r.photos} photo${r.photos > 1 ? "s" : ""}` : ""}
              </span>
            </div>
            {r.text ? <p className="whitespace-pre-line text-sm text-ink-3">{r.text}</p> : <p className="text-[13px] text-faint">Rating only, no text.</p>}
            {r.ownerReply && (
              <div className="mt-1 rounded-inner bg-sidebar px-4 py-2.5 text-[13px] text-ink-3">
                <span className="font-medium text-ink">Owner reply</span>
                {r.ownerReplyWhen ? <span className="text-faint"> · {r.ownerReplyWhen}</span> : null}
                <p className="mt-0.5 whitespace-pre-line">{r.ownerReply}</p>
              </div>
            )}
          </div>
        ))}
        {shown.length > 300 && <div className="px-6 py-3 text-[13px] text-dim">Showing 300 of {shown.length}. Export CSV for all.</div>}
      </Card>
    </>
  );
}
