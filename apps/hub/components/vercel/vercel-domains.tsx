"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { isApexDomain, normalizeDomain } from "@workspace/trpc/lib/domain-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

type Domain = RouterOutputs["vercel"]["domains"]["domains"][number];
type Pending = { kind: "add"; domain: string; withWww: boolean } | { kind: "remove"; domain: string };

const STATUS: Record<Domain["status"], { label: string; tone: "success" | "coral" | "warning" }> = {
  valid: { label: "Valid", tone: "success" },
  invalid: { label: "Invalid configuration", tone: "coral" },
  pending: { label: "Pending verification", tone: "warning" },
};

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy"
      onClick={() => {
        void navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="grid size-7 shrink-0 place-items-center rounded-control text-dim hover:bg-canvas hover:text-ink"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/** The project's domains on Vercel: add, remove, and the DNS records to set. */
export function VercelDomains() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const domains = useQuery(trpc.vercel.domains.queryOptions({ projectId }, { retry: false }));
  const [input, setInput] = useState("");
  const [withWww, setWithWww] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.vercel.pathKey() });
  const fail = (fallback: string) => (error: unknown) => toast.error(handleCmsError(error, fallback));

  const add = useMutation(
    trpc.vercel.addDomain.mutationOptions({
      onSuccess: () => {
        toast.success("Domain added. Set the DNS records below at your domain provider.");
        setInput("");
        setPending(null);
        void refresh();
      },
      onError: fail("Couldn't add the domain."),
    })
  );
  const remove = useMutation(
    trpc.vercel.removeDomain.mutationOptions({
      onSuccess: () => {
        toast.success("Domain removed.");
        setPending(null);
        void refresh();
      },
      onError: fail("Couldn't remove the domain."),
    })
  );
  const verify = useMutation(
    trpc.vercel.verifyDomain.mutationOptions({
      onSuccess: () => void refresh(),
      onError: fail("Couldn't check the domain."),
    })
  );

  const header = (
    <PageHeader title="Domains" description="The addresses your website answers on. New domains need a DNS record at your domain provider." />
  );
  if (domains.isPending) {
    return (
      <>
        {header}
        <Skeleton className="h-[320px] rounded-card" />
      </>
    );
  }
  if (domains.isError) {
    return (
      <>
        {header}
        <Card className="px-6 py-6 text-[13px] text-dim">
          {handleCmsError(domains.error, "Couldn't load domains from Vercel.")}
        </Card>
      </>
    );
  }

  const { domains: rows, canEdit } = domains.data;
  const valid = normalizeDomain(input);
  const busy = add.isPending || remove.isPending;
  const needsDns = rows.filter((d) => d.records.length > 0);

  return (
    <>
      {header}

      <Card>
        <CardHeader title="Domains" divided />
        <ul className="divide-y divide-divider">
          {rows.map((d) => (
            <li key={d.name} className="flex flex-wrap items-center gap-3 px-6 py-3.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <a
                  href={`https://${d.name}`}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-sm font-medium text-ink hover:text-coral-text hover:underline"
                >
                  {d.name}
                </a>
                {(d.redirect || d.gitBranch || d.isDefault) && (
                  <span className="text-xs text-dim">
                    {d.redirect
                      ? `Redirects to ${d.redirect}`
                      : d.gitBranch
                        ? `Branch ${d.gitBranch}`
                        : "Default Vercel address"}
                  </span>
                )}
              </div>
              <Badge tone={STATUS[d.status].tone} dot>
                {STATUS[d.status].label}
              </Badge>
              {canEdit && !d.isDefault && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending({ kind: "remove", domain: d.name })}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <form
            className="flex flex-col gap-3 border-t border-divider px-6 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) setPending({ kind: "add", domain: valid, withWww: withWww && isApexDomain(valid) });
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Add a domain" className="min-w-[240px] flex-1">
                <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="example.com" maxLength={253} />
              </Field>
              <Button type="submit" variant="primary" disabled={!valid || busy}>
                Add domain
              </Button>
            </div>
            {valid && isApexDomain(valid) && (
              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink-3">
                <Checkbox checked={withWww} onCheckedChange={(v) => setWithWww(v === true)} />
                Also add www.{valid} and redirect it to {valid}
              </label>
            )}
          </form>
        )}
      </Card>

      {needsDns.map((d) => (
        <Card key={d.name}>
          <CardHeader
            title={`DNS records for ${d.name}`}
            action={
              <Button
                size="sm"
                disabled={verify.isPending}
                onClick={() => verify.mutate({ projectId, domain: d.name })}
              >
                {verify.isPending && verify.variables?.domain === d.name ? "Checking…" : "Check again"}
              </Button>
            }
            divided
          />
          <p className="px-6 pt-4 text-[13px] text-dim">
            Add {d.records.length === 1 ? "this record" : "these records"} at your domain provider (GoDaddy, Namecheap,
            Cloudflare and so on). Changes can take up to a few hours to show up.
          </p>
          <div className="overflow-x-auto px-6 py-4">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="text-dim">
                <tr>
                  <th className="w-[90px] pb-2 font-medium">Type</th>
                  <th className="w-[180px] pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {d.records.map((r) => (
                  <tr key={`${r.type}-${r.name}-${r.value}`} className="border-t border-divider">
                    <td className="py-2">{r.type}</td>
                    <td className="py-2">
                      <span className="flex items-center gap-1">
                        <span className="truncate">{r.name}</span>
                        <CopyButton value={r.name} />
                      </span>
                    </td>
                    <td className="py-2">
                      <span className="flex items-center gap-1">
                        <span className="break-all">{r.value}</span>
                        <CopyButton value={r.value} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.kind === "remove" ? `Remove ${pending.domain}?` : `Add ${pending?.domain ?? ""}?`}
        description={
          pending?.kind === "remove"
            ? "That domain stops showing your website."
            : "Then point it at Vercel with the DNS records shown on this page."
        }
        confirmLabel={pending?.kind === "remove" ? "Remove domain" : "Add domain"}
        danger={pending?.kind === "remove"}
        onConfirm={() => {
          if (!pending) return;
          if (pending.kind === "remove") remove.mutate({ projectId, domain: pending.domain });
          else add.mutate({ projectId, domain: pending.domain, withWww: pending.withWww });
        }}
      />
    </>
  );
}
