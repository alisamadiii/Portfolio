"use client";

import { usePathname } from "next/navigation";

import { WorkspaceShell } from "@/components/ds/layout/workspace-shell";

/** Every page except the editor: top bar with the project switcher + the one sidebar. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  // Dashboards (Home, Orders, AI chat conversations) and the Business info steps use the full width.
  const wide = pathname === "/" || pathname === "/orders" || pathname === "/ai-chat" || pathname.includes("/business-info/");
  // Edge to edge, scrolling inside: the Source Code browser, a client
  // website preview, the Local Rank map, Analytics (full-height charts) and the
  // Hosting pages (own nav column).
  const bleed =
    pathname.endsWith("/source-code") ||
    pathname === "/hosting" ||
    pathname.startsWith("/hosting/") ||
    pathname === "/local-rank" ||
    pathname === "/analytics" ||
    /^\/client-websites\/[^/]+/.test(pathname);
  return (
    <WorkspaceShell wide={wide} bleed={bleed}>
      {children}
    </WorkspaceShell>
  );
}
