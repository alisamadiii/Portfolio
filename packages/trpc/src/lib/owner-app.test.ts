import { describe, expect, it } from "vitest";

import { hostOf, safeTimeZone, shortName, startOfDayIn } from "./owner-app-shared";

describe("owner app: startOfDayIn", () => {
  it("returns local midnight for a US zone (EST, winter)", () => {
    const now = new Date("2026-12-12T15:30:00Z"); // 10:30 in New York
    expect(startOfDayIn("America/New_York", now).toISOString()).toBe("2026-12-12T05:00:00.000Z");
  });
  it("handles daylight time", () => {
    const now = new Date("2026-07-04T03:00:00Z"); // 23:00 July 3 in New York
    expect(startOfDayIn("America/New_York", now).toISOString()).toBe("2026-07-03T04:00:00.000Z");
  });
  it("works east of UTC", () => {
    const now = new Date("2026-12-12T01:00:00Z"); // 04:30 Dec 12 in Tehran (+03:30)
    expect(startOfDayIn("Asia/Tehran", now).toISOString()).toBe("2026-12-11T20:30:00.000Z");
  });
  it("falls back to New York on a bogus zone", () => {
    expect(safeTimeZone("Mars/Olympus")).toBe("America/New_York");
    expect(safeTimeZone(undefined)).toBe("America/New_York");
    expect(safeTimeZone("Europe/Paris")).toBe("Europe/Paris");
  });
});

describe("owner app: shortName", () => {
  it("keeps short names and trims long ones at a word", () => {
    expect(shortName("Jax Auto Lab")).toBe("Jax Auto Lab");
    expect(shortName("Jax Auto Lab & Repair Shop")).toBe("Jax Auto Lab &");
    expect(shortName("  Supercalifragilisticexpialidocious Salon ")).toBe("Supercalifragi");
    expect(shortName(null)).toBe("Business");
  });
});

describe("owner app: hostOf", () => {
  it("extracts bare hosts", () => {
    expect(hostOf("https://www.jaxautorepairlab.com/")).toBe("jaxautorepairlab.com");
    expect(hostOf("acme.com/path")).toBe("acme.com");
    expect(hostOf("")).toBeNull();
    expect(hostOf("not a url")).toBeNull();
  });
});
