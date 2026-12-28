"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { Archive, ArchiveRestore, Check, Copy, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Switch } from "@workspace/ui/components/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";

import { useTRPC } from "@workspace/trpc/client";
import {
  SHORT_LINK_HOST,
  SUGGESTED_TARGETS,
  UTM_PRESETS,
  isConfirmableTarget,
  shortLinkUrl,
  shortSlug,
  withUtm,
} from "@workspace/trpc/lib/short-links/shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { Content } from "@/components/content-admin";
import { StatusBadge } from "@/components/status-badge";

type Link = RouterOutputs["shortLinks"]["list"][number];

const UTM_FIELDS = [
  { key: "utmSource", label: "Source", placeholder: "instagram" },
  { key: "utmMedium", label: "Medium", placeholder: "social" },
  { key: "utmCampaign", label: "Campaign", placeholder: "spring-offer" },
  { key: "utmContent", label: "Content", placeholder: "bio-link" },
  { key: "utmTerm", label: "Term", placeholder: "" },
] as const;

type UtmKey = (typeof UTM_FIELDS)[number]["key"];

type Form = {
  url: string;
  title: string;
  slug: string;
  recipient: string;
  notify: boolean;
} & Record<UtmKey, string>;

const emptyForm: Form = {
  url: "",
  title: "",
  slug: "",
  recipient: "",
  notify: false,
  utmSource: "",
  utmMedium: "",
  utmCampaign: "",
  utmContent: "",
  utmTerm: "",
};

const formOf = (link: Link): Form => ({
  url: link.url,
  title: link.title ?? "",
  slug: link.slug,
  recipient: link.recipient ?? "",
  notify: link.notify,
  utmSource: link.utmSource ?? "",
  utmMedium: link.utmMedium ?? "",
  utmCampaign: link.utmCampaign ?? "",
  utmContent: link.utmContent ?? "",
  utmTerm: link.utmTerm ?? "",
});

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function AdminLinksPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(trpc.shortLinks.list.queryOptions());
  const [editing, setEditing] = useState<Link | "new" | null>(null);
  const [open, setOpen] = useState<Link | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.shortLinks.list.queryKey() });

  const setNotify = useMutation(
    trpc.shortLinks.setNotify.mutationOptions({ onSuccess: refresh, onError: (e) => toast.error(e.message) })
  );
  const setArchived = useMutation(
    trpc.shortLinks.setArchived.mutationOptions({ onSuccess: refresh, onError: (e) => toast.error(e.message) })
  );

  const rows = (data ?? []).filter((l) => showArchived || !l.archivedAt);
  const archivedCount = (data ?? []).filter((l) => l.archivedAt).length;

  return (
    <Content>
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <h1 className="text-xl font-semibold tracking-tight">Links</h1>
        <span className="text-num text-muted-foreground text-xs">{rows.length || ""}</span>
        <div className="ml-auto flex items-center gap-2">
          {archivedCount > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
            </Button>
          )}
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> New link
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !rows.length ? (
        <p className="text-muted-foreground py-12 text-center text-sm">
          No links yet. Make one for a client or a post.
        </p>
      ) : (
        <div className="bg-card overflow-x-auto rounded-2xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Link</TableHead>
                <TableHead>For</TableHead>
                <TableHead className="text-right">Opens</TableHead>
                <TableHead>Last opened</TableHead>
                <TableHead>Notify me</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((link) => (
                <TableRow key={link.id} className={link.archivedAt ? "opacity-50" : undefined}>
                  <TableCell className="max-w-[320px]">
                    <button
                      type="button"
                      className="block w-full cursor-pointer text-left"
                      onClick={() => setOpen(link)}
                    >
                      <span className="block truncate text-sm font-medium">{link.title || link.slug}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {SHORT_LINK_HOST}/{link.slug} → {hostOf(link.url)}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="text-sm">{link.recipient || "—"}</TableCell>
                  <TableCell className="text-num text-right text-sm">{link.clicks}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {link.lastOpenedAt ? formatDistanceToNow(link.lastOpenedAt, { addSuffix: true }) : "—"}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={link.notify}
                      disabled={!!link.archivedAt}
                      onCheckedChange={(on) => setNotify.mutate({ id: link.id, on })}
                      aria-label="Notify me when opened"
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <CopyButton slug={link.slug} />
                      <Button variant="ghost" size="icon" className="size-7" onClick={() => setEditing(link)}>
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        title={link.archivedAt ? "Restore" : "Archive"}
                        onClick={() => setArchived.mutate({ id: link.id, archived: !link.archivedAt })}
                      >
                        {link.archivedAt ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing && (
        <LinkDialog
          link={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(link) => {
            refresh();
            setEditing(null);
            void navigator.clipboard?.writeText(shortLinkUrl(link.slug)).catch(() => {});
            toast.success(`Saved. ${SHORT_LINK_HOST}/${link.slug} copied.`);
          }}
        />
      )}

      <ClicksSheet link={open} onClose={() => setOpen(null)} />
    </Content>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function CopyButton({ slug }: { slug: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7"
      title="Copy link"
      onClick={() => {
        void navigator.clipboard.writeText(shortLinkUrl(slug)).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </Button>
  );
}

function LinkDialog({
  link,
  onClose,
  onSaved,
}: {
  link: Link | null;
  onClose: () => void;
  onSaved: (link: Link) => void;
}) {
  const trpc = useTRPC();
  const [form, setForm] = useState<Form>(link ? formOf(link) : emptyForm);
  const [slugTouched, setSlugTouched] = useState(!!link);
  const [showUtm, setShowUtm] = useState(!!(link && UTM_FIELDS.some((f) => link[f.key])));
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const slug = useDebounced(form.slug);
  const check = useQuery({
    ...trpc.shortLinks.slugAvailable.queryOptions({ slug, id: link?.id }),
    enabled: slug.length > 0,
  });

  const opts = {
    onSuccess: (saved: Link) => onSaved(saved),
    onError: (e: { message: string }) => toast.error(e.message),
  };
  const create = useMutation(trpc.shortLinks.create.mutationOptions(opts));
  const update = useMutation(trpc.shortLinks.update.mutationOptions(opts));
  const saving = create.isPending || update.isPending;

  const finalUrl = form.url ? withUtm(form.url, form) : "";
  const slugBad = slug === form.slug && check.data && !check.data.available;

  const submit = () => {
    const payload = { ...form, slug: form.slug || undefined };
    if (link) update.mutate({ ...payload, id: link.id, slug: form.slug });
    else create.mutate(payload);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{link ? "Edit link" : "New link"}</DialogTitle>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="link-url">Goes to</Label>
            <Input
              id="link-url"
              type="url"
              required
              placeholder="https://"
              value={form.url}
              onChange={(e) => set({ url: e.target.value })}
            />
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_TARGETS.map((t) => (
                <Button
                  key={t.label}
                  type="button"
                  variant={form.url === t.url ? "secondary" : "outline"}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    const patch: Partial<Form> = { url: t.url };
                    if (!form.title.trim()) {
                      patch.title = t.title;
                      if (!slugTouched) patch.slug = shortSlug(t.title);
                    }
                    set(patch);
                  }}
                >
                  {t.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="link-title">Title</Label>
            <Input
              id="link-title"
              placeholder="Bunny's Donuts proposal"
              value={form.title}
              onChange={(e) => {
                const title = e.target.value;
                set(slugTouched ? { title } : { title, slug: shortSlug(title) });
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="link-slug">Link name</Label>
            <div className="flex items-center rounded-md border focus-within:ring-[3px] focus-within:ring-ring/50">
              <span className="text-muted-foreground pl-3 text-sm">{SHORT_LINK_HOST}/</span>
              <input
                id="link-slug"
                className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none"
                placeholder="bunnys-donuts"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") });
                }}
              />
            </div>
            <p className={slugBad ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
              {slugBad
                ? check.data?.message
                : !form.slug
                  ? "Leave empty for a random name."
                  : slug === form.slug && check.data?.available
                    ? "Available"
                    : "Checking…"}
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="link-notify">Notify me</Label>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Message on Discord when someone opens it (once per 30 min).
              </p>
              {form.url && !isConfirmableTarget(form.url) && (
                <p className="text-muted-foreground mt-1 text-xs">
                  Only works for alisamadii.com pages. Opens of other sites can&apos;t be confirmed.
                </p>
              )}
            </div>
            <Switch id="link-notify" checked={form.notify} onCheckedChange={(notify) => set({ notify })} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="link-recipient">For (optional)</Label>
            <Input
              id="link-recipient"
              placeholder="John at John's Automotive"
              value={form.recipient}
              onChange={(e) => set({ recipient: e.target.value })}
            />
          </div>

          {showUtm ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-sm font-medium">Google Analytics tags</span>
                {UTM_PRESETS.map((p) => (
                  <Button
                    key={p.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => set({ utmSource: p.utmSource, utmMedium: p.utmMedium })}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {UTM_FIELDS.map((f) => (
                  <div key={f.key} className="flex flex-col gap-1">
                    <Label htmlFor={`utm-${f.key}`} className="text-xs">
                      {f.label}
                    </Label>
                    <Input
                      id={`utm-${f.key}`}
                      placeholder={f.placeholder}
                      value={form[f.key]}
                      onChange={(e) => set({ [f.key]: e.target.value } as Partial<Form>)}
                    />
                  </div>
                ))}
              </div>
              {finalUrl && finalUrl !== form.url && (
                <p className="text-muted-foreground break-all text-xs">Opens {finalUrl}</p>
              )}
            </div>
          ) : (
            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setShowUtm(true)}>
              <Plus className="size-4" /> Google Analytics tags
            </Button>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !form.url || !!slugBad}>
              {saving ? "Saving…" : link ? "Save" : "Create link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ClicksSheet({ link, onClose }: { link: Link | null; onClose: () => void }) {
  const trpc = useTRPC();
  const { data, isLoading } = useQuery({
    ...trpc.shortLinks.clicks.queryOptions({ id: link?.id ?? "" }),
    enabled: !!link,
  });

  return (
    <Sheet open={!!link} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {link && (
          <>
            <SheetHeader>
              <SheetTitle>{link.title || link.slug}</SheetTitle>
              <p className="text-muted-foreground break-all text-xs">
                {SHORT_LINK_HOST}/{link.slug} → {withUtm(link.url, link)}
              </p>
            </SheetHeader>
            <div className="flex flex-col gap-2 px-4 pb-6">
              <p className="text-sm">
                <span className="text-num font-semibold">{link.clicks}</span> opens
                {link.createdAt && (
                  <span className="text-muted-foreground"> · made {format(link.createdAt, "MMM d, yyyy")}</span>
                )}
              </p>
              {isLoading ? (
                <Skeleton className="h-40 rounded-xl" />
              ) : !data?.length ? (
                <p className="text-muted-foreground py-8 text-center text-sm">Nobody opened it yet.</p>
              ) : (
                <ul className="divide-y rounded-xl border">
                  {data.map((c) => (
                    <li key={c.id} className={c.isBot ? "px-3 py-2 opacity-50" : "px-3 py-2"}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span>{format(c.at, "MMM d, h:mm a")}</span>
                        {c.isBot ? (
                          <StatusBadge tone="gray">Preview / bot</StatusBadge>
                        ) : (
                          <span className="text-muted-foreground text-xs capitalize">
                            {[c.device, c.country].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {c.referrer && (
                        <p className="text-muted-foreground truncate text-xs">from {hostOf(c.referrer)}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
