import { describe, expect, it } from "vitest";

import { tokenize, topPhrases, topWords } from "./keywords";

describe("keywords", () => {
  it("tokenizes and drops punctuation/numbers", () => {
    expect(tokenize("Dr. Shah's team, 10/10!")).toEqual(["dr", "shah's", "team"]);
  });
  it("counts non-filler words", () => {
    const f = topWords(["The staff was friendly", "Friendly staff and clean office"]);
    expect(f.slice(0, 2)).toEqual([
      { term: "friendly", count: 2 },
      { term: "staff", count: 2 },
    ]);
    expect(f.find((x) => x.term === "the")).toBeUndefined();
  });
  it("phrases need two hits", () => {
    expect(topPhrases(["front desk was great", "the front desk staff"])).toEqual([{ term: "front desk", count: 2 }]);
  });
});
