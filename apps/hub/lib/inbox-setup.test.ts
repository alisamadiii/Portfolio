import { describe, expect, it } from "vitest";

import { SETUP_NAV, SETUP_SECTION_LIST, SETUP_SECTIONS, setupNavActive } from "@/components/inbox/setup-sections";

describe("Setup sections (one list for the overview rows, the sub-page titles and the Setup nav)", () => {
  it("keeps the four AI chat settings pages in order", () => {
    expect(SETUP_SECTIONS).toEqual(["knowledge", "skills", "design", "install"]);
  });
  it("every section has a label, a description and an icon, labels unique", () => {
    for (const s of SETUP_SECTION_LIST) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.description.length).toBeGreaterThan(0);
      expect(typeof s.icon === "function" || typeof s.icon === "object").toBe(true);
    }
    expect(new Set(SETUP_SECTION_LIST.map((s) => s.label)).size).toBe(SETUP_SECTION_LIST.length);
  });
  it("the nav is Overview followed by the sections, each with its own path", () => {
    expect(SETUP_NAV.map((i) => i.id)).toEqual(["overview", "knowledge", "skills", "design", "install"]);
    expect(SETUP_NAV.map((i) => i.path)).toEqual(["inbox/setup", "inbox/setup/knowledge", "inbox/setup/skills", "inbox/setup/design", "inbox/setup/install"]);
  });
});

describe("setupNavActive", () => {
  it("Overview only on the exact Setup path", () => {
    expect(setupNavActive("/inbox/setup")).toBe("overview");
    expect(setupNavActive("/inbox/setup/")).toBe("overview");
  });
  it("a section stays active with query, hash and deeper paths", () => {
    expect(setupNavActive("/inbox/setup/skills?skill=abc")).toBe("skills");
    expect(setupNavActive("/inbox/setup/install#forms")).toBe("install");
    expect(setupNavActive("/inbox/setup/knowledge/anything")).toBe("knowledge");
    expect(setupNavActive("/inbox/setup/design")).toBe("design");
  });
  it("an unknown sub-path falls back to Overview rather than nothing", () => {
    expect(setupNavActive("/inbox/setup/nope")).toBe("overview");
  });
});
