import { describe, expect, it } from "vitest";

import { gaProvisionSteps, siteHost } from "./ga-provision-steps";

// 2026-12-07: a new workspace got two GA4 properties (create + upload +
// Analytics tab raced) and the loser was trashed, emailing the GA account.
// The decision of what to create is pure; the lock lives in ga-provision.ts.

describe("gaProvisionSteps", () => {
  it("a project with a property and a stream needs nothing", () => {
    expect(
      gaProvisionSteps({ gaPropertyId: "1", gaMeasurementId: "G-1", websiteUrl: "https://a.com" })
    ).toEqual({ createProperty: false, createStream: false });
  });

  it("a new project with no URL gets a property but no stream", () => {
    expect(gaProvisionSteps({ gaPropertyId: null, gaMeasurementId: null, websiteUrl: null })).toEqual({
      createProperty: true,
      createStream: false,
    });
  });

  it("a property with a URL and no stream gets a stream only", () => {
    expect(
      gaProvisionSteps({ gaPropertyId: "1", gaMeasurementId: null, websiteUrl: "https://www.a.com" })
    ).toEqual({ createProperty: false, createStream: true });
  });

  it("an unparseable URL never creates a stream", () => {
    expect(gaProvisionSteps({ gaPropertyId: "1", gaMeasurementId: null, websiteUrl: "not a url" }).createStream).toBe(false);
    expect(siteHost("https://www.jax.com/x")).toBe("jax.com");
  });
});
