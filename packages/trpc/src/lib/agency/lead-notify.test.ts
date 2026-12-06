import { describe, expect, it } from "vitest";

import { leadEmailLines, leadEmailSubject } from "./lead-notify";

const base = { name: null, email: null, phone: null, message: null, fields: null, source: "chat" as const, channel: null };

describe("leadEmailLines", () => {
  it("lists only the fields the visitor gave, then the source and the chat link", () => {
    const lines = leadEmailLines(
      { ...base, name: "Maria Gonzalez", phone: "(904) 555-0182", message: "Brake quote (quote)" },
      { conversationUrl: "https://app.alisamadii.com/p/p1/ai-chat?tab=conversations&c=c1" }
    );
    expect(lines).toEqual([
      ["Name", "Maria Gonzalez"],
      ["Phone", "(904) 555-0182"],
      ["Message", "Brake quote (quote)"],
      ["Source", "Direct via AI chat"],
      ["Conversation", "https://app.alisamadii.com/p/p1/ai-chat?tab=conversations&c=c1"],
    ]);
  });
  it("keeps extra form fields and labels a form lead by its channel", () => {
    const lines = leadEmailLines({ ...base, source: "form", channel: "google_ads", email: "a@b.co", fields: { service: "Brakes", "": "" } });
    expect(lines).toEqual([
      ["Email", "a@b.co"],
      ["service", "Brakes"],
      ["Source", "Google Ads"],
    ]);
  });
  it("never contains an em dash", () => {
    for (const [, v] of leadEmailLines({ ...base, name: "x" })) expect(v).not.toContain("—");
  });
});

describe("leadEmailSubject", () => {
  it("falls back name → email → phone → site", () => {
    expect(leadEmailSubject({ name: "Maria", email: null, phone: null }, "site")).toBe("New lead from Maria");
    expect(leadEmailSubject({ name: " ", email: "a@b.co", phone: null }, "site")).toBe("New lead from a@b.co");
    expect(leadEmailSubject({ name: null, email: null, phone: "904" }, "site")).toBe("New lead from 904");
    expect(leadEmailSubject({ name: null, email: null, phone: null }, "jax.com")).toBe("New lead from jax.com");
  });
});
