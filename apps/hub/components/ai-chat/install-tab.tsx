"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { CopyBlock } from "@/components/agency/install-snippet";
import { WithSide } from "@/components/ds/layout/app-shell";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { Input } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

const GUIDES: { title: string; where: string; steps: string[] }[] = [
  { title: "Sites we built (Next.js, Astro)", where: "Already installed by us", steps: ["Nothing to do. Ask us if the chat doesn't show up within a day of turning it on."] },
  { title: "Wix", where: "Settings › Custom code", steps: ["In the Wix dashboard open Settings, then Custom code.", "Click Add custom code, paste the snippet.", "Place it in Body - end, on All pages, then Apply."] },
  { title: "Shopify", where: "Online Store › Themes › Edit code", steps: ["Open Online Store, Themes, then Edit code on your live theme.", "Open layout/theme.liquid.", "Paste the snippet just above </body> and save."] },
  { title: "Square Online", where: "Site › Integrations", steps: ["In Square Online open your site, then Settings and Tracking tools.", "Add a custom code block in the footer.", "Paste the snippet and publish."] },
  { title: "WordPress", where: "Header & footer plugin", steps: ["Install a header/footer scripts plugin (for example WPCode).", "Paste the snippet in the Footer box.", "Save and reload your site."] },
];

/** Status, the snippet, the developer API and per-platform steps. */
export function InstallTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.aiChat.install.queryOptions({ projectId }));
  const [openGuide, setOpenGuide] = useState<string | null>(null);
  const [domains, setDomains] = useState<string | null>(null);
  const setAllowed = useMutation(
    trpc.aiChat.setAllowedDomains.mutationOptions({
      onSuccess: () => { toast.success("Saved."); void queryClient.invalidateQueries({ queryKey: trpc.aiChat.install.pathKey() }); setDomains(null); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  if (q.isPending) return <Skeleton className="h-[420px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load install status.")}</p>;
  const d = q.data;
  const seenText = d.lastSeenAt ? `Last seen ${relative(d.lastSeenAt)} on ${d.pages} page${d.pages === 1 ? "" : "s"}.` : "Paste the snippet below. The status updates on the first page view.";
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-wrap items-center gap-4 px-6 py-5">
        <span className={cn("flex size-10 items-center justify-center rounded-full", d.lastSeenAt ? "bg-success-soft text-success-text" : "bg-tile text-ink-3")}>
          {d.lastSeenAt ? <Check className="size-5" /> : <span className="size-2.5 rounded-full bg-faint" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold">{d.lastSeenAt ? `Installed on ${d.host ?? d.websiteHost ?? "your website"}` : "Not installed yet"}</span>
          <span className="text-[13px] text-dim">{seenText}</span>
        </div>
        <Button onClick={() => void q.refetch()}>Check again</Button>
      </Card>
      <WithSide
        compact
        side={
          <>
            <Card>
              <CardHeader title={<span className="text-[15px]">Step-by-step guides</span>} divided />
              <ul>
                {GUIDES.map((g) => (
                  <li key={g.title} className="border-b border-divider last:border-b-0">
                    <button type="button" onClick={() => setOpenGuide(openGuide === g.title ? null : g.title)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm hover:bg-canvas">
                      <span className="font-medium">{g.title}</span>
                      <span className="flex items-center gap-1 text-[13px] text-dim">{g.where} <ChevronRight className={cn("size-4 transition-transform", openGuide === g.title && "rotate-90")} /></span>
                    </button>
                    {openGuide === g.title && (
                      <ol className="list-decimal px-5 pb-3 pl-9 text-[13px] text-ink-3">
                        {g.steps.map((s) => <li key={s} className="py-0.5">{s}</li>)}
                      </ol>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
            <Card soft className="flex flex-col gap-2 p-5 text-[13px]">
              <span className="text-[15px] font-semibold">Show it only on some pages</span>
              <p className="text-dim">Add <code className="rounded bg-subtle px-1">data-pages=&quot;/services/*&quot;</code> to the script, or hide it with <code className="rounded bg-subtle px-1">data-hide=&quot;/checkout&quot;</code>.</p>
            </Card>
            <Card soft className="flex flex-col gap-2 p-5 text-[13px]">
              <span className="text-[15px] font-semibold">Allowed websites</span>
              <p className="text-dim">The chat runs on {d.websiteHost ?? "your website"}{d.origins.length ? ` and ${d.origins.join(", ")}` : ""}. Add other domains here, comma separated.</p>
              <Input value={domains ?? d.allowedDomains.join(", ")} onChange={(e) => setDomains(e.target.value)} placeholder="staging.yoursite.com" />
              {domains !== null && <Button size="sm" variant="primary" className="self-start" disabled={setAllowed.isPending} onClick={() => setAllowed.mutate({ projectId, domains: domains.split(",").map((s) => s.trim()).filter(Boolean) })}>Save</Button>}
            </Card>
          </>
        }
      >
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="text-base font-semibold">Add to any website</h2>
          <p className="text-[13px] text-dim">Paste this once, just before the closing &lt;/body&gt; tag. Colors and text come from the Design tab, so you never touch the code again.</p>
          <CopyBlock code={d.snippet} lang="html" />
          <p className="mt-2 text-[13px] text-dim">Same key as the forms snippet: your project id.</p>
        </Card>
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="text-base font-semibold">For developers</h2>
          <p className="text-[13px] text-dim">Open the chat from your own buttons, pass in a known customer, or react to leads.</p>
          <CopyBlock code={d.devSnippet} lang="js" />
        </Card>
      </WithSide>
    </div>
  );
}

const relative = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
};
