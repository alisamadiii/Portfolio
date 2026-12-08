import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, Loader2, RefreshCw, XCircle } from "lucide-react";

import { Button, ButtonAnchor } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { KpiGrid } from "../components/ds/misc";
import { send, type FetchTextResult } from "../lib/messages";
import { updateAudit, type AuditRecord } from "../lib/storage";
import { auditWebsite, score, type Check, type CheckStatus } from "../lib/website-audit";
import { PageHeader } from "./shell";

type Psi = { performance: number | null; lcp: string | null; cls: string | null; tbt: string | null; error?: string };
type WebsiteData = { checks?: Check[]; finalUrl?: string; psi?: Psi | null; error?: string };

const fetchText = (url: string) => send<FetchTextResult>({ type: "fetch-text", url });

async function exists(url: string) {
  const r = await fetchText(url);
  return r.ok && !/<html/i.test(r.text.slice(0, 500));
}

async function runPsi(url: string): Promise<Psi> {
  const api = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance`;
  const r = await fetchText(api);
  try {
    const j = JSON.parse(r.text);
    if (j.error) return { performance: null, lcp: null, cls: null, tbt: null, error: j.error.message };
    const a = j.lighthouseResult.audits;
    return {
      performance: Math.round(j.lighthouseResult.categories.performance.score * 100),
      lcp: a["largest-contentful-paint"]?.displayValue ?? null,
      cls: a["cumulative-layout-shift"]?.displayValue ?? null,
      tbt: a["total-blocking-time"]?.displayValue ?? null,
    };
  } catch {
    return { performance: null, lcp: null, cls: null, tbt: null, error: "PageSpeed Insights did not answer." };
  }
}

const ICON: Record<CheckStatus, ReactNode> = {
  pass: <CheckCircle2 className="size-4 text-success" />,
  warn: <CircleAlert className="size-4 text-warning" />,
  fail: <XCircle className="size-4 text-danger" />,
  info: <Info className="size-4 text-faint" />,
};

export function WebsiteAudit({ rec }: { rec: AuditRecord }) {
  const p = rec.place!;
  const data = (rec.data ?? {}) as WebsiteData;
  const [running, setRunning] = useState(false);

  async function run() {
    if (!p.website) return;
    setRunning(true);
    try {
      const page = await fetchText(p.website);
      if (!page.text) {
        await updateAudit<WebsiteData>(rec.id, { data: { error: page.error ?? `HTTP ${page.status}` } });
        return;
      }
      const origin = new URL(page.url || p.website).origin;
      const [robotsOk, sitemapOk] = await Promise.all([exists(`${origin}/robots.txt`), exists(`${origin}/sitemap.xml`)]);
      const checks = auditWebsite({ requestedUrl: p.website, finalUrl: page.url || p.website, status: page.status, html: page.text, robotsOk, sitemapOk }, p);
      await updateAudit<WebsiteData>(rec.id, { data: { checks, finalUrl: page.url, psi: null } });
      const psi = await runPsi(page.url || p.website);
      await updateAudit<WebsiteData>(rec.id, { data: { checks, finalUrl: page.url, psi } });
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    if (!data.checks && !data.error && p.website) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!p.website)
    return (
      <>
        <PageHeader title={p.name} suffix="Website audit" />
        <Card className="px-6 py-10 text-center text-sm text-dim">This profile has no website.</Card>
      </>
    );

  const groups = [...new Set((data.checks ?? []).map((c) => c.group))];
  const psi = data.psi;
  return (
    <>
      <PageHeader
        title={p.name}
        suffix="Website audit"
        text={data.finalUrl ?? p.website}
        actions={
          <>
            <ButtonAnchor href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(p.website)}`} target="_blank" rel="noreferrer">
              Full PageSpeed report
            </ButtonAnchor>
            <Button icon={running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} disabled={running} onClick={run}>
              Run again
            </Button>
          </>
        }
      />
      {data.error && <Card className="px-6 py-5 text-sm text-danger">Could not load the website: {data.error}</Card>}
      {data.checks && (
        <KpiGrid
          items={[
            { label: "Checks passed", value: `${data.checks.filter((c) => c.status === "pass").length} of ${data.checks.filter((c) => c.status !== "info").length}` },
            { label: "Website score", value: `${score(data.checks)}`, sub: "Share of passed checks, warnings count half" },
            { label: "Mobile performance", value: psi?.performance != null ? String(psi.performance) : "—", sub: psi === null ? "Running PageSpeed Insights…" : psi?.error ?? "PageSpeed Insights, mobile" },
            { label: "Largest contentful paint", value: psi?.lcp ?? "—", sub: psi?.cls ? `CLS ${psi.cls} · TBT ${psi.tbt}` : undefined },
          ]}
        />
      )}
      {!data.checks && !data.error && (
        <Card className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-dim">
          <Loader2 className="size-4 animate-spin" /> Loading {p.website}
        </Card>
      )}
      {groups.map((g) => (
        <Card key={g} className="overflow-hidden">
          <CardHeader title={g} divided />
          {data.checks!
            .filter((c) => c.group === g)
            .map((c) => (
              <div key={c.id} className="flex gap-3 border-b border-divider px-6 py-3.5 last:border-b-0">
                <span className="mt-0.5">{ICON[c.status]}</span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-ink">{c.label}</span>
                  <span className="break-words text-[13px] text-dim">{c.detail}</span>
                </div>
              </div>
            ))}
        </Card>
      ))}
    </>
  );
}
