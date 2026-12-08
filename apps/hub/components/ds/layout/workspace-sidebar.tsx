"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";

import {
  accountNav,
  isNewNav,
  projectNav,
  type NavGroup,
} from "@/lib/apps";
import { isAdminUser } from "@/lib/authz-shared";

import {
  Sidebar,
  SidebarBackRow,
  SidebarChildLink,
  SidebarDivider,
  SidebarGroupPopover,
  SidebarGroupRow,
  SidebarLink,
  SidebarPanels,
  useIsActive,
} from "./sidebar";

/**
 * The one sidebar. Root: the project's core pages (Inbox with its four
 * sub-pages as indented rows), then one row per labelled group (Grow, Sell,
 * Tools, Settings; every tool always listed, roles hide rows), then the
 * account pages. Desktop: hovering a group opens its pages in a popover.
 * Settings is a tab group: one row, its pages switch with the header tabs.
 * Phones (the drawer): tapping a group slides its pages in from the right
 * with a Back row on top. With no project yet, only the account part renders.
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
  const mobile = useIsMobile();
  const isAdmin = isAdminUser(useCurrentUser().data?.user);
  const url = (p: string) => `/${p}`;
  const groups = hasProject
    ? projectNav({
        members: showSettings,
        website,
        projectSettings: showProjectSettings,
        sourceCode: showSourceCode,
      })
    : [];
  // Hidden rows keep their page and plan gate; they just don't render here.
  const visible = (g: NavGroup) => g.items.filter((i) => !i.hidden);
  const core = groups.find((g) => !g.label);
  const labelled = groups.filter((g) => g.label && visible(g).length > 0);
  const inGroup = (g: NavGroup) => visible(g).some((i) => isActive(url(i.path), i.path === ""));
  // The labelled group holding the current page, if any. Tab groups
  // (Settings) never open a panel: they are one row.
  const activeGroup = labelled.find((g) => !g.tabs && inGroup(g))?.id;

  // Which panel shows: null = root, else a group's pages. Follows the page
  // on every navigation; Back overrides until the next navigation.
  const pathname = usePathname();
  const [panel, setPanel] = useState<NavGroup["id"] | null>(
    () => activeGroup ?? null
  );
  useEffect(() => {
    setPanel(activeGroup ?? null);
  }, [pathname, activeGroup]);
  // Desktop never slides: groups open as popovers.
  const open = panel && mobile ? labelled.find((g) => g.id === panel) : undefined;

  const sumCounts = (g: NavGroup) =>
    visible(g).reduce((n, i) => n + (counts?.[i.id] ?? 0), 0);

  return (
    <Sidebar label="Workspace">
      <SidebarPanels panelKey={open?.id ?? "root"} dir={open ? 1 : -1}>
        {open ? (
          <>
            <SidebarBackRow
              label={open.label ?? ""}
              onBack={() => setPanel(null)}
            />
            {visible(open).map((i) => (
              <SidebarLink
                key={i.id}
                item={i}
                href={url(i.path)}
                active={isActive(url(i.path), i.path === "")}
                count={counts?.[i.id]}
              />
            ))}
          </>
        ) : (
          <>
            {hasProject && (
              <>
                {core && visible(core).map((i) => (
                  <div key={i.id} className="flex shrink-0 flex-col gap-0.5">
                    <SidebarLink
                      item={i}
                      href={url(i.path)}
                      active={isActive(url(i.path), i.path === "" || !!i.children)}
                      count={counts?.[i.id]}
                    />
                    {i.children?.map((c) => (
                      <SidebarChildLink key={c.id} label={c.label} href={url(c.path)} active={isActive(url(c.path))} />
                    ))}
                  </div>
                ))}
                {labelled.length > 0 && <div className="h-2 shrink-0" />}
                {labelled.map((group) =>
                  group.tabs ? (
                    // Settings: one row to the first tab; the page header switches tabs.
                    <SidebarLink
                      key={group.id}
                      item={{ id: group.id, label: group.label ?? "", icon: group.icon, path: visible(group)[0]!.path }}
                      href={url(visible(group)[0]!.path)}
                      active={inGroup(group)}
                      count={sumCounts(group)}
                    />
                  ) : mobile ? (
                    <SidebarGroupRow
                      key={group.id}
                      group={group}
                      active={group.id === activeGroup}
                      count={sumCounts(group)}
                      newCount={visible(group).filter((i) => isNewNav(i.addedAt)).length}
                      onOpen={() => setPanel(group.id)}
                    />
                  ) : (
                    <SidebarGroupPopover
                      key={group.id}
                      group={group}
                      active={group.id === activeGroup}
                      count={sumCounts(group)}
                      newCount={visible(group).filter((i) => isNewNav(i.addedAt)).length}
                    >
                      {visible(group).map((i) => (
                        <SidebarLink key={i.id} item={i} href={url(i.path)} active={isActive(url(i.path), i.path === "")} count={counts?.[i.id]} />
                      ))}
                    </SidebarGroupPopover>
                  )
                )}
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
          </>
        )}
      </SidebarPanels>
    </Sidebar>
  );
}
