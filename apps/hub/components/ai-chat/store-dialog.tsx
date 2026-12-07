"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@workspace/trpc/client";
import { storeSkillTemplate } from "@workspace/trpc/lib/ai-chat/stores/templates";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";

import { Button } from "@/components/ds/ui/button";
import { Field, Input, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

// Connect a Shopify or Wix store with a PUBLIC value only (Storefront token /
// Headless client id), plus the store skill: markdown the assistant reads about
// how buying works on this site (what to ask, what a dozen is, pickup rules).

type Catalog = RouterOutputs["aiChat"]["catalog"]["get"]["catalogs"][number];
type Platform = "shopify" | "wix";

const COPY: Record<Platform, { title: string; text: string; valueLabel: string; valueHint: string; placeholder: string }> = {
  shopify: {
    title: "Connect Shopify",
    text: "Products and checkout links straight from your store, with a public Storefront token. No app to install.",
    valueLabel: "Storefront access token",
    valueHint: "Shopify admin → Settings → Apps and sales channels → Develop apps (or Headless) → Storefront API access token. It is a public token.",
    placeholder: "shpat… or a 32-character token",
  },
  wix: {
    title: "Connect Wix",
    text: "Products or menu items and checkout links, with your Wix Headless client id. Works for Wix Stores and Wix Restaurants.",
    valueLabel: "Client ID",
    valueHint: "Wix dashboard → Settings → Headless settings → OAuth apps → your app's Client ID. It is public.",
    placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  },
};

export function StoreDialog({ platform, catalog, onClose, onRemove }: { platform: Platform; catalog: Catalog | null; onClose: () => void; onRemove: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const cfg = catalog?.config;
  const [domain, setDomain] = useState(cfg?.kind === "shopify_storefront" ? cfg.domain : "");
  const [value, setValue] = useState(cfg?.kind === "shopify_storefront" ? cfg.storefrontToken : cfg?.kind === "wix" ? cfg.clientId : "");
  const [listingUrl, setListingUrl] = useState(catalog?.listingUrl ?? "");
  const templateFor = () => storeSkillTemplate(platform === "shopify" ? "shopify_storefront" : cfg?.kind === "wix" && cfg.wixKind === "restaurants" ? "wix_restaurants" : "wix_stores");
  const [instructions, setInstructions] = useState(catalog?.instructions || templateFor());
  const masked = value.startsWith("•");
  const config = platform === "shopify" ? ({ kind: "shopify_storefront", domain, storefrontToken: value } as const) : ({ kind: "wix", clientId: value } as const);
  const check = useMutation(
    trpc.aiChat.catalog.checkStore.mutationOptions({
      onSuccess: (r) => {
        toast.success(`${r.name}${r.host ? ` · ${r.host}` : ""}${r.count != null ? ` · ${r.count} items` : r.hasProducts ? " · products found" : " · no products yet"}`);
        // A fresh Wix connection learns its kind here: swap the template to match unless the owner already edited it.
        if (platform === "wix" && (instructions === storeSkillTemplate("wix_stores") || instructions === storeSkillTemplate("wix_restaurants"))) setInstructions(storeSkillTemplate(r.kind === "restaurants" ? "wix_restaurants" : "wix_stores"));
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't reach the store.")),
    })
  );
  const save = useMutation(
    trpc.aiChat.catalog.saveStore.mutationOptions({
      onSuccess: (r) => {
        toast.success(`${r.count} ${r.count === 1 ? "product" : "products"} synced.`);
        void queryClient.invalidateQueries({ queryKey: trpc.aiChat.catalog.pathKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.aiChat.skills.pathKey() });
        onClose();
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save the store.")),
    })
  );
  const c = COPY[platform];
  const ready = value.trim().length >= 4 && (platform === "wix" || domain.trim().length >= 3);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[680px]">
        <DialogHeader>
          <DialogTitle>{catalog ? c.title.replace("Connect", "Edit") : c.title}</DialogTitle>
          <DialogDescription>{c.text}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto pr-1">
          {platform === "shopify" && (
            <Field label="Store domain" hint="The myshopify.com address, or your custom domain.">
              <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="your-store.myshopify.com" />
            </Field>
          )}
          <Field label={c.valueLabel} hint={c.valueHint}>
            <div className="flex gap-2">
              <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={c.placeholder} spellCheck={false} />
              <Button disabled={!ready || masked || check.isPending} onClick={() => check.mutate({ projectId, ...config })}>{check.isPending ? "Checking…" : "Check"}</Button>
            </div>
          </Field>
          <Field label="Shop page" hint="Where “See all” sends people." optional>
            <Input value={listingUrl} onChange={(e) => setListingUrl(e.target.value)} placeholder="https://yoursite.com/shop" />
          </Field>
          <Field label="Store skill" hint="The assistant reads this. Describe how buying works on your site: what to ask, what counts as a dozen, pickup rules. Markdown is fine.">
            <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={14} className="font-mono text-[13px] leading-5" spellCheck={false} />
          </Field>
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => setInstructions(templateFor())}>Reset to the template</Button>
              {catalog && <Button variant="ghost" size="sm" className="text-danger" onClick={onRemove}>Remove store</Button>}
            </div>
            <div className="flex gap-2">
              <Button onClick={onClose}>Cancel</Button>
              <Button variant="primary" disabled={!ready || save.isPending} onClick={() => save.mutate({ projectId, provider: platform, config, listingUrl: listingUrl || null, instructions })}>
                {save.isPending ? "Syncing…" : "Save and sync"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
