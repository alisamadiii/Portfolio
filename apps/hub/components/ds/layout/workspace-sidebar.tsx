"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";
import { FREE_PLAN } from "@workspace/trpc/lib/payment/plans";

import { usePlans } from "@/hooks/use-plans";
import { useProjectId } from "@/hooks/use-repo";
import {
  accountNav,
  isNewNav,
  projectNav,
  type NavGroup,
  type NavItem,
} from "@/lib/apps";
import { isAdminUser } from "@/lib/authz-shared";

import {
  Sidebar,
  SidebarChildLink,
  SidebarDivider,
  SidebarGroup,
  SidebarLink,
  useIsActive,
} from "./sidebar";

const OPEN_KEY = "hub-sidebar-open";

/** Which labelled groups are expanded, remembered per browser. */
function useOpenGroups() {
  const [opened, setOpened] = useState<string[]>([]);
  // False until the saved groups are back, so they open without animating.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setRestored(true));
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]");
      if (Array.isArray(saved)) {
        const ids = saved.filter((id): id is string => typeof id === "string");
        setOpened((prev) => [...new Set([...prev, ...ids])]);
      }
    } catch {}
    return () => cancelAnimationFrame(frame);
  }, []);
  const toggle = (id: NavGroup["id"], open?: boolean) =>
    setOpened((prev) => {
      const show = open ?? !prev.includes(id);
      if (show === prev.includes(id)) return prev;
      const next = show ? [...prev, id] : prev.filter((g) => g !== id);
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  return { opened, toggle, restored };
}

/**
 * The one sidebar. The project's core pages (Inbox with its sub-pages as
 * indented rows) and Analytics, then the labelled groups (Settings; every
 * tool always listed, roles hide rows), then the account pages. A group row
 * expands its pages inline (remembered per browser; the group holding the
 * current page opens by itself). Settings is a tab group: one row, its pages
 * switch with the header tabs. With no project yet, only the account part
 * renders. `showSettings` (full access) gates Members, Speed and Billing.
 */
export function WorkspaceSidebar({
  hasProject,
  website = true,
  counts,
  showSettings = true,
  showProjectSettings = false,
  showSourceCode = false,
  showJavably = false,
}: {
  hasProject: boolean;
  /** The project has a website (source isn't "none"): the Website editor. */
  website?: boolean;
  /** Things left to do per nav id (useAttention). */
  counts?: Record<string, number>;
  showSettings?: boolean;
  /** Owner or admin: the project Settings page. */
  showProjectSettings?: boolean;
  /** Agency-hosted project with Website Setup paid: the Source Code page. */
  showSourceCode?: boolean;
  /** The project's owner only, admins excluded: the Javably row. */
  showJavably?: boolean;
}) {
  const isActive = useIsActive();
  const isAdmin = isAdminUser(useCurrentUser().data?.user);
  // External rows (Javably) carry a full address.
  const url = (p: string) => (/^https?:\/\//.test(p) ? p : `/${p}`);
  // No monthly plan: paid rows get a lock (the page shows LockedFeature). Not
  // while plans load, so a paying project never flashes locks.
  const projectId = useProjectId();
  const plans = usePlans();
  const free = !!projectId && !plans.isLoading && plans.forRepo(projectId).plan === FREE_PLAN;
  // Also pages the plan's features don't cover.
  const locked = (i: NavItem) =>
    !!projectId && !plans.isLoading && !!i.paid && (free || (!!i.feature && !plans.can(projectId, i.feature)));
  const groups = hasProject
    ? projectNav({
        members: showSettings,
        website,
        projectSettings: showProjectSettings,
        sourceCode: showSourceCode,
        javably: showJavably,
      })
    : [];
  // Hidden rows keep their page and plan gate; they just don't render here.
  const visible = (g: NavGroup) => g.items.filter((i) => !i.hidden);
  const core = groups.find((g) => !g.label);
  const labelled = groups.filter((g) => g.label && visible(g).length > 0);
  const inGroup = (g: NavGroup) => visible(g).some((i) => isActive(url(i.path), i.path === ""));
  // The labelled group holding the current page, if any (tab groups are one row).
  const activeGroup = labelled.find((g) => !g.tabs && inGroup(g))?.id;

  const pathname = usePathname();
  const { opened, toggle, restored } = useOpenGroups();
  useEffect(() => {
    if (activeGroup) toggle(activeGroup, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, activeGroup]);

  const sumCounts = (g: NavGroup) =>
    visible(g).reduce((n, i) => n + (counts?.[i.id] ?? 0), 0);

  return (
    <Sidebar label="Workspace">
      {hasProject && (
        <>
          {core && visible(core).map((i) => (
            <div key={i.id} className="flex shrink-0 flex-col gap-0.5">
              <SidebarLink
                item={i}
                href={url(i.path)}
                active={isActive(url(i.path), i.path === "" || !!i.children)}
                count={counts?.[i.id]}
                locked={locked(i)}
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
            ) : (
              <SidebarGroup
                key={group.id}
                group={group}
                open={opened.includes(group.id)}
                onToggle={() => toggle(group.id)}
                active={group.id === activeGroup}
                count={sumCounts(group)}
                newCount={visible(group).filter((i) => isNewNav(i.addedAt)).length}
                animate={restored}
              >
                {visible(group).map((i) => (
                  <SidebarLink key={i.id} item={i} href={url(i.path)} active={isActive(url(i.path), i.path === "")} count={counts?.[i.id]} locked={locked(i)} />
                ))}
              </SidebarGroup>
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
    </Sidebar>
  );
}
