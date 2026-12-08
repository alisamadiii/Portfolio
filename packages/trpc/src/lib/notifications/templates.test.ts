import { describe, expect, it } from "vitest";

import { notificationTemplates } from "./templates";

describe("notification links after the Settings move (2026-12-08)", () => {
  const hrefs = Object.values(notificationTemplates).map((t) => (t.build as (p: unknown) => { href?: string | null })(t.sample).href);

  it("never links to the old top-level settings pages", () => {
    for (const href of hrefs) {
      if (!href) continue;
      expect(href, href).not.toMatch(/^\/(billing|members|updates|business-info|templates|speed)(\/|$)/);
    }
  });

  it("billing, members and updates open their /settings tab", () => {
    expect(hrefs).toContain("/settings/plan");
    expect(hrefs).toContain("/settings/members");
    expect(hrefs.some((h) => h?.startsWith("/settings/updates/"))).toBe(true);
  });
});
