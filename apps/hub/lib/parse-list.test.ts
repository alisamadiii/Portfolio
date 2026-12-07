import { describe, expect, it } from "vitest";

import { parseList } from "./parse-list";

// Regression: the skill editor's "Required answers" input parsed on every keystroke,
// so a typed space or trailing comma vanished at once (Ali, 2026-12-06).
describe("parseList", () => {
  it("keeps a trailing space / comma out of the result without blocking typing", () => {
    expect(parseList("name, phone, ")).toEqual(["name", "phone"]);
    expect(parseList("name,phone")).toEqual(["name", "phone"]);
  });
  it("empty input is an empty list; duplicates dropped; capped", () => {
    expect(parseList("")).toEqual([]);
    expect(parseList("a, a, b")).toEqual(["a", "b"]);
    expect(parseList("1,2,3,4,5,6,7", 6)).toHaveLength(6);
  });
});
