"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";

import {
  ACCOUNT_PRODUCTS,
  accountNav,
  isNewNav,
  projectNav,
  type NavGroup,
} from "@/lib/apps";
import { isAdminUser } from "@/lib/authz-shared";

import {
  Sidebar,
  SidebarDivider,
  SidebarLink,
  SidebarSection,
  useIsActive,
} from "./sidebar";

const OPEN_KEY = "hub-sidebar-open";

/**
 * Which labelled groups the viewer opened (all start closed), saved in
 * localStorage and reopened on the next load. `restored` turns true one frame
 * after the saved state applies, so reopened groups show without sliding open.
 */
function useOpenGroups() {
  const [opened, setOpened] = useState<string[]>([]);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setRestored(true));
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]");
      if (Array.isArray(saved)) {
        const ids = saved.filter((id): id is string => typeof id === "string");
        setOpened((prev) => [...new Set([...prev, ...ids])]);
      }
    } catch {
      // Blocked or bad storage: groups start closed.
    }
    return () => cancelAnimationFrame(frame);
  }, []);
  const toggle = (id: NavGroup["id"], open?: boolean) =>
    setOpened((prev) => {
      const show = open ?? !prev.includes(id);
      if (show === prev.includes(id)) return prev;
      const next = show ? [...prev, id] : prev.filter((g) => g !== id);
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {
        // Not saved; still toggles for this visit.
      }
      return next;
    });
  return { opened, toggle, restored };
}

/**
 * The one sidebar: the focused project's pages in groups (core, Grow, Sell,
 * Tools, Settings; every tool always listed, roles hide rows). Each labelled
 * group is a dropdown, closed until opened; landing on a page inside one
 * opens it. Then the
 * account pages below. With no project yet, only the account part renders.
 * `showSettings` (full access) gates Members, Speed and Billing.
 */
export function WorkspaceSidebar({
  hasProject,
  website = true,
  counts,
  showSettings = true,
  showProjectSettings = false,
  showSourceCode = false,
}: {
  hasProject: boolean;
  /** The project has a website (source isn't "none"): the Website editor. */
  website?: boolean;
  /** Things left to do per nav id (useAttention). */
  counts?: Record<string, number>;
  showSettings?: boolean;
  /** Owner or admin: the project Settings page. */
  showProjectSettings?: boolean;
  /** Agency-hosted project with Website Setup paid (or admin): the Source Code page. */
  showSourceCode?: boolean;
}) {
  const isActive = useIsActive();
  const isAdmin = isAdminUser(useCurrentUser().data?.user);
  const url = (p: string) => `/${p}`;
  const groups = projectNav({
    members: showSettings,
    website,
    projectSettings: showProjectSettings,
    sourceCode: showSourceCode,
  });
  const { opened, toggle, restored } = useOpenGroups();
  // Landing on a page inside a closed group opens that group.
  const pathname = usePathname();
  const activeGroup = groups.find((g) =>
    g.items.some((i) => isActive(url(i.path), i.path === ""))
  )?.id;
  useEffect(() => {
    if (activeGroup) toggle(activeGroup, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, activeGroup]);
  return (
    <Sidebar label="Workspace">
      {hasProject && (
        <>
          {groups.map((group) => (
            <SidebarSection
              key={group.id}
              label={group.label}
              open={opened.includes(group.id)}
              onToggle={group.label ? () => toggle(group.id) : undefined}
              newCount={group.items.filter((i) => isNewNav(i.addedAt)).length}
              animate={restored}
            >
              {group.items.map((i) => (
                <SidebarLink
                  key={i.id}
                  item={i}
                  href={url(i.path)}
                  active={isActive(url(i.path), i.path === "")}
                  count={counts?.[i.id]}
                />
              ))}
            </SidebarSection>
          ))}
          <SidebarDivider />
        </>
      )}
      {accountNav({ isAdmin }).map((i) => (
        // Account is exact so /account/billing lights up Billing only.
        <SidebarLink
          key={i.id}
          item={i}
          href={i.path}
          active={isActive(i.path, i.path === "/account")}
        />
      ))}
      <SidebarDivider />
      {ACCOUNT_PRODUCTS.map((i) => (
        <SidebarLink key={i.id} item={i} href={i.path} />
      ))}
    </Sidebar>
  );
}
