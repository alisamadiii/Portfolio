import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { parsePlacePayload } from "./google/place";
import { buildLinkGroups, domainOf } from "./links";

const payload = JSON.parse(
  fs.readFileSync(path.join(__dirname, "google/__fixtures__/ref-904-1.place.txt"), "utf8")
).payload;
const place = parsePlacePayload(payload)!;
const links = Object.fromEntries(buildLinkGroups(place).flatMap((g) => g.links).map((l) => [l.id, l.href]));

describe("buildLinkGroups (matches GMB Everywhere's basic audit for 904 Dental Care)", () => {
  it("google links", () => {
    expect(links.reviews).toBe("https://search.google.com/local/reviews?placeid=ChIJyQ_ylZXL5YgRtnExt15btJ8");
    expect(links["review-request"]).toBe("https://search.google.com/local/writereview?placeid=ChIJyQ_ylZXL5YgRtnExt15btJ8");
    expect(links.kp).toBe("https://www.google.com/search?kgmid=/g/11jlxqsrwl");
    expect(links.posts).toBe("https://www.google.com/search?kgmid=/g/11jlxqsrwl&uact=5#lpstate=pid:-1");
    expect(links.qa).toBe("https://www.google.com/search?kgmid=/g/11jlxqsrwl&uact=5#lpqa=d,2");
    expect(links["same-domain"]).toBe("https://www.google.com/search?q=%22904dentalcare.com%22&tbm=lcl");
    expect(links["by-place-id"]).toBe("https://www.google.com/maps/place/?q=place_id:ChIJyQ_ylZXL5YgRtnExt15btJ8");
    expect(links["by-cid"]).toBe("https://www.google.com/maps?cid=11507923410196984246");
  });
  it("external links", () => {
    expect(links["google-ads"]).toBe("https://adstransparency.google.com/?region=anywhere&domain=904dentalcare.com");
    expect(links["indexed-week"]).toBe("https://www.google.com/search?q=site%3A904dentalcare.com&as_qdr=w");
    expect(links.robots).toBe("https://904dentalcare.com/robots.txt");
    expect(links.builtwith).toBe("https://builtwith.com/904dentalcare.com");
  });
  it("no website = website links are null, not broken", () => {
    const none = buildLinkGroups({ ...place, website: null }).flatMap((g) => g.links);
    expect(none.find((l) => l.id === "robots")!.href).toBeNull();
    expect(none.find((l) => l.id === "reviews")!.href).not.toBeNull();
  });
});

describe("domainOf", () => {
  it("strips www and path", () => expect(domainOf("https://www.a.com/x?y")).toBe("a.com"));
  it("null on junk", () => expect(domainOf("not a url")).toBeNull());
});
