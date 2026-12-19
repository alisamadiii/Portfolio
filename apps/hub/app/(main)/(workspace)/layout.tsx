"use client";

import { usePathname } from "next/navigation";

import { WorkspaceShell } from "@/components/ds/layout/workspace-shell";

/** Every page except the editor: top bar with the project switcher + the one sidebar. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  // Home and the Business info steps use the full width.
  const wide = pathname === "/" || pathname.startsWith("/settings/business-info/");
  // Edge to edge, scrolling inside: the Source Code browser, a client
  // website preview, Analytics (full-height charts), the
  // Inbox (three panes, own slim bar) and Loyalty (header + member list |
  // member, settings | preview), Javably (its app in an iframe).
  const bleed =
    pathname === "/inbox" ||
    pathname.startsWith("/inbox/") ||
    pathname === "/loyalty" ||
    pathname.startsWith("/loyalty/") ||
    pathname.endsWith("/source-code") ||
    pathname === "/analytics" ||
    pathname === "/javably" ||
    /^\/client-websites\/[^/]+/.test(pathname);
  return (
    <WorkspaceShell wide={wide} bleed={bleed}>
      {children}
    </WorkspaceShell>
  );
}
