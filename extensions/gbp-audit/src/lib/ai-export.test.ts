import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { placeToMarkdown } from "./ai-export";
import { parsePlacePayload } from "./google/place";

const place = parsePlacePayload(
  JSON.parse(fs.readFileSync(path.join(__dirname, "google/__fixtures__/ref-904-1.place.txt"), "utf8")).payload
)!;

describe("placeToMarkdown", () => {
  const md = placeToMarkdown(
    { ...place, services: [{ category: "Orthodontist", services: ["Affordable Braces", "Clear Braces"] }] },
    { capturedAt: Date.UTC(2026, 11, 7) }
  );
  it("has every profile fact, verbatim", () => {
    expect(md).toContain("# 904 Dental Care: Google Business Profile");
    expect(md).toContain("- **Primary category:** Dentist");
    expect(md).toContain("- **Address:** 8206 Philips Hwy Ste 21, Jacksonville, FL 32256");
    expect(md).toContain("- **Phone:** (904) 425-1212 (+19044251212)");
    expect(md).toContain("- Teeth whitening service");
    expect(md).toContain("### Orthodontist\n- Affordable Braces\n- Clear Braces");
    expect(md).toContain("- Monday: 8 AM–4 PM");
    expect(md).toContain("- **Accessibility:** Wheelchair accessible entrance, Wheelchair accessible parking lot, Wheelchair accessible restroom");
    expect(md).toContain("- **CID:** 11507923410196984246");
  });
  it("says 'not listed' instead of inventing", () => {
    const none = placeToMarkdown({ ...place, website: null, services: [], hours: null }, { capturedAt: 0 });
    expect(none).toContain("- **Website:** Not listed on the profile");
    expect(none).toMatch(/## Hours\n- Not listed on the profile/);
  });
});
