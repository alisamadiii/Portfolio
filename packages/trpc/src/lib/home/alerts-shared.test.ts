import { describe, expect, it } from "vitest";

import { bestWeek, buildHomeAlerts, isDismissable, isSnoozable } from "./alerts-shared";

const now = new Date("2026-12-19T15:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const daysFromNow = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

describe("buildHomeAlerts", () => {
  it("returns nothing on a quiet day", () => {
    const r = buildHomeAlerts({}, {}, now);
    expect(r).toEqual({ banner: null, critical: [], todo: [], announcement: null, badges: {} });
  });

  it("shows one banner for the website being down", () => {
    const r = buildHomeAlerts({ site: { down: true, downSince: hoursAgo(3) } }, {}, now);
    expect(r.banner?.kind).toBe("site_down");
    expect(r.banner?.title).toBe("Your website is down");
    expect(r.banner?.action?.href).toBe("/site-monitor");
  });

  it("merges two critical alerts into one banner", () => {
    const r = buildHomeAlerts({ site: { down: true }, paymentFailed: true }, {}, now);
    expect(r.banner?.title).toBe("2 problems need attention");
    expect(r.critical).toHaveLength(2);
  });

  it("critical alerts can't be snoozed or dismissed", () => {
    const state = { "site_down:site": { snoozedUntil: daysFromNow(1), dismissedAt: hoursAgo(1) } };
    const r = buildHomeAlerts({ site: { down: true } }, state, now);
    expect(r.banner?.id).toBe("site_down:site");
    expect(isSnoozable("site_down:site")).toBe(false);
    expect(isSnoozable("payment_failed:subscription")).toBe(false);
    expect(isDismissable("site_down:site")).toBe(false);
  });

  it("only lists leads waiting more than 24 hours", () => {
    const r = buildHomeAlerts(
      {
        waitingLeads: [
          { key: "lead-1", name: "Gabby Collins", since: hoursAgo(26) },
          { key: "lead-2", name: "Siraji", since: hoursAgo(2) },
        ],
      },
      {},
      now
    );
    expect(r.todo.map((a) => a.title)).toEqual(["Gabby Collins has waited 26 hours"]);
    expect(r.todo[0]!.action).toEqual({ label: "Reply", href: "/inbox?c=lead-1" });
  });

  it("sorts To do broken > urgent > waiting > upcoming", () => {
    const r = buildHomeAlerts(
      {
        setup: [{ id: "business-info", title: "Finish your business info", body: "0 of 7", href: "/settings/business-info", done: false }],
        site: { down: false, domainExpiry: daysFromNow(5), host: "example.com" },
        waitingLeads: [{ key: "lead-1", name: "Gabby", since: hoursAgo(30) }],
        openUpdates: [{ id: "u1", title: "SEO", answered: 0, total: 41, answeredAt: null }],
      },
      {},
      now
    );
    expect(r.todo.map((a) => a.kind)).toEqual(["gbp_update", "lead_waiting", "domain_renewal", "setup_step"]);
    expect(r.todo[0]!.tag).toBe("Urgent");
  });

  it("keeps every To do row so Home can show 3 and 'See all n'", () => {
    const setup = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, title: `Step ${i}`, body: "", href: "/", done: false }));
    expect(buildHomeAlerts({ setup }, {}, now).todo).toHaveLength(5);
  });

  it("hides a snoozed warning until the snooze ends", () => {
    const signals = { waitingLeads: [{ key: "lead-1", name: "Gabby", since: hoursAgo(30) }] };
    expect(buildHomeAlerts(signals, { "lead_waiting:lead-1": { snoozedUntil: daysFromNow(0.5) } }, now).todo).toHaveLength(0);
    expect(buildHomeAlerts(signals, { "lead_waiting:lead-1": { snoozedUntil: hoursAgo(1) } }, now).todo).toHaveLength(1);
  });

  it("domain renewal shows only within 7 days", () => {
    expect(buildHomeAlerts({ site: { down: false, domainExpiry: daysFromNow(10) } }, {}, now).todo).toHaveLength(0);
    expect(buildHomeAlerts({ site: { down: false, domainExpiry: daysFromNow(5) } }, {}, now).todo[0]!.title).toBe(
      "Your domain renews in 5 days"
    );
    expect(buildHomeAlerts({ site: { down: false, domainExpiry: daysFromNow(-2) } }, {}, now).todo).toHaveLength(0);
  });

  it("good-news badge hides after 7 days", () => {
    expect(buildHomeAlerts({ firstGoogleLeadAt: hoursAgo(24) }, {}, now).badges.leads?.title).toBe("First lead from Google");
    expect(buildHomeAlerts({ firstGoogleLeadAt: hoursAgo(24 * 8) }, {}, now).badges.leads).toBeUndefined();
  });

  it("never puts a good-news badge on a card with a problem", () => {
    const r = buildHomeAlerts(
      { firstGoogleLeadAt: hoursAgo(24), waitingLeads: [{ key: "lead-1", name: "Gabby", since: hoursAgo(30) }] },
      {},
      now
    );
    expect(r.badges.leads).toBeUndefined();
  });

  it("announcement disappears for good once dismissed", () => {
    const newApp = { id: "loyalty", title: "Loyalty cards in Apple Wallet", body: "", href: "/loyalty" };
    expect(buildHomeAlerts({ newApp }, {}, now).announcement?.id).toBe("new_app:loyalty");
    expect(buildHomeAlerts({ newApp }, { "new_app:loyalty": { dismissedAt: hoursAgo(1) } }, now).announcement).toBeNull();
    expect(isDismissable("new_app:loyalty")).toBe(true);
  });
});

describe("bestWeek", () => {
  const flat = (days: number, v: number) => Array.from({ length: days }, () => v);

  it("is true when the last 7 days beat every earlier week", () => {
    expect(bestWeek([...flat(60, 10), ...flat(7, 20)])).toBe(true);
  });

  it("is false when an earlier week was as good", () => {
    expect(bestWeek([...flat(20, 10), ...flat(7, 30), ...flat(33, 10), ...flat(7, 20)])).toBe(false);
  });

  it("needs 4 earlier weeks of traffic", () => {
    expect(bestWeek([...flat(60, 0), ...flat(20, 5), ...flat(7, 20)])).toBe(false);
    expect(bestWeek(flat(20, 10))).toBe(false);
  });
});
