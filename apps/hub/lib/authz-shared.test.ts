import { describe, expect, it } from "vitest";

import { canPublishRole, roleAtLeast } from "./authz-shared";

// Publishing is full-access only; the chat panel uses this to decide whether
// the AI's publish request may run (2026-12-05).
describe("canPublishRole", () => {
  it("full access and the owner (no role) can publish", () => {
    expect(canPublishRole("full-access")).toBe(true);
    expect(canPublishRole(null)).toBe(true);
    expect(canPublishRole(undefined)).toBe(true);
  });

  it("content editors and view-only members cannot", () => {
    expect(canPublishRole("content-editor")).toBe(false);
    expect(canPublishRole("view-only")).toBe(false);
  });

  it("content editors can still edit", () => {
    expect(roleAtLeast("content-editor", "content-editor")).toBe(true);
    expect(roleAtLeast("view-only", "content-editor")).toBe(false);
  });
});
