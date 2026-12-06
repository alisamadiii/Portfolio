import { describe, expect, it } from "vitest";

import { needsReplyFor } from "./needs-reply";

const settings = { notContactedMinutes: 120, flagHandoffs: true };
const now = new Date("2026-12-06T12:00:00Z");
const ago = (mins: number) => new Date(now.getTime() - mins * 60_000);
const lead = (over: Partial<{ source: string; status: string; repliedAt: Date | null; createdAt: Date }> = {}) => ({
  source: "form",
  status: "new",
  repliedAt: null,
  createdAt: ago(180),
  ...over,
});

describe("needsReplyFor", () => {
  it("flags a form lead nobody contacted within the window", () => {
    expect(needsReplyFor({ lead: lead() }, settings, now)).toBe("not_contacted");
    expect(needsReplyFor({ lead: lead({ createdAt: ago(30) }) }, settings, now)).toBeNull();
  });
  it("clears once the team replied, called, texted or moved the stage", () => {
    expect(needsReplyFor({ lead: lead({ repliedAt: ago(10) }) }, settings, now)).toBeNull();
    expect(needsReplyFor({ lead: lead({ status: "contacted" }) }, settings, now)).toBeNull();
  });
  it("never flags chat leads by age (the assistant already answered them)", () => {
    expect(needsReplyFor({ lead: lead({ source: "chat" }) }, settings, now)).toBeNull();
  });
  it("flags a handoff on an open chat, not on a closed or sandbox one", () => {
    const open = { needsReplyAt: ago(5), status: "ai", sandbox: false };
    expect(needsReplyFor({ conversations: [open] }, settings, now)).toBe("handoff");
    expect(needsReplyFor({ conversations: [{ ...open, status: "closed" }] }, settings, now)).toBeNull();
    expect(needsReplyFor({ conversations: [{ ...open, sandbox: true }] }, settings, now)).toBeNull();
    expect(needsReplyFor({ conversations: [{ ...open, needsReplyAt: null }] }, settings, now)).toBeNull();
  });
  it("handoff wins over not_contacted and respects flagHandoffs", () => {
    const open = { needsReplyAt: ago(5), status: "human", sandbox: false };
    expect(needsReplyFor({ lead: lead(), conversations: [open] }, settings, now)).toBe("handoff");
    expect(needsReplyFor({ lead: lead({ source: "chat" }), conversations: [open] }, { ...settings, flagHandoffs: false }, now)).toBeNull();
  });
  it("spam never needs a reply", () => {
    expect(needsReplyFor({ lead: lead({ status: "spam" }), conversations: [{ needsReplyAt: ago(5), status: "ai", sandbox: false }] }, settings, now)).toBeNull();
  });
});
