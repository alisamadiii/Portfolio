"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Code2, FileText, Globe, Pencil, Plus, Store, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { WithSide } from "@/components/ds/layout/app-shell";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/ds/ui/field";
import { IconTile } from "@/components/ds/ui/misc";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

import { StoreDialog } from "./store-dialog";
import { WidgetFrame } from "./widget-frame";

type Knowledge = RouterOutputs["aiChat"]["knowledge"]["get"];
type Catalog = RouterOutputs["aiChat"]["catalog"]["get"];

const relative = (iso: string | Date) => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
};

/** Sources, product catalog, Q&A, how the assistant talks, learned pages + the test pane. */
export function KnowledgeTab() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const q = useQuery(trpc.aiChat.knowledge.get.queryOptions({ projectId }));
  if (q.isPending) return <Skeleton className="h-[420px] rounded-card" />;
  if (q.isError) return <p className="text-sm text-dim">{handleCmsError(q.error, "Couldn't load Knowledge.")}</p>;
  const k = q.data;
  return (
    <WithSide
      compact
      stickySide
      side={
        <>
          <TestAssistantCard />
          <Card soft className="flex flex-col gap-2 p-5">
            <span className="text-[15px] font-semibold">Questions it couldn&apos;t answer</span>
            <p className="text-[13px] text-dim">When the assistant doesn&apos;t know, it says so and the question shows up here, so you can add the answer once.</p>
            <OpenQuestions count={k.openQuestions} />
          </Card>
        </>
      }
    >
      <SourcesCard k={k} />
      <CatalogCard />
      <FaqCard faqs={k.faqs} />
      <TalkCard talk={k.talk} />
      {k.pages.length > 0 && (
        <Card>
          <CardHeader title="Learned pages" divided />
          <ul>
            {k.pages.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-b border-divider px-6 py-3 text-sm last:border-b-0">
                <span className="truncate">{p.path} {p.title && p.path !== p.title && <span className="text-dim">· {p.title}</span>}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <Badge tone="success">Learned</Badge>
                  <span className="text-xs text-faint">{relative(p.createdAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </WithSide>
  );
}

function SourcesCard({ k }: { k: Knowledge }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.knowledge.pathKey() });
  const relearn = useMutation(
    trpc.aiChat.knowledge.relearn.mutationOptions({
      onSuccess: (r) => { toast.success(`Learned ${r.pages} page${r.pages === 1 ? "" : "s"}.`); invalidate(); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't learn the website.")),
    })
  );
  const presign = useMutation(trpc.aiChat.knowledge.presignFile.mutationOptions());
  const ingest = useMutation(trpc.aiChat.knowledge.ingestFile.mutationOptions());
  const remove = useMutation(trpc.aiChat.knowledge.removeSource.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't remove.")) }));

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const signed = await presign.mutateAsync({ projectId, filename: file.name, contentType: file.type || "application/octet-stream", contentLength: file.size });
      // Presigned R2 URL: plain fetch, no auth header (S3 rejects it).
      const put = await fetch(signed.url, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      if (!put.ok) throw new Error("Upload failed.");
      const r = await ingest.mutateAsync({ projectId, key: signed.key, filename: file.name, contentType: file.type || "application/octet-stream" });
      toast.success(r.chars ? `Read ${file.name}.` : `${file.name} had no readable text.`);
      invalidate();
    } catch (e) {
      toast.error(handleCmsError(e, "Upload failed."));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const website = k.website;
  return (
    <Card>
      <CardHeader title={<CardTitle title="Sources" text="Where the assistant learns about the business. It only answers from these." />} divided />
      <SourceRow icon={<Building2 className="size-5" />} title="Business info" text="Name, phone, address, hours and what you sell, from Settings and Business info." action={<Badge tone={k.businessSynced ? "success" : "neutral"}>{k.businessSynced ? "Synced" : "Empty"}</Badge>} />
      <SourceRow
        icon={<Globe className="size-5" />}
        title="Website pages"
        text={
          !k.websiteUrl ? "Add your website URL in Settings first." :
          website?.status === "learning" ? "Learning your pages…" :
          website?.status === "error" ? website.meta.error ?? "Couldn't read the website." :
          website ? `${website.meta.pages ?? 0} pages learned from ${hostOf(k.websiteUrl)}. Re-learn after you publish changes.` :
          `Learn the pages of ${hostOf(k.websiteUrl)} so the assistant can answer from them and send links.`
        }
        action={<Button size="sm" disabled={!k.websiteUrl || relearn.isPending} onClick={() => relearn.mutate({ projectId })}>{relearn.isPending ? "Learning…" : website ? "Re-learn" : "Learn pages"}</Button>}
      />
      <SourceRow
        icon={<FileText className="size-5" />}
        title="Files"
        text="Menus, price lists or PDFs the website doesn't show. PDF, TXT, Markdown or CSV, up to 10 MB."
        action={
          <>
            <input ref={fileRef} type="file" accept=".pdf,.txt,.md,.csv,text/plain,text/markdown,text/csv,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
            <Button size="sm" icon={<Upload className="size-3.5" />} disabled={uploading} onClick={() => fileRef.current?.click()}>{uploading ? "Uploading…" : "Upload file"}</Button>
          </>
        }
      />
      {k.files.map((f) => (
        <div key={f.id} className="flex items-center justify-between gap-3 border-t border-divider px-6 py-2.5 pl-[76px] text-[13px]">
          <span className="truncate">{f.meta.fileName ?? "File"} {f.status === "error" && <span className="text-danger">· {f.meta.error}</span>}</span>
          <button type="button" aria-label="Remove file" onClick={() => remove.mutate({ projectId, id: f.id })} className="text-faint hover:text-danger"><Trash2 className="size-4" /></button>
        </div>
      ))}
    </Card>
  );
}

const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : ""; } catch { return u ?? ""; } };

function SourceRow({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-divider px-6 py-4 last:border-b-0 max-md:flex-wrap">
      <IconTile>{icon}</IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[13px] text-dim">{text}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </div>
  );
}

// ─── Product catalog ────────────────────────────────────────────

function CatalogCard() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const q = useQuery(trpc.aiChat.catalog.get.queryOptions({ projectId }));
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.catalog.pathKey() });
  const sync = useMutation(trpc.aiChat.catalog.sync.mutationOptions({ onSuccess: (r) => { toast.success(`${r.count} products synced.`); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Sync failed.")) }));
  const disconnect = useMutation(trpc.aiChat.catalog.disconnect.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't disconnect.")) }));
  const [feedOpen, setFeedOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState<"shopify" | "wix" | null>(null);
  if (q.isPending) return <Skeleton className="h-[200px] rounded-card" />;
  if (q.isError) return null;
  const c = q.data;
  const by = (p: string) => c.catalogs.find((x) => x.provider === p);
  const shopify = by("shopify");
  const wix = by("wix");
  const feed = by("feed");
  const manual = by("manual");
  return (
    <Card>
      <CardHeader title={<CardTitle title="Product catalog" text="Products the assistant can show in the chat as a swipeable carousel. Tapping one opens its page on your website." />} divided />
      <StoreRow platform="shopify" catalog={shopify ?? null} fallback={c.shopifyConnected ? `Pull products from ${c.shopDomain}, or add a Storefront token for checkout links.` : "Products and checkout links from your store, with a public Storefront token. No app install."} onEdit={() => setStoreOpen("shopify")} sync={() => sync.mutate({ projectId, provider: "shopify" })} busy={sync.isPending || disconnect.isPending} />
      <StoreRow platform="wix" catalog={wix ?? null} fallback="Products or menu items and checkout links, with your Wix Headless client id." onEdit={() => setStoreOpen("wix")} sync={() => sync.mutate({ projectId, provider: "wix" })} busy={sync.isPending || disconnect.isPending} />
      <SourceRow
        icon={<Code2 className="size-5" />}
        title="Custom site (product feed)"
        text={feed ? `${feed.productCount} products from ${feed.feedUrl}${feed.lastSyncedAt ? ` · synced ${relative(feed.lastSyncedAt)}` : ""}${feed.error ? ` · ${feed.error}` : ""}` : "For sites we build. Point to a JSON or CSV list of products; it re-syncs every hour."}
        action={
          <>
            {feed && <Button size="sm" variant="ghost" onClick={() => disconnect.mutate({ projectId, provider: "feed" })}>Remove</Button>}
            <Button size="sm" onClick={() => setFeedOpen(true)}>{feed ? "Edit feed" : "Add feed"}</Button>
          </>
        }
      />
      <SourceRow
        icon={<FileText className="size-5" />}
        title="Manual list"
        text={manual?.productCount ? `${manual.productCount} products added by hand.` : "Add a few products by hand when there's no store."}
        action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setManualOpen(true)}>{manual?.productCount ? "Edit products" : "Add products"}</Button>}
      />
      {storeOpen && <StoreDialog platform={storeOpen} catalog={by(storeOpen) ?? null} onClose={() => setStoreOpen(null)} onRemove={() => { disconnect.mutate({ projectId, provider: storeOpen }); setStoreOpen(null); }} />}
      {feedOpen && <FeedDialog catalog={feed ?? null} onClose={() => setFeedOpen(false)} />}
      {manualOpen && <ManualProductsDialog products={c.manualProducts} onClose={() => setManualOpen(false)} />}
    </Card>
  );
}

/** Shopify / Wix row: connected state, counts and the store skill, or the Connect button. */
function StoreRow({ platform, catalog, fallback, onEdit, sync, busy }: { platform: "shopify" | "wix"; catalog: Catalog["catalogs"][number] | null; fallback: string; onEdit: () => void; sync: () => void; busy: boolean }) {
  const kind = catalog?.config?.kind === "wix" ? (catalog.config.wixKind === "restaurants" ? "Wix Restaurants" : catalog.config.wixKind === "stores" ? "Wix Stores" : "Wix") : null;
  const text = catalog
    ? `${kind ? `${kind} · ` : ""}${catalog.productCount} ${catalog.productCount === 1 ? "item" : "items"}${catalog.lastSyncedAt ? ` · synced ${relative(catalog.lastSyncedAt)}` : ""}${catalog.error ? ` · ${catalog.error}` : ""}${catalog.instructions ? " · store skill set" : " · no store skill yet"}`
    : fallback;
  return (
    <SourceRow
      icon={<Store className="size-5" />}
      title={platform === "shopify" ? "Shopify" : "Wix"}
      text={text}
      action={
        catalog ? (
          <>
            <Badge tone={catalog.error ? "warning" : "success"}>{catalog.error ? "Error" : "Connected"}</Badge>
            <Button size="sm" disabled={busy} onClick={sync}>Sync</Button>
            <Button size="sm" onClick={onEdit}>Edit</Button>
          </>
        ) : (
          <Button size="sm" onClick={onEdit}>Connect</Button>
        )
      }
    />
  );
}

const FIELD_LABELS: { key: "name" | "price" | "image" | "url" | "details" | "id" | "available"; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "price", label: "Price" },
  { key: "image", label: "Photo" },
  { key: "url", label: "Link" },
  { key: "details", label: "Details" },
  { key: "id", label: "Id" },
  { key: "available", label: "In stock" },
];

function FeedDialog({ catalog, onClose }: { catalog: Catalog["catalogs"][number] | null; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [url, setUrl] = useState(catalog?.feedUrl ?? "");
  const [listingUrl, setListingUrl] = useState(catalog?.listingUrl ?? "");
  const [map, setMap] = useState<Record<string, string>>({ ...(catalog?.fieldMap as Record<string, string> | undefined) });
  const [filters, setFilters] = useState((catalog?.fieldMap.filters ?? []).join(", "));
  const check = useMutation(trpc.aiChat.catalog.checkFeed.mutationOptions({ onError: (e) => toast.error(handleCmsError(e, "Couldn't read the feed.")) }));
  const save = useMutation(
    trpc.aiChat.catalog.saveFeed.mutationOptions({
      onSuccess: (r) => { toast.success(`${r.count} products synced.`); void queryClient.invalidateQueries({ queryKey: trpc.aiChat.catalog.pathKey() }); onClose(); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save the feed.")),
    })
  );
  const fields = check.data?.fields ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Product feed</DialogTitle>
          <DialogDescription>A JSON array or CSV of products on your site, like /products.json. Each product needs a name and a link to its page.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Feed URL">
            <div className="flex gap-2">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yoursite.com/products.json" />
              <Button disabled={!url || check.isPending} onClick={() => check.mutate({ projectId, url })}>{check.isPending ? "Checking…" : "Check feed"}</Button>
            </div>
          </Field>
          {check.data && (
            <div className="rounded-inner border border-line bg-sidebar p-3 text-[13px]">
              <p className="font-medium">{check.data.count} products found ({check.data.format.toUpperCase()}).</p>
              {check.data.preview.slice(0, 3).map((p, i) => (
                <p key={i} className="truncate text-dim">{p?.name} · {p?.priceCents != null ? `$${(p.priceCents / 100).toFixed(2)}` : "no price"} · {p?.url ?? "no link"}</p>
              ))}
              {check.data.problems.length > 0 && <p className="mt-1 text-danger">{check.data.problems.slice(0, 3).join(" · ")}</p>}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Match the fields</span>
            <p className="text-[13px] text-dim">Only change these when your feed uses different names.</p>
            {FIELD_LABELS.map((f) => (
              <label key={f.key} className="grid grid-cols-[90px_1fr] items-center gap-3 text-[13px]">
                <span>{f.label}</span>
                {fields.length ? (
                  <Select value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value })}>
                    <option value="">{f.key} (default)</option>
                    {fields.map((x) => <option key={x} value={x}>{x}</option>)}
                  </Select>
                ) : (
                  <Input value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value })} placeholder={f.key} />
                )}
              </label>
            ))}
            <label className="grid grid-cols-[90px_1fr] items-center gap-3 text-[13px]">
              <span>Filter by</span>
              <Input value={filters} onChange={(e) => setFilters(e.target.value)} placeholder="make, model, body, year" />
            </label>
          </div>
          <Field label="Shop page" hint="Where “See all” sends people." optional>
            <Input value={listingUrl} onChange={(e) => setListingUrl(e.target.value)} placeholder="https://yoursite.com/inventory" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!url || save.isPending}
              onClick={() =>
                save.mutate({
                  projectId,
                  url,
                  listingUrl: listingUrl || null,
                  fieldMap: { ...Object.fromEntries(Object.entries(map).filter(([k, v]) => k !== "filters" && v)), filters: filters.split(",").map((s) => s.trim()).filter(Boolean) },
                })
              }
            >
              {save.isPending ? "Syncing…" : "Save and sync"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ManualProductsDialog({ products, onClose }: { products: Catalog["manualProducts"]; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const blank = { id: undefined as string | undefined, name: "", price: "", url: "", imageUrl: "", details: "" };
  const [form, setForm] = useState(blank);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.catalog.pathKey() });
  const save = useMutation(trpc.aiChat.catalog.products.save.mutationOptions({ onSuccess: () => { setForm(blank); invalidate(); }, onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")) }));
  const remove = useMutation(trpc.aiChat.catalog.products.delete.mutationOptions({ onSuccess: invalidate, onError: (e) => toast.error(handleCmsError(e, "Couldn't delete.")) }));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Manual products</DialogTitle>
          <DialogDescription>A short list the assistant can show. Each one links to a page on your website.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {products.length > 0 && (
            <ul className="max-h-[220px] overflow-y-auto rounded-inner border border-line">
              {products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-divider px-3 py-2 text-[13px] last:border-b-0">
                  <span className="truncate">{p.name} {p.priceCents != null && <span className="text-dim">· ${(p.priceCents / 100).toFixed(2)}</span>}</span>
                  <span className="flex gap-2">
                    <button type="button" aria-label="Edit" className="text-faint hover:text-ink" onClick={() => setForm({ id: p.id, name: p.name, price: p.priceCents != null ? String(p.priceCents / 100) : "", url: p.url ?? "", imageUrl: p.imageUrl ?? "", details: p.details })}><Pencil className="size-4" /></button>
                    <button type="button" aria-label="Delete" className="text-faint hover:text-danger" onClick={() => remove.mutate({ projectId, id: p.id })}><Trash2 className="size-4" /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Price" optional><Input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="decimal" placeholder="19.99" /></Field>
            <Field label="Product page link"><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" /></Field>
            <Field label="Photo URL" optional><Input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://" /></Field>
          </div>
          <Field label="Details" hint="One short line under the price." optional><Input value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} maxLength={160} /></Field>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Done</Button>
            <Button
              variant="primary"
              disabled={!form.name.trim() || save.isPending}
              onClick={() =>
                save.mutate({
                  projectId,
                  id: form.id,
                  name: form.name.trim(),
                  price: form.price.trim() ? Number(form.price) : null,
                  url: form.url.trim() || null,
                  imageUrl: form.imageUrl.trim() || null,
                  details: form.details.trim(),
                  available: true,
                  attrs: {},
                })
              }
            >
              {form.id ? "Save changes" : "Add product"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Q&A ────────────────────────────────────────────────────────

function FaqCard({ faqs }: { faqs: Knowledge["faqs"] }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [editing, setEditing] = useState<{ id?: string; question: string; answer: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const remove = useMutation(trpc.aiChat.knowledge.faqs.delete.mutationOptions({ onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.knowledge.pathKey() }) }));
  return (
    <Card>
      <CardHeader title={<CardTitle title="Questions & answers" text="Exact answers for questions customers ask a lot. These win over everything else." />} action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setEditing({ question: "", answer: "" })}>Add question</Button>} divided />
      {faqs.length === 0 && <p className="px-6 py-6 text-sm text-dim">No questions yet.</p>}
      {faqs.map((f) => (
        <div key={f.id} className="flex items-start justify-between gap-3 border-t border-divider px-6 py-4 first-of-type:border-t-0">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-semibold">{f.question}</span>
            <span className="text-[13px] whitespace-pre-wrap text-dim">{f.answer}</span>
          </div>
          <span className="flex shrink-0 gap-2">
            <button type="button" aria-label="Edit" className="text-faint hover:text-ink" onClick={() => setEditing({ id: f.id, question: f.question, answer: f.answer })}><Pencil className="size-4" /></button>
            <button type="button" aria-label="Delete" className="text-faint hover:text-danger" onClick={() => setDeleting(f.id)}><Trash2 className="size-4" /></button>
          </span>
        </div>
      ))}
      {editing && <FaqDialog initial={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this question?" description="The assistant stops using this answer." confirmLabel="Delete" danger onConfirm={() => deleting && remove.mutate({ projectId, id: deleting })} />
    </Card>
  );
}

/** Add or edit one Q&A. Shared with Conversations › "Improve this answer" (prefilled question). */
export function FaqDialog({ initial, hint, fromUnansweredId, onClose }: { initial: { id?: string; question: string; answer: string }; hint?: string; fromUnansweredId?: string; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [question, setQuestion] = useState(initial.question);
  const [answer, setAnswer] = useState(initial.answer);
  const done = () => { toast.success("Saved. The assistant uses it on the next message."); void queryClient.invalidateQueries({ queryKey: trpc.aiChat.knowledge.pathKey() }); onClose(); };
  const create = useMutation(trpc.aiChat.knowledge.faqs.create.mutationOptions({ onSuccess: done, onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")) }));
  const update = useMutation(trpc.aiChat.knowledge.faqs.update.mutationOptions({ onSuccess: done, onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")) }));
  const busy = create.isPending || update.isPending;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{initial.id ? "Edit question" : "Add a question"}</DialogTitle>
          <DialogDescription>{hint ?? "Write the answer the way you'd say it to a customer."}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Question"><Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Do you work on Saturdays?" maxLength={300} /></Field>
          <Field label="Answer"><Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Yes, 8 AM to 2 PM. We're closed on Sundays." maxLength={1500} /></Field>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!question.trim() || !answer.trim() || busy}
              onClick={() =>
                initial.id
                  ? update.mutate({ projectId, id: initial.id, question: question.trim(), answer: answer.trim() })
                  : create.mutate({ projectId, question: question.trim(), answer: answer.trim(), fromUnansweredId })
              }
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function OpenQuestions({ count }: { count: number }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [open, setOpen] = useState(false);
  const [answering, setAnswering] = useState<{ id: string; question: string } | null>(null);
  const list = useQuery(trpc.aiChat.knowledge.unanswered.list.queryOptions({ projectId }, { enabled: open }));
  const dismiss = useMutation(trpc.aiChat.knowledge.unanswered.dismiss.mutationOptions({ onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.aiChat.knowledge.pathKey() }) }));
  if (!count) return <span className="text-[13px] text-faint">None open right now.</span>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="self-start text-[13px] font-medium text-coral-text hover:text-coral-deep">See {count} open question{count === 1 ? "" : "s"}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Questions it couldn&apos;t answer</DialogTitle>
            <DialogDescription>Add an answer and it becomes a Q&amp;A.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[360px] overflow-y-auto">
            {(list.data ?? []).map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 border-b border-divider py-2.5 text-[13px] last:border-b-0">
                <span className="min-w-0 truncate">{u.question}</span>
                <span className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={() => setAnswering({ id: u.id, question: u.question })}>Answer</Button>
                  <Button size="sm" variant="ghost" onClick={() => dismiss.mutate({ projectId, id: u.id })}>Dismiss</Button>
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
      {answering && <FaqDialog initial={{ question: answering.question, answer: "" }} fromUnansweredId={answering.id} onClose={() => setAnswering(null)} />}
    </>
  );
}

// ─── How the assistant talks ────────────────────────────────────

function TalkCard({ talk }: { talk: Knowledge["talk"] }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const [tone, setTone] = useState(talk.tone);
  const [instructions, setInstructions] = useState(talk.instructions);
  const [languages, setLanguages] = useState(talk.languages);
  const [modelMode, setModelMode] = useState(talk.modelMode);
  const [bookingUrl, setBookingUrl] = useState(talk.bookingUrl ?? "");
  const save = useMutation(
    trpc.aiChat.knowledge.saveTalk.mutationOptions({
      onSuccess: () => { toast.success("Saved."); void queryClient.invalidateQueries({ queryKey: trpc.aiChat.knowledge.pathKey() }); },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save.")),
    })
  );
  const dirty = tone !== talk.tone || instructions !== talk.instructions || languages !== talk.languages || modelMode !== talk.modelMode || bookingUrl !== (talk.bookingUrl ?? "");
  return (
    <Card>
      <CardHeader title={<CardTitle title="How the assistant talks" text="Rules it always follows, in plain words." />} divided action={<Button size="sm" variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate({ projectId, tone, instructions, languages, modelMode, bookingUrl: bookingUrl.trim() || null })}>Save</Button>} />
      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Tone</span>
          <div className="self-start"><SegmentedTabs items={[{ id: "friendly", label: "Friendly" }, { id: "professional", label: "Professional" }, { id: "direct", label: "Short and direct" }]} value={tone} onChange={(id) => setTone(id as typeof tone)} label="Tone" /></div>
        </div>
        <Field label="Instructions" hint="One rule per line. The assistant always follows them.">
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={4} placeholder={"Never promise a price that isn't listed. Offer a quote instead.\nIf someone is upset or asks for a person, hand the chat to the team."} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Languages</span>
          <span className="text-[13px] text-dim">Auto-detect replies in the visitor&apos;s language.</span>
          <div className="self-start"><SegmentedTabs items={[{ id: "auto", label: "Auto-detect" }, { id: "en", label: "English only" }]} value={languages} onChange={(id) => setLanguages(id as typeof languages)} label="Languages" /></div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Model</span>
          <span className="text-[13px] text-dim">Auto uses the fast model and switches to the smart one when a skill runs. Smart costs more per message.</span>
          <div className="self-start"><SegmentedTabs items={[{ id: "auto", label: "Auto" }, { id: "fast", label: "Fast" }, { id: "smart", label: "Smart" }]} value={modelMode} onChange={(id) => setModelMode(id as typeof modelMode)} label="Model" /></div>
        </div>
        <Field label="Booking link" hint="Your own booking page. The assistant sends people here when they want an appointment." optional>
          <Input value={bookingUrl} onChange={(e) => setBookingUrl(e.target.value)} placeholder="https://yoursite.com/book" />
        </Field>
      </div>
    </Card>
  );
}

// ─── Test your assistant (side card) ────────────────────────────

function TestAssistantCard() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const settings = useQuery(trpc.aiChat.settings.get.queryOptions({ projectId }));
  const start = useMutation(trpc.aiChat.test.start.mutationOptions());
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    start.mutate({ projectId }, { onSuccess: (d) => setToken(d.token) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  return (
    <Card className="overflow-hidden">
      <CardHeader title={<span className="text-[15px]">Test your assistant</span>} action={<span className="text-xs text-faint">Not saved</span>} divided />
      <div className={cn("h-[480px] bg-canvas", !token && "flex items-center justify-center text-[13px] text-dim")}>
        {token ? <WidgetFrame mode="token" token={token} businessName={settings.data?.businessName} className="h-full w-full border-0" /> : start.isError ? "Couldn't start." : "Starting…"}
      </div>
    </Card>
  );
}
