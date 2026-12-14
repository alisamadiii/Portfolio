import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { GOOGLE_SITE, compareSite, compareValue, listingMatches, listingSite, scoreTone, wordDiff } from "./compare";
import { emptyGbpSnapshot, googleStepStates } from "./rules";
import { RANKING_SECTIONS, RANKING_STEPS, rankingPeriod } from "./steps";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

describe("steps (2026-12-13)", () => {
  it("match the handoff's steps.json: 6 sections, 29 steps, same ids and sources", () => {
    const json = JSON.parse(readFileSync(path.join(root, "client-hub-design/ranking-handoff/data/steps.json"), "utf8")) as {
      sections: { id: string; steps: { id: string; source: string }[] }[];
    };
    expect(RANKING_SECTIONS.map((s) => s.id)).toEqual(json.sections.map((s) => s.id));
    expect(RANKING_STEPS.map((s) => `${s.id}:${s.source}`)).toEqual(
      json.sections.flatMap((s) => s.steps.map((x) => `${x.id}:${x.source}`))
    );
    expect(RANKING_STEPS).toHaveLength(29);
  });
  it("has 13 Google steps", () => {
    expect(RANKING_STEPS.filter((s) => s.source === "google").map((s) => s.id)).toEqual(
      ["g1", "g2", "g3", "g4", "g5", "g6", "g7", "g8", "r3", "r4", "m1", "m2", "m3"]
    );
  });
  it("step ids are unique", () => {
    expect(new Set(RANKING_STEPS.map((s) => s.id)).size).toBe(RANKING_STEPS.length);
  });
  it("monthly steps are stored per month, the rest once", () => {
    const now = new Date("2026-12-13T10:00:00Z");
    expect(rankingPeriod("m4", now)).toBe("2026-12");
    expect(rankingPeriod("w1", now)).toBe("");
  });
});

describe("compareValue", () => {
  it("phone: same digits are same, other digits are wrong", () => {
    expect(compareValue("phone", "(904) 274-2126", "+1 904-274-2126")).toBe("same");
    expect(compareValue("phone", "(904) 274-2126", "(971) 382-8969")).toBe("wrong");
  });
  it("website: another site is wrong, the same site written differently stays different", () => {
    expect(compareValue("website", "alisamadii.com", "alisamadii.com/")).toBe("same");
    expect(compareValue("website", "alisamadii.com", "http://www.alisamadii.com")).toBe("different");
    expect(compareValue("website", "alisamadii.com", "other.com")).toBe("wrong");
  });
  it("text: case and spaces don't matter", () => {
    expect(compareValue("name", "Ali Samadi Agency", "  ali samadi   agency ")).toBe("same");
    expect(compareValue("category", "Website designer", "Web Development")).toBe("different");
  });
  it("missing / na", () => {
    expect(compareValue("hours", "Mon–Fri", "")).toBe("missing");
    expect(compareValue("hours", "Mon–Fri", "x", false)).toBe("na");
    expect(compareValue("hours", "", "x")).toBe("na");
  });
  it("logo holds the agency's call", () => {
    expect(compareValue("logo", "yes", "same")).toBe("same");
    expect(compareValue("logo", "yes", "different")).toBe("different");
    expect(compareValue("logo", "yes", "")).toBe("missing");
  });
});

describe("compareSite", () => {
  const master = { name: "Ali Samadi Agency", phone: "(904) 274-2126", website: "alisamadii.com", hours: "Mon–Fri, 9 AM–6 PM" };
  it("scores same / counted and counts fixes; unsupported fields don't count", () => {
    const clutch = listingSite("clutch");
    const r = compareSite(clutch, master, { name: "Ali Samadi Agency", phone: "(971) 382-8969", website: "alisamadii.com", hours: "x" });
    expect(r.states.hours).toBe("na");
    expect(r.counted).toBe(3);
    expect(r.same).toBe(2);
    expect(r.toFix).toBe(1);
    expect(r.score).toBeCloseTo(2 / 3);
  });
  it("Google has no short bio or logo field", () => {
    expect(GOOGLE_SITE.fields).not.toContain("shortBio");
    expect(GOOGLE_SITE.fields).not.toContain("logo");
  });
  it("score tones: 100% good, >= 70% warn, else bad", () => {
    expect(scoreTone(1)).toBe("good");
    expect(scoreTone(0.7)).toBe("warn");
    expect(scoreTone(0.5)).toBe("bad");
  });
  it("a listing matches when name and phone are the same", () => {
    expect(listingMatches(master, { name: "ali samadi agency", phone: "904.274.2126" })).toBe(true);
    expect(listingMatches(master, { name: "Ali Samadi Agency", phone: "(971) 382-8969" })).toBe(false);
    expect(listingMatches(master, {})).toBe(false);
  });
  it("an unknown site id falls back to Other site", () => {
    expect(listingSite("nope").id).toBe("other");
  });
});

describe("wordDiff", () => {
  it("marks words only on one side and merges consecutive changes", () => {
    const d = wordDiff(
      "Custom websites for Jacksonville local businesses, built and cared for by a local developer.",
      "Websites for local businesses in Jacksonville, built by a local developer."
    );
    const changedMaster = d.master.filter((p) => p.changed).map((p) => p.text);
    const changedSite = d.site.filter((p) => p.changed).map((p) => p.text);
    expect(changedMaster).toContain("Custom");
    expect(changedMaster).toContain("and cared for");
    expect(changedSite.join(" ")).toContain("in Jacksonville,");
    expect(d.master.map((p) => p.text).join("")).toBe(
      "Custom websites for Jacksonville local businesses, built and cared for by a local developer."
    );
  });
  it("is case-insensitive", () => {
    expect(wordDiff("Hello World", "hello world").master.every((p) => !p.changed)).toBe(true);
  });
});

describe("Google step rules (SPEC-google-sync)", () => {
  const month = "2026-12";
  const snap = {
    ...emptyGbpSnapshot(month),
    title: "Ali Samadi Agency",
    verified: true,
    primaryCategory: "Website designer",
    hasStorefront: false,
    serviceArea: ["Jacksonville", "Orange Park"],
    servicesTotal: 3,
    servicesWithDescription: 1,
    hasRegularHours: true,
    websiteUri: "https://alisamadii.com",
    mediaTotal: 4,
    mediaThisMonth: 1,
    postsThisMonth: 2,
    reviews: { total: 9, rating: 4.9, waiting: 3, waitingOver2Days: 1, waitingThisMonth: 3 },
  };
  const states = googleStepStates(snap, { name: "ali samadi agency" }, month);
  it("profile steps", () => {
    expect(states.g1!.state).toBe("done");
    expect(states.g2!.state).toBe("done");
    expect(states.g3!.state).toBe("done");
    expect(states.g4!.state).toBe("done");
    expect(states.g5!.state).toBe("done");
    expect(states.g6!.state).toBe("done");
    expect(states.g7).toEqual({ state: "todo", note: "4 of 10 photos on Google." });
    expect(states.g8!.state).toBe("done");
  });
  it("reviews and monthly steps", () => {
    expect(states.r3!.state).toBe("todo");
    expect(states.r4).toEqual({ state: "todo", note: "9 of 25 so far." });
    expect(states.m1).toEqual({ state: "todo", note: "2 of 4 posts this month." });
    expect(states.m2).toEqual({ state: "todo", note: "1 of 5 this month." });
    expect(states.m3).toEqual({ state: "todo", note: "3 waiting." });
  });
  it("a name that differs from Business info is not done", () => {
    expect(googleStepStates(snap, { name: "Ali Samadi LLC" }, month).g3!.state).toBe("todo");
  });
  it("a storefront business passes g4 with its address shown", () => {
    expect(googleStepStates({ ...snap, hasStorefront: true, serviceArea: [] }, { name: null }, month).g4!.state).toBe("done");
  });
  it("monthly counts from another month are unknown", () => {
    const old = googleStepStates({ ...snap, month: "2026-11" }, { name: "x" }, month);
    expect(old.m1!.state).toBe("unknown");
    expect(old.m3!.state).toBe("unknown");
  });
  it("a failed call leaves its steps unknown", () => {
    const empty = googleStepStates(emptyGbpSnapshot(month), { name: "x" }, month);
    expect(Object.values(empty).every((s) => s.state === "unknown")).toBe(true);
  });
});
