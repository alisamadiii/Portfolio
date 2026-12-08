import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Search, Star } from "lucide-react";

import ALL from "../data/gbp-categories.json";
import { Card, CardHeader } from "../components/ds/card";
import { Input } from "../components/ds/field";
import type { LocalScanData } from "../content/local-scan";
import { listAudits } from "../lib/storage";
import { categoryUsage } from "./local-scan";
import { PageHeader } from "./shell";

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Ranks the full list for a query: exact, starts-with, contains, then shared words. */
export function searchCategories(q: string, all: string[] = ALL): string[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const qw = words(s);
  return all
    .map((c) => {
      const l = c.toLowerCase();
      let score = 0;
      if (l === s) score = 100;
      else if (l.startsWith(s)) score = 80;
      else if (l.includes(s)) score = 60;
      else {
        const shared = words(l).filter((w) => qw.some((x) => w.startsWith(x) || x.startsWith(w))).length;
        score = shared ? 20 + shared * 10 : 0;
      }
      return { c, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.localeCompare(b.c))
    .map((x) => x.c);
}

function CopyChip({ name, primary }: { name: string; primary?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(name);
        setDone(true);
        setTimeout(() => setDone(false), 1000);
      }}
      title="Copy"
      className={
        "inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[13px] font-medium " +
        (primary ? "bg-coral-soft text-coral-deep" : "bg-badge-neutral text-ink-3 hover:bg-hover")
      }
    >
      {primary && <Star className="size-3 fill-current" />}
      {name}
      {done ? <Check className="size-3 text-success" /> : <Copy className="size-3 opacity-40" />}
    </button>
  );
}

export function CategoriesPage({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [seen, setSeen] = useState<ReturnType<typeof categoryUsage>>([]);
  const results = useMemo(() => searchCategories(q).slice(0, 120), [q]);

  useEffect(() => {
    // Categories competitors actually use, from every local scan you've run.
    listAudits().then((list) => {
      const rows = list.filter((a) => a.kind === "local-scan").flatMap((a) => (a.data as LocalScanData).rows.filter((r) => !r.sponsored));
      setSeen(categoryUsage(rows));
    });
  }, []);

  const related = q ? seen.filter((s) => searchCategories(q, [s.name]).length) : [];

  return (
    <>
      <PageHeader title="Category finder" text={`Search all ${ALL.length.toLocaleString("en-US")} Google Business Profile categories. Click one to copy it.`} />
      <Card>
        <div className="flex items-center gap-2 px-6 py-5">
          <Search className="size-4 text-dim" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Dentist, roofing, hair salon…" className="max-w-md" />
          <span className="text-[13px] text-dim">{q ? `${results.length}${results.length === 120 ? "+" : ""} matches` : ""}</span>
        </div>
        {results.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-divider px-6 py-5">
            {results.map((c) => (
              <CopyChip key={c} name={c} />
            ))}
          </div>
        )}
      </Card>
      {seen.length > 0 && (
        <Card>
          <CardHeader
            title={q ? "Competitors in your scans use" : "Categories in your local scans"}
            divided
            action={<span className="text-[13px] text-dim">Star = used as primary</span>}
          />
          <div className="flex flex-wrap gap-1.5 px-6 py-5">
            {(q ? related : seen).slice(0, 80).map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1">
                <CopyChip name={s.name} primary={s.primary > 0} />
                <span className="text-xs text-faint">{s.any}</span>
              </span>
            ))}
            {q && !related.length && <span className="text-[13px] text-dim">None of your scans used a matching category.</span>}
          </div>
        </Card>
      )}
    </>
  );
}
