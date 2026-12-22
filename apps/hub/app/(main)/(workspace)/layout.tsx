"use client";

import { usePathname } from "next/navigation";

import { WorkspaceShell } from "@/components/ds/layout/workspace-shell";

/** Every page except the editor: top bar with the project switcher + the one sidebar. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  // Home uses the full width.
  const wide = pathname === "/";
  // Edge to edge, scrolling inside: the Source Code browser, a client
  // website preview, Analytics (full-height charts), the
  // Inbox (three panes, own slim bar) and Loyalty (header + member list |
  // member, settings | preview), Javably (its app in an iframe), Hosting
  // (own nav column | page).
  const bleed =
    pathname === "/inbox" ||
    pathname.startsWith("/inbox/") ||
    pathname === "/loyalty" ||
    pathname.startsWith("/loyalty/") ||
    pathname.endsWith("/source-code") ||
    pathname === "/analytics" ||
    pathname === "/javably" ||
    pathname === "/hosting" ||
    pathname.startsWith("/hosting/") ||
    /^\/client-websites\/[^/]+/.test(pathname);
  return (
    <WorkspaceShell wide={wide} bleed={bleed}>
      {children}
    </WorkspaceShell>
  );
}
