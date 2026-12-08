import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { cidFromFeatureId, parsePlacePayload } from "./place";

const dir = path.join(__dirname, "__fixtures__");
const load = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")).payload as string;

describe("parsePlacePayload: 904 Dental Care (values from GMB Everywhere's basic audit)", () => {
  const p = parsePlacePayload(load("ref-904-1.place.txt"))!;
  it("core profile", () => {
    expect(p.name).toBe("904 Dental Care");
    expect(p.address).toBe("8206 Philips Hwy Ste 21, Jacksonville, FL 32256");
    expect(p.website).toBe("https://www.904dentalcare.com/");
    expect(p.phoneE164).toBe("+19044251212");
    expect(p.phone).toBe("(904) 425-1212");
    expect(p.claimed).toBe(true);
    expect(p.lat).toBeCloseTo(30.2198944, 6);
    expect(p.lng).toBeCloseTo(-81.5859616, 6);
    expect(p.rating).toBe(4.9);
    expect(p.reviewCount).toBeGreaterThanOrEqual(755);
  });
  it("ids", () => {
    expect(p.placeId).toBe("ChIJyQ_ylZXL5YgRtnExt15btJ8");
    expect(p.kgId).toBe("/g/11jlxqsrwl");
    expect(p.cid).toBe("11507923410196984246");
    expect(p.profileId).toBe("10973448201669013444");
  });
  it("categories in Google's order, primary first", () => {
    expect(p.categories).toEqual([
      "Dentist",
      "Cosmetic dentist",
      "Dental clinic",
      "Dental hygienist",
      "Dental implants provider",
      "Denture care center",
      "Emergency dental service",
      "Oral and maxillofacial surgeon",
      "Orthodontist",
      "Teeth whitening service",
    ]);
  });
  it("hours", () => {
    expect(p.hours).toEqual([
      { day: "Monday", text: "8 AM–4 PM" },
      { day: "Tuesday", text: "9 AM–6 PM" },
      { day: "Wednesday", text: "8 AM–4 PM" },
      { day: "Thursday", text: "9 AM–6 PM" },
      { day: "Friday", text: "8 AM–4 PM" },
      { day: "Saturday", text: "Closed" },
      { day: "Sunday", text: "Closed" },
    ]);
  });
  it("attributes", () => {
    expect(p.attributes).toContainEqual({
      id: "accessibility",
      label: "Accessibility",
      items: ["Wheelchair accessible entrance", "Wheelchair accessible parking lot", "Wheelchair accessible restroom"],
    });
  });
});

describe("parsePlacePayload: every fixture", () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".place.txt"));
  it.each(files)("%s parses name, categories and ids", (f) => {
    const p = parsePlacePayload(load(f));
    expect(p).not.toBeNull();
    expect(p!.name.length).toBeGreaterThan(0);
    expect(p!.categories.length).toBeGreaterThan(0);
    expect(p!.placeId).toMatch(/^ChIJ/);
    expect(p!.cid).toMatch(/^\d+$/);
    expect(p!.lat).not.toBeNull();
  });
  it("unclaimed listings (no profile id) are flagged", () => {
    expect(parsePlacePayload(load("dentist-jax-5.place.txt"))!.claimed).toBe(false);
    expect(parsePlacePayload(load("roofer-3.place.txt"))!.claimed).toBe(false);
  });
  it("hotels have no weekly hours", () => {
    expect(parsePlacePayload(load("hotel-1.place.txt"))!.hours).toBeNull();
  });
});

describe("cidFromFeatureId", () => {
  it("converts the hex half to decimal", () => {
    expect(cidFromFeatureId("0x88e5cb9595f20fc9:0x9fb45b5eb73171b6")).toBe("11507923410196984246");
  });
  it("rejects junk", () => {
    expect(cidFromFeatureId(null)).toBeNull();
    expect(cidFromFeatureId("abc")).toBeNull();
  });
});

describe("parsePlacePayload: bad input", () => {
  it("returns null", () => {
    expect(parsePlacePayload("")).toBeNull();
    expect(parsePlacePayload(")]}'\n[]")).toBeNull();
  });
});

describe("services (p[125], signed-in payloads only)", () => {
  // Shape copied from a signed-in payload: sections[], owner list has [4] === 4.
  const payload = (p125: unknown) => {
    const p: unknown[] = [];
    p[11] = "Biz";
    p[13] = ["Dentist"];
    p[125] = p125;
    return ")]}'\n" + JSON.stringify([null, null, null, null, null, null, p]);
  };
  it("reads the owner's list grouped by category", () => {
    const owner = [null, [[["Orthodontist"], [[[["Affordable Braces"]], [["Clear Braces"]]]]], [["Dentist"], [[[["Cleaning"]]]]]], null, null, 4];
    const partner = [null, [[["Booking"], [[[["Partner thing"]]]]]], null, null, 5];
    expect(parsePlacePayload(payload([[partner, owner]]))!.services).toEqual([
      { category: "Orthodontist", services: ["Affordable Braces", "Clear Braces"] },
      { category: "Dentist", services: ["Cleaning"] },
    ]);
  });
  it("empty when missing (signed-out payloads)", () => {
    expect(parsePlacePayload(load("ref-904-1.place.txt"))!.services).toEqual([]);
  });
});
