import { describe, expect, it } from "vitest";

import {
  assignableRoles,
  canManageMember,
  memberStatus,
} from "@workspace/trpc/lib/cms/members-shared";

import { projectCoreNav, projectNav } from "./apps";

const now = new Date("2026-11-13T12:00:00Z");
const later = new Date("2026-11-14T12:00:00Z");
const earlier = new Date("2026-11-12T12:00:00Z");

describe("memberStatus", () => {
  it("a bound collaborator is active, whatever the invite says", () => {
    expect(memberStatus("user_1", null, now)).toBe("active");
    expect(memberStatus("user_1", earlier, now)).toBe("active");
  });

  it("an unbound collaborator with a valid link is pending", () => {
    expect(memberStatus(null, later, now)).toBe("pending");
  });

  it("an unbound collaborator with an expired or missing link is expired (grants nothing)", () => {
    expect(memberStatus(null, earlier, now)).toBe("expired");
    expect(memberStatus(null, now, now)).toBe("expired");
    expect(memberStatus(null, null, now)).toBe("expired");
  });
});

describe("member management rules", () => {
  it("only admins/owners can grant full access", () => {
    expect(assignableRoles(true)).toContain("full-access");
    expect(assignableRoles(false)).not.toContain("full-access");
    expect(assignableRoles(false)).toEqual(["content-editor", "view-only"]);
  });

  it("a full-access collaborator can't change or remove another full-access member", () => {
    expect(canManageMember("full-access", false)).toBe(false);
    expect(canManageMember("content-editor", false)).toBe(true);
    expect(canManageMember("view-only", false)).toBe(true);
    expect(canManageMember("full-access", true)).toBe(true);
  });
});

describe("projectCoreNav", () => {
  // DELIBERATE CHANGE (2026-12-04): the sidebar is grouped (projectNav).
  // Members moved to the Settings group, MCP Servers to Tools, Local Rank to
  // Grow; the core pages are Home, Website, Site Monitor, Business info,
  // Updates and Templates. These assertions read the grouped nav.
  const ids = (o: { members: boolean }) => projectNav(o).flatMap((g) => g.items.map((i) => i.id));

  // DELIBERATE CHANGE (2026-11-28): the core nav grew Site Monitor (2026-11-20)
  // and SEO, and lost Automations (removed with the Flows service). Members
  // still comes after the last core item.
  // DELIBERATE CHANGE (2026-11-30): MCP Servers follows Members (project
  // page now, was in the account group).
  it("Members sits right below Business info for managers", () => {
    // DELIBERATE CHANGE (2026-12-06): Inbox sits between Home and Website.
    // DELIBERATE CHANGE (2026-12-08): Business info, Updates and Templates
    // left core for the Settings tabs; Members follows them there.
    // DELIBERATE CHANGE (2026-12-19): Business info was removed.
    expect(projectCoreNav().map((i) => i.id)).toEqual([
      "home",
      "inbox",
      "website",
      "site-monitor",
    ]);
    const settings = projectNav({ members: true }).find((g) => g.id === "settings")!;
    expect(settings.items.map((i) => i.id).slice(0, 3)).toEqual(["updates", "templates", "members"]);
    // DELIBERATE CHANGE (2026-12-02): the Netlify page is gone, so the
    // second (Netlify-linked) assertion was removed.
  });

  it("Members is hidden for content editors and view-only", () => {
    expect(ids({ members: false })).not.toContain("members");
  });
});
