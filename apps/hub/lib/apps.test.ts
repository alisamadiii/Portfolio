import { describe, expect, it } from "vitest";

import { APP_IDS, planAllowsApp } from "@workspace/trpc/lib/apps";
import { entitlementFor } from "@workspace/trpc/lib/payment/plans";

import {
  accountNav,
  APPS,
  BILLING_NAV,
  SETTINGS_NAV,
  settingsNav,
  settingsTabFor,
  appById,
  isNewNav,
  PAID_NAV,
  paidNavFor,
  projectCoreNav,
  projectNav,
  type AppDef,
} from "./apps";

// DELIBERATE CHANGE (2026-12-04, apps are no longer installed): appState
// ("installed" | "included" | "locked") left the registry with the Apps page.
// The old assertions now go through this stand-in, which keeps the plan half
// (planAllowsApp) and treats a listed id as "installed" exactly like before.
const appState = (app: AppDef, installed: readonly string[], entitlement: Parameters<typeof planAllowsApp>[1]) =>
  installed.includes(app.id) ? "installed" : planAllowsApp(app.id, entitlement) ? "included" : "locked";

// DELIBERATE CHANGE (2026-11-15, plans priced per client): free projects can
// add NO app, feature-less ones (Resend, Calendar, Neon, Wix) included, and
// admins get no bypass here. The old "included on every plan" assertions and
// lockedCta ("upgrade" vs "ask") were replaced: a locked app is always
// "Upgrade", linking to the project's Billing page.
const FREE = entitlementFor("p", null);
const live = (plan: string) =>
  entitlementFor("p", {
    status: "active",
    priceId: "price_custom",
    cancelAtPeriodEnd: false,
    metaPlan: plan,
  });
const WEBSITE = live("website:paid");
const CUSTOM = live("agency:custom");

describe("appState", () => {
  it("a feature-less app (Resend) is locked on free, included on any paid plan", () => {
    // DELIBERATE CHANGE (2026-12-13): the Resend app is gone; Wix is the feature-less sample.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): no feature-less app is left, Ads is the sample.
    const ads = appById("google-ads")!;
    expect(appState(ads, [], FREE)).toBe("locked");
    expect(appState(ads, [], WEBSITE)).toBe("included");
    expect(appState(ads, ["google-ads"], FREE)).toBe("installed");
  });

  // DELIBERATE CHANGE (2026-11-15, later the same day): the Website plan now
  // includes every feature (any monthly subscription unlocks every app), so
  // Leads is included on it; the "WEBSITE stays locked" assertion was flipped.
  it("a gated app stays locked on free, included on any monthly plan", () => {
    // Inbox (2026-12-06) replaced Leads + AI chat; it keeps the Leads plan feature.
    const inbox = appById("inbox")!;
    expect(inbox.feature).toBe("leads");
    expect(appState(inbox, [], FREE)).toBe("locked");
    expect(appState(inbox, [], WEBSITE)).toBe("included");
    expect(appState(inbox, [], CUSTOM)).toBe("included");
  });
});

describe("Neon app", () => {
  // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): the Neon Database app is gone; this
  // test now asserts it stays gone.
  it("needs a paid plan, opens /neon and is a stored app id", () => {
    expect(appById("neon" as never)).toBeUndefined();
    expect(APP_IDS as readonly string[]).not.toContain("neon");
  });

  it("every APPS entry is a valid stored app id and vice versa", () => {
    expect(APPS.map((a) => a.id).sort()).toEqual([...APP_IDS].sort());
  });
});

// DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): the Wix app test now asserts it stays gone.
describe("Wix app", () => {
  it("is gone: no app entry, no app id", () => {
    expect(appById("wix")).toBeUndefined();
    expect(APP_IDS as readonly string[]).not.toContain("wix");
  });
});

// DELIBERATE CHANGE (2026-12-09): the Google reviews app moved to Javably.
// The hub has no google-reviews tool anymore, only the free Javably hand-off row.
describe("Javably row (2026-12-09)", () => {
  it("is not a paid app: no APPS entry, no app id", () => {
    expect(appById("google-reviews")).toBeUndefined();
    expect(APP_IDS as readonly string[]).not.toContain("google-reviews");
    expect(appById("javably")).toBeUndefined();
  });
  it("is a free core row opening javably.com in a new tab, with the Javably mark", () => {
    // DELIBERATE CHANGE (2026-12-13): the Javably row left the sidebar (promo cards link to /javably instead).
    // DELIBERATE CHANGE (2026-12-19): the row is back, Javably is framed inside the hub.
    // DELIBERATE CHANGE (2026-12-19): Javably is the owner's only row, so these calls pass javably: true.
    const row = projectNav({ members: false, javably: true }).flatMap((g) => g.items).find((i) => i.id === "javably");
    // DELIBERATE CHANGE (2026-12-29): no framed page anymore, the row is a plain link to Javably's app.
    expect(row?.path).toBe("https://www.javably.com/app");
    expect(row?.external).toBe(true);
    expect(row?.logo).toBeDefined();
    expect(row?.paid).toBeFalsy();
    expect(paidNavFor("/javably")).toBeUndefined();
  });
});

describe("custom client plans (2026-11-15)", () => {
  it("the custom monthly plan unlocks every app", () => {
    for (const id of APP_IDS) expect(planAllowsApp(id, CUSTOM)).toBe(true);
  });

  it("free unlocks none", () => {
    for (const id of APP_IDS) expect(planAllowsApp(id, FREE)).toBe(false);
  });

  it("hub app features match the server's APP_FEATURES map", () => {
    for (const app of APPS) {
      expect(planAllowsApp(app.id, WEBSITE)).toBe(
        !app.feature || WEBSITE.features.includes(app.feature)
      );
    }
  });
});

describe("entitlementFor with a custom price", () => {
  it("reads the tier from metadata.plan when the price isn't in the catalog", () => {
    expect(CUSTOM.plan).toBe("agency:custom");
    expect(CUSTOM.product).toBe("agency");
  });

  it("ignores an unknown metadata plan", () => {
    expect(live("agency:bogus").plan).toBe("website:free");
  });

  it("a non-live custom subscription is free", () => {
    expect(
      entitlementFor("p", {
        status: "canceled",
        priceId: "price_custom",
        cancelAtPeriodEnd: false,
        metaPlan: "agency:custom",
      }).plan
    ).toBe("website:free");
  });
});

// Regression (2026-11-15): a client plan that includes the catalog Website
// Management price resolved to "Website plan" and left Leads/Ads/Newsletter
// locked. metadata.plan now wins over the catalog price.
describe("client plan containing a catalog price", () => {
  it("metadata.plan wins over the catalog price", async () => {
    const { pricesFor } = await import("@workspace/trpc/lib/payment/plans");
    const websitePrice = pricesFor("website:paid")!.recurring;
    const entitlement = entitlementFor("p", {
      status: "active",
      priceId: websitePrice,
      cancelAtPeriodEnd: false,
      metaPlan: "agency:custom",
    });
    expect(entitlement.plan).toBe("agency:custom");
    for (const id of APP_IDS) expect(planAllowsApp(id, entitlement)).toBe(true);
  });

  it("a catalog subscription without metadata.plan still uses its price", async () => {
    const { pricesFor } = await import("@workspace/trpc/lib/payment/plans");
    expect(
      entitlementFor("p", {
        status: "active",
        priceId: pricesFor("website:paid")!.recurring,
        cancelAtPeriodEnd: false,
        metaPlan: null,
      }).plan
    ).toBe("website:paid");
  });
});

// Regression (2026-11-15): legacy Website plan subscribers saw Leads, Google
// Ads and Newsletter locked although they pay monthly.
describe("legacy Website plan", () => {
  it("unlocks every app", async () => {
    const { pricesFor } = await import("@workspace/trpc/lib/payment/plans");
    const entitlement = entitlementFor("p", {
      status: "active",
      priceId: pricesFor("website:paid")!.recurring,
      cancelAtPeriodEnd: false,
      metaPlan: null,
    });
    for (const id of APP_IDS) expect(planAllowsApp(id, entitlement)).toBe(true);
  });
});

// DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): the Uber Eats, DoorDash and Grubhub app tests now assert they stay gone.
describe("delivery apps removed (2026-12-17)", () => {
  it.each(["uber-eats", "doordash", "grubhub", "shopify", "wix"])("%s has no app entry and no app id", (id) => {
    expect(appById(id)).toBeUndefined();
    expect(APP_IDS as readonly string[]).not.toContain(id);
  });
});

describe("workspace sidebar account group (2026-11-19)", () => {
  it("lists Sites at /sites, never at /, and keeps account billing under /account", () => {
    const nav = accountNav({ isAdmin: false });
    expect(nav[0]).toMatchObject({ id: "sites", path: "/sites" });
    expect(nav.some((i) => i.path === "/")).toBe(false);
    expect(nav.find((i) => i.id === "billing")?.path).toBe("/account/billing");
    expect(nav.some((i) => i.adminOnly)).toBe(false);
  });

  it("adds the locked admin pages for admins only", () => {
    const admin = accountNav({ isAdmin: true });
    expect(admin.filter((i) => i.adminOnly).map((i) => i.path)).toEqual(["/client-websites", "/inspirations"]);
  });

});

describe("Orders in the core nav (2026-11-19)", () => {
  // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): Orders and the Sell group are gone.
  it("is not listed anywhere and has no Sell group", () => {
    const groups = projectNav({ members: true, projectSettings: true, sourceCode: true });
    expect(groups.some((g) => (g.id as string) === "sell")).toBe(false);
    expect(groups.flatMap((g) => g.items).some((i) => i.id === "orders")).toBe(false);
    expect(paidNavFor("/orders")).toBeUndefined();
  });
});

describe("MCP Servers in the project nav (2026-11-30)", () => {
  const ids = (members: boolean) => projectNav({ members }).flatMap((g) => g.items.map((i) => i.id));

  // DELIBERATE CHANGE (2026-12-04): MCP Servers moved from after Members into
  // the Tools group (Members now lives in Settings), for every role.
  it("sits in the Tools group for managers and everyone else", () => {
    for (const members of [true, false]) {
      // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): no Tools group, MCP Servers is a core row.
      const tools = projectNav({ members }).find((g) => g.id === "core")!;
      expect(tools.items.map((i) => i.id)).toContain("mcp-servers");
    }
    expect(ids(false)).not.toContain("members");
  });

  it("is a project page (relative path), no longer in the account group", () => {
    const item = projectNav({ members: false }).flatMap((g) => g.items).find((i) => i.id === "mcp-servers");
    expect(item?.path).toBe("mcp-servers");
    expect(accountNav({ isAdmin: true }).some((i) => i.id === "mcp-servers")).toBe(false);
  });
});

describe("Coming soon badge (2026-11-19)", () => {
  // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): DoorDash and Grubhub were the only flagged apps; the flag is gone.
  it("no app carries a comingSoon flag", () => {
    for (const app of APPS) expect("comingSoon" in app, app.id).toBe(false);
  });
});

describe("Site Monitor in the core nav (2026-11-20)", () => {
  it("shows for every project, right after Website", () => {
    // DELIBERATE CHANGE (2026-12-04): projectCoreNav lost its members option (Members moved to Settings).
    // DELIBERATE CHANGE (2026-12-06): Inbox sits between Home and Website.
    const ids = projectCoreNav().map((i) => i.id);
    expect(ids.slice(0, 4)).toEqual(["home", "inbox", "website", "site-monitor"]);
    expect(projectCoreNav().find((i) => i.id === "site-monitor")?.path).toBe("site-monitor");
  });
});

// 2026-11-28: Automations, Google Calendar, Newsletter and Feedback left the
// hub (GoHighLevel handles comms). Old projects may still list their ids in
// hub_project.apps; the registry must not know them so the sidebar, the Apps
// page and useInstalledApps drop them instead of crashing.
describe("removed apps (2026-11-28)", () => {
  // 2026-11-30: Local Rank became the core "seo" page (path /local-rank).
  // 2026-12-17: the Sell apps, Orders, Local Rank ("seo") and Ranking left too.
  it.each(["gcal", "newsletter", "feedback", "automations", "local-rank", "seo", "ranking", "orders", "uber-eats", "doordash", "grubhub", "shopify", "wix"])("%s is gone from the registry", (id) => {
    expect(appById(id)).toBeUndefined();
    expect((APP_IDS as readonly string[]).includes(id)).toBe(false);
    // DELIBERATE CHANGE (2026-12-04): checked across the whole grouped nav.
    expect(projectNav({ members: true }).flatMap((g) => g.items).find((i) => i.id === id)).toBeUndefined();
  });
});

describe("isNewNav (sidebar New badge, 2026-11-28)", () => {
  const now = new Date("2026-11-28T12:00:00");
  it("is new for 14 days from addedAt", () => {
    expect(isNewNav("2026-11-27", now)).toBe(true);
    expect(isNewNav("2026-11-15", now)).toBe(true);
    expect(isNewNav("2026-11-14", now)).toBe(false);
  });
  it("is never new without a valid past date", () => {
    expect(isNewNav(undefined, now)).toBe(false);
    expect(isNewNav("not-a-date", now)).toBe(false);
    expect(isNewNav("2026-12-30", now)).toBe(false);
  });
});

describe("Local Rank core page (2026-11-30)", () => {
  // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): Local Rank is gone.
  it("has no row and no plan card", () => {
    expect(projectNav({ members: true }).flatMap((g) => g.items).find((i) => i.id === "seo")).toBeUndefined();
    expect(paidNavFor("/local-rank")).toBeUndefined();
  });
});

describe("Hosting in the core nav (2026-12-04)", () => {
  it("is always shown, labelled Hosting at /hosting, with no brand logo", () => {
    for (const members of [true, false]) {
      for (const website of [true, false]) {
        // DELIBERATE CHANGE (2026-12-04): Hosting moved into the Tools group.
        // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): the Hosting page is gone.
        const hosting = projectNav({ members, website }).flatMap((g) => g.items).find((i) => i.id === "hosting");
        expect(hosting).toBeUndefined();
      }
    }
    expect(projectNav({ members: false }).flatMap((g) => g.items).some((i) => i.id === "vercel")).toBe(false);
  });
});

describe("grouped sidebar, no installs (2026-12-04)", () => {
  const all = (opts: Parameters<typeof projectNav>[0]) => projectNav(opts).flatMap((g) => g.items);

  it("renders the core pages, then Grow, Sell, Tools, Settings", () => {
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened).
    // DELIBERATE CHANGE (2026-12-13): the SEO group (id "search") sits before Sell.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): only core and Settings are left.
    expect(projectNav({ members: true, projectSettings: true }).map((g) => g.id)).toEqual(["core", "settings"]);
    expect(projectNav({ members: true }).map((g) => g.label)).toEqual([undefined, "Settings"]);
  });

  it("puts every tool in its group, always listed", () => {
    // DELIBERATE CHANGE (2026-12-19): Javably is the owner's only row, so these calls pass javably: true.
    const groups = Object.fromEntries(projectNav({ members: true, projectSettings: true, sourceCode: true, javably: true }).map((g) => [g.id, g.items.map((i) => i.id)]));
    // DELIBERATE CHANGE (2026-12-08): Reviews + Review replies became one Google page.
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): Grow and Tools rows live in core.
    // DELIBERATE CHANGE (2026-12-09): the Google row became the Javably row (reviews moved to javably.com).
    // DELIBERATE CHANGE (2026-12-13): Analytics and Local Rank moved to the SEO group, the Javably row is gone.
    // DELIBERATE CHANGE (2026-12-13): the Email (Resend) row is gone.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): Analytics is its own core row, in no group.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back, after Analytics.
    // DELIBERATE CHANGE (2026-12-30): Loyalty moved to Javably, its row is gone.
    expect(groups.core).toEqual(["home", "inbox", "website", "site-monitor", "analytics", "javably", "google-ads", "mcp-servers", "source-code"]);
    expect(groups.search).toBeUndefined();
    expect(groups.sell).toBeUndefined();
    expect(groups.grow).toBeUndefined();
    expect(groups.tools).toBeUndefined();
    // DELIBERATE CHANGE (2026-12-08): Settings is one tab group: General
    // first, then Business info, Updates, Templates (moved from core), then
    // Members, Speed, Plan.
    // DELIBERATE CHANGE (2026-12-19): Business info was removed.
    expect(groups.settings).toEqual(["settings", "updates", "templates", "members", "speed", "billing"]);
  });

  it("no nav item carries a third-party logo", () => {
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): Google's row shows Google's G in ink.
    // DELIBERATE CHANGE (2026-12-09): the Javably row shows the Javably mark in ink instead.
    // DELIBERATE CHANGE (2026-12-13): no Javably row, so no row has a logo.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back with its own tile; still no third-party logo.
    for (const item of all({ members: true, projectSettings: true, sourceCode: true })) {
      if (item.id !== "javably") expect(item.logo, item.id).toBeUndefined();
    }
    for (const app of APPS) expect("logo" in app, app.id).toBe(false);
  });

  it("uses neutral names for the Google, Resend and Neon tools", () => {
    const label = (id: string) => all({ members: false }).find((i) => i.id === id)?.label;
    expect(label("google-ads")).toBe("Ads");
    // DELIBERATE CHANGE (2026-12-09): the Google row is gone; Javably keeps its product name.
    // DELIBERATE CHANGE (2026-12-13): the Javably row is gone.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back under its product name.
    expect(all({ members: false, javably: true }).find((i) => i.id === "javably")?.label).toBe("Javably");
    // DELIBERATE CHANGE (2026-12-13): the Email (Resend) app is gone.
    expect(label("resend")).toBeUndefined();
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): the Neon assertion was removed.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed).
    expect(label("shopify")).toBeUndefined();
    expect(label("wix")).toBeUndefined();
  });

  it("hides Members, Speed and Billing without full access", () => {
    const ids = all({ members: false }).map((i) => i.id);
    for (const id of ["members", "speed", "billing"]) expect(ids).not.toContain(id);
  });

  it("drops a group left with no rows", () => {
    // DELIBERATE CHANGE (2026-12-08): Settings always has Business info,
    // Updates and Templates now, so it is never dropped; the first
    // assertion flipped and the second gained those three tabs.
    // DELIBERATE CHANGE (2026-12-19): Business info was removed.
    expect(projectNav({ members: false }).some((g) => g.id === "settings")).toBe(true);
    expect(projectNav({ members: false, projectSettings: true }).find((g) => g.id === "settings")?.items.map((i) => i.id)).toEqual(["settings", "updates", "templates"]);
  });

  it("maps every paid route (and its sub-pages) to its nav item for the plan card", () => {
    for (const item of PAID_NAV) {
      expect(paidNavFor(`/${item.path}`)?.id, item.path).toBe(item.id);
      expect(item.description, item.id).toBeTruthy();
    }
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed).
    expect(paidNavFor("/orders/uber-eats")).toBeUndefined();
    expect(paidNavFor("/inbox/contacts")?.id).toBe("inbox");
    expect(paidNavFor("/inbox/setup/knowledge")?.id).toBe("inbox");
    // DELIBERATE CHANGE (2026-12-13): the Email (Resend) app is gone.
    expect(paidNavFor("/resend/abc")).toBeUndefined();
  });

  it("leaves free pages without a plan card", () => {
    // DELIBERATE CHANGE (2026-12-08): the settings pages moved under /settings
    // (old paths kept too: they redirect and must stay free).
    for (const path of ["/", "/website", "/business-info", "/updates", "/hosting", "/mcp-servers", "/members", "/billing", "/settings", "/source-code", "/settings/business-info", "/settings/business-info/keywords", "/settings/updates", "/settings/updates/12", "/settings/templates", "/settings/members", "/settings/plan"]) {
      expect(paidNavFor(path), path).toBeUndefined();
    }
  });

  it("the paid pages are the tools plus Local Rank, Orders and Speed", () => {
    expect(PAID_NAV.map((i) => i.id).sort()).toEqual(
      // DELIBERATE CHANGE (2026-12-08): reviews-ai merged into google-reviews (/google).
      // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): neon dropped.
      // DELIBERATE CHANGE (2026-12-09): google-reviews dropped (Javably row is free).
      // DELIBERATE CHANGE (2026-12-13): Site Monitor comes with the Basic plan.
      // DELIBERATE CHANGE (2026-12-13): Local SEO is paid (Managed plan only); Email (Resend) removed.
      // DELIBERATE CHANGE (2026-12-13): Local SEO became Ranking.
      // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed).
      ["inbox", "site-monitor", "analytics", "google-ads", "speed"].sort()
    );
  });
});

describe("group New count (2026-12-04)", () => {
  const newIn = (group: string, now: Date) =>
    projectNav({ members: true }).find((g) => g.id === group)!.items.filter((i) => isNewNav(i.addedAt, now)).length;

  it("counts the group's pages still inside their New window", () => {
    const now = new Date("2026-12-04T12:00:00");
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): Grow and Tools merged into core.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): no Sell group to count.
    expect(projectNav({ members: true }).some((g) => (g.id as string) === "sell")).toBe(false);
  });

  it("drops to zero once every page is older than NEW_NAV_DAYS", () => {
    const later = new Date("2027-01-15T12:00:00");
    for (const group of ["settings"]) expect(newIn(group, later)).toBe(0);
  });
});

describe("sidebar group rows", () => {
  it("every labelled group has an icon for its root-panel row; core has none", () => {
    const groups = projectNav({ members: true, projectSettings: true, sourceCode: true });
    for (const g of groups) {
      if (g.label) expect(g.icon, g.id).toBeTypeOf("object");
      else expect(g.icon).toBeUndefined();
    }
  });
});

describe("hidden sidebar rows (2026-12-06)", () => {
  // DELIBERATE CHANGE (2026-12-19): Javably is the owner's only row, so this passes javably: true.
  const full = projectNav({ members: true, projectSettings: true, sourceCode: true, javably: true });
  it("Local Rank, Ads, Review replies and Database keep their page but get no row", () => {
    const hidden = full.flatMap((g) => g.items).filter((i) => i.hidden).map((i) => i.id).sort();
    // DELIBERATE CHANGE (2026-12-08): Review replies is gone (part of Google).
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): neon dropped.
    // DELIBERATE CHANGE (2026-12-13): Local Rank is a visible row of the SEO group.
    // DELIBERATE CHANGE (2026-12-19): the Website row left the sidebar (page stays).
    expect(hidden).toEqual(["google-ads", "website"]);
  });
  it("hidden pages stay plan-gated", () => {
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): /local-rank has no page anymore.
    for (const path of ["/google-ads"]) expect(paidNavFor(path), path).toBeDefined();
    expect(paidNavFor("/local-rank")).toBeUndefined();
  });
  it("Grow and Tools still have visible rows", () => {
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): the visible Grow and Tools rows are core rows now.
    const visible = (id: string) => full.find((g) => g.id === id)!.items.filter((i) => !i.hidden).map((i) => i.id);
    // DELIBERATE CHANGE (2026-12-09): Google → Javably.
    // DELIBERATE CHANGE (2026-12-13): Analytics moved to the SEO group, Javably left the sidebar.
    // DELIBERATE CHANGE (2026-12-13): the Email (Resend) row is gone.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): Analytics is back in core.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back, after Analytics.
    // DELIBERATE CHANGE (2026-12-19): the Website row is hidden, so the slice starts one earlier.
    // DELIBERATE CHANGE (2026-12-30): Loyalty moved to Javably, its row is gone.
    expect(visible("core").slice(3)).toEqual(["analytics", "javably", "mcp-servers", "source-code"]);
  });
});

// Stale assertions above (Grow list, PAID_NAV, visible Grow rows, Leads plan
// state) were updated on purpose when Inbox replaced Leads + AI chat (2026-12-06).
describe("Inbox app (2026-12-06)", () => {
  it("is a core row right after Home (not under Grow), paid, marked New, gated by the Leads feature", () => {
    const core = projectNav({ members: true }).find((g) => g.id === "core")!.items;
    expect(core.findIndex((i) => i.id === "inbox")).toBe(1);
    const row = core.find((i) => i.id === "inbox")!;
    expect(row.paid).toBe(true);
    expect(row.hidden).toBeFalsy();
    expect(isNewNav(row.addedAt, new Date("2026-12-10T12:00:00"))).toBe(true);
    // DELIBERATE CHANGE (2026-12-08, Hosting + Neon removed, Grow + Tools flattened): no Grow group to check.
    expect(projectNav({ members: true }).some((g) => g.id === ("grow" as never))).toBe(false);
    expect(paidNavFor("/inbox")?.id).toBe("inbox");
    expect(appById("inbox")?.path).toBe("inbox");
    expect(appById("leads")).toBeUndefined();
    expect(appById("ai-chat")).toBeUndefined();
  });
});

// 2026-12-06: Motion / Purchases left the sidebar (the Purchases assertion above was removed on purpose);
// the Inbox row lists its four sections as indented children.
describe("Inbox sidebar children (2026-12-06)", () => {
  it("lists Contacts · Insights · Setup under the Inbox row, each with its route", () => {
    const row = projectNav({ members: true }).find((g) => g.id === "core")!.items.find((i) => i.id === "inbox")!;
    // No duplicate "Inbox" child: the parent row is that page (Ali, 2026-12-06).
    expect(row.children?.map((c) => c.label)).toEqual(["Contacts", "Insights", "Setup"]);
    expect(row.children?.map((c) => c.path)).toEqual(["inbox/contacts", "inbox/insights", "inbox/setup"]);
  });
  it("no other core row has children", () => {
    const core = projectNav({ members: true }).find((g) => g.id === "core")!.items;
    expect(core.filter((i) => i.children).map((i) => i.id)).toEqual(["inbox"]);
  });
});

describe("Settings tabs (2026-12-08)", () => {
  const ids = (o: Parameters<typeof settingsNav>[0]) => settingsNav(o).map((i) => i.id);

  // DELIBERATE CHANGE (2026-12-19): Business info was removed from both lists.
  it("orders the tabs General, Updates, Templates, Members, Speed, Plan for owners", () => {
    expect(ids({ members: true, projectSettings: true })).toEqual(["settings", "updates", "templates", "members", "speed", "billing"]);
  });

  it("gives content editors Updates and Templates only", () => {
    expect(ids({ members: false })).toEqual(["updates", "templates"]);
  });

  it("puts every tab under /settings, General at /settings itself", () => {
    for (const item of settingsNav({ members: true, projectSettings: true })) {
      expect(item.path === "settings" || item.path.startsWith("settings/"), item.id).toBe(true);
    }
    expect(SETTINGS_NAV.path).toBe("settings");
    expect(BILLING_NAV.path).toBe("settings/plan");
  });

  it("is a tab group in the sidebar, no longer core rows", () => {
    const groups = projectNav({ members: true, projectSettings: true });
    expect(groups.find((g) => g.id === "settings")?.tabs).toBe(true);
    expect(groups.find((g) => g.id === "core")?.items.map((i) => i.id)).not.toContain("business-info");
  });

  it("keeps Speed behind the plan card at /settings/speed, General stays free", () => {
    expect(paidNavFor("/settings/speed")?.id).toBe("speed");
    expect(paidNavFor("/settings")).toBeUndefined();
    expect(paidNavFor("/settings/plan")).toBeUndefined();
  });

  it("lights the longest matching tab (steps and update details keep theirs)", () => {
    const items = settingsNav({ members: true, projectSettings: true });
    expect(settingsTabFor("/settings", items)?.id).toBe("settings");
    // DELIBERATE CHANGE (2026-12-19): Business info was removed; its old
    // paths redirect to /settings and match no tab.
    expect(settingsTabFor("/settings/business-info/keywords", items)).toBeUndefined();
    expect(settingsTabFor("/settings/updates/12", items)?.id).toBe("updates");
    expect(settingsTabFor("/settings/plan", items)?.id).toBe("billing");
    expect(settingsTabFor("/settings/nope", items)).toBeUndefined();
  });
});

describe("flat sidebar, Hosting + Neon removed (2026-12-08)", () => {
  const core = (o: Parameters<typeof projectNav>[0]) =>
    projectNav(o).find((g) => g.id === "core")!.items.filter((i) => !i.hidden).map((i) => i.id);

  it("lists Analytics, Javably, Email, MCP Servers (and Source Code when allowed) as core rows", () => {
    // DELIBERATE CHANGE (2026-12-09): Google → Javably.
    // DELIBERATE CHANGE (2026-12-13): Analytics moved to the SEO group, the Javably row is gone.
    // DELIBERATE CHANGE (2026-12-13): the Email (Resend) row is gone.
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): Analytics is back in core.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back, after Analytics.
    // DELIBERATE CHANGE (2026-12-19): the Website row left the sidebar.
    // DELIBERATE CHANGE (2026-12-19): Javably is the owner's only row, so these calls pass javably: true.
    // DELIBERATE CHANGE (2026-12-30): Loyalty moved to Javably, its row is gone.
    expect(core({ members: false, javably: true })).toEqual(["home", "inbox", "site-monitor", "analytics", "javably", "mcp-servers"]);
    expect(core({ members: true, sourceCode: true }).at(-1)).toBe("source-code");
  });

  it("has no Grow or Tools group", () => {
    const ids = projectNav({ members: true, projectSettings: true, sourceCode: true }).map((g) => g.id as string);
    expect(ids).not.toContain("grow");
    expect(ids).not.toContain("tools");
  });

  it("drops Hosting and the Neon Database app everywhere", () => {
    const all = projectNav({ members: true, projectSettings: true, sourceCode: true }).flatMap((g) => g.items.map((i) => i.id));
    expect(all).not.toContain("hosting");
    expect(all).not.toContain("neon");
    expect(APP_IDS as readonly string[]).not.toContain("neon");
    expect(paidNavFor("/neon")).toBeUndefined();
  });

  it("shows a brand mark on the Javably row only", () => {
    // DELIBERATE CHANGE (2026-12-09): was Google's G on the Google row.
    // DELIBERATE CHANGE (2026-12-19): Javably is the owner's only row, so these calls pass javably: true.
    const rows = projectNav({ members: true, projectSettings: true, sourceCode: true, javably: true }).flatMap((g) => g.items);
    // DELIBERATE CHANGE (2026-12-13): the Javably row left the sidebar, so no row has a mark.
    // DELIBERATE CHANGE (2026-12-19): the Javably row is back with the Javably tile.
    expect(rows.filter((i) => i.logo).map((i) => i.id)).toEqual(["javably"]);
  });

  it("keeps the hidden Local Rank page plan-gated", () => {
    // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed).
    expect(paidNavFor("/local-rank")).toBeUndefined();
  });
});

describe("SEO group (2026-12-13)", () => {
  // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): the SEO group is gone; Analytics is a core row on its own.
  it("has no SEO group; Analytics is a plan-gated core row, in no group", () => {
    const groups = projectNav({ members: false });
    expect(groups.some((g) => (g.id as string) === "search")).toBe(false);
    const core = groups.find((g) => g.id === "core")!.items;
    expect(core.find((i) => i.id === "analytics")?.hidden).toBeFalsy();
    expect(groups.filter((g) => g.id !== "core").flatMap((g) => g.items).some((i) => i.id === "analytics")).toBe(false);
    expect(paidNavFor("/analytics")?.id).toBe("analytics");
    expect(paidNavFor("/ranking")).toBeUndefined();
  });
});

describe("Javably promo instead of a sidebar row (2026-12-13)", () => {
  // DELIBERATE CHANGE (2026-12-19): every role's sidebar lists /javably again (once).
  it("every role's sidebar lists Javably once", () => {
    for (const members of [true, false]) {
      // DELIBERATE CHANGE (2026-12-19): only the owner's sidebar (javably: true) has it.
      const paths = projectNav({ members, projectSettings: true, sourceCode: true, javably: true }).flatMap((g) => g.items).map((i) => i.path);
      // DELIBERATE CHANGE (2026-12-29): the row links to javably.com.
      expect(paths.filter((p) => p === "https://www.javably.com/app")).toHaveLength(1);
    }
  });
});

describe("Site Monitor needs a plan (2026-12-13)", () => {
  it("is a paid core row, plan-gated with its sub-pages", () => {
    const row = projectCoreNav().find((i) => i.id === "site-monitor")!;
    expect(row.paid).toBe(true);
    expect(row.description).toBeTruthy();
    for (const path of ["/site-monitor", "/site-monitor/problems", "/site-monitor/history"]) {
      expect(paidNavFor(path)?.id, path).toBe("site-monitor");
    }
  });
});

describe("Local Rank + Local SEO on the Managed plan only (2026-12-13)", () => {
  // DELIBERATE CHANGE (2026-12-17, hub = web agency only: Sell apps, Local Rank and Ranking removed): no row needs a local-seo feature anymore.
  it("no nav row needs the local-seo feature", () => {
    const rows = projectNav({ members: true, projectSettings: true, sourceCode: true }).flatMap((g) => g.items);
    expect(rows.some((i) => (i.feature as string | undefined) === "local-seo")).toBe(false);
  });
});

describe("Email (Resend) app removed (2026-12-13)", () => {
  it("has no app entry, no app id and no sidebar row", () => {
    expect(appById("resend")).toBeUndefined();
    expect(APP_IDS as readonly string[]).not.toContain("resend");
    const ids = projectNav({ members: true, projectSettings: true, sourceCode: true }).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).not.toContain("resend");
  });
});

describe("Business info removed (2026-12-19)", () => {
  it("is in no Settings tab list and no sidebar group", () => {
    for (const o of [{ members: true, projectSettings: true }, { members: false }]) {
      expect(settingsNav(o).map((i) => i.id)).not.toContain("business-info");
      expect(projectNav(o).flatMap((g) => g.items.map((i) => i.path))).not.toContain("settings/business-info");
    }
  });
});

describe("Dashboard + no Website row (2026-12-19)", () => {
  const core = projectNav({ members: true, projectSettings: true }).find((g) => g.id === "core")!.items;
  it("labels the home row Dashboard", () => {
    expect(core.find((i) => i.id === "home")?.label).toBe("Dashboard");
  });
  it("keeps the Website page but hides its row", () => {
    expect(core.find((i) => i.id === "website")?.hidden).toBe(true);
  });
});

describe("Javably for the project owner only (2026-12-19)", () => {
  it("has no Javably row unless the caller owns the project, admins and members included", () => {
    for (const o of [{ members: true, projectSettings: true }, { members: false }]) {
      expect(projectNav(o).flatMap((g) => g.items).some((i) => i.id === "javably")).toBe(false);
      expect(projectNav({ ...o, javably: true }).flatMap((g) => g.items).some((i) => i.id === "javably")).toBe(true);
    }
  });
});
