"use client";

import { usePathname, useRouter } from "next/navigation";

import { SidebarLink } from "@/components/ds/layout/sidebar";
import { UnderlineTabs } from "@/components/ds/ui/tabs";

import { SETUP_NAV, setupNavActive } from "./setup-sections";

// The small nav beside the Setup sub-pages (Knowledge / Skills / Design /
// Install), so a deep page reads as part of Setup rather than a page of its
// own. Same construction as the Hosting pages: a 208px column on desktop,
// underline tabs on phones.

export function SetupNav({ variant }: { variant: "column" | "tabs" }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const active = setupNavActive(pathname);
  if (variant === "tabs") {
    return (
      <div className="px-4 pt-3 md:hidden">
        <UnderlineTabs
          label="Setup"
          items={SETUP_NAV.map((i) => ({ id: i.id, label: i.label }))}
          value={active}
          onChange={(id) => router.push(`/${SETUP_NAV.find((i) => i.id === id)!.path}`)}
        />
      </div>
    );
  }
  return (
    <nav aria-label="Setup" className="hidden w-[208px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface px-3 pt-6 md:flex">
      {SETUP_NAV.map((i) => (
        <SidebarLink key={i.id} item={{ id: i.id, label: i.label, icon: i.icon, path: i.path }} href={`/${i.path}`} active={i.id === active} />
      ))}
    </nav>
  );
}
