import { describe, expect, it } from "vitest";

import { mapFeedRow, matchesFilters, parseFeed, pick, toCents, toTsQuery } from "./catalog";
import { csvToLines, parseCsv } from "./files";

describe("feed mapping", () => {
  const row = {
    id: "civic-2021",
    name: "2021 Honda Civic EX",
    price: 19900,
    currency: "usd",
    image: "/img/civic.jpg",
    url: "/inventory/civic-2021",
    details: "2021 · 34k mi",
    available: true,
    attrs: { make: "Honda", model: "Civic", year: 2021, body: "Sedan" },
  };
  it("maps the default shape, resolving relative URLs against the feed", () => {
    const { product, problems } = mapFeedRow(row, {}, 0, "https://site.com/products.json");
    expect(problems).toEqual([]);
    expect(product).toMatchObject({
      externalId: "civic-2021",
      name: "2021 Honda Civic EX",
      priceCents: 1990000,
      currency: "USD",
      imageUrl: "https://site.com/img/civic.jpg",
      url: "https://site.com/inventory/civic-2021",
      available: true,
    });
    expect(product?.attrs).toEqual({ make: "Honda", model: "Civic", year: 2021, body: "Sedan" });
  });
  it("uses a field map for other names and keeps only chosen filters", () => {
    const r = { sku: "x1", title: "Thing", amount: "$12.50", link: "https://s.com/p/x1", photos: ["https://s.com/a.jpg"], color: "red", size: "L" };
    const { product } = mapFeedRow(r, { id: "sku", name: "title", price: "amount", url: "link", image: "photos[0]", filters: ["color"] }, 0);
    expect(product).toMatchObject({ externalId: "x1", name: "Thing", priceCents: 1250, imageUrl: "https://s.com/a.jpg", url: "https://s.com/p/x1" });
    expect(product?.attrs).toEqual({ color: "red" });
  });
  it("names problems and drops rows without a name", () => {
    const { product, problems } = mapFeedRow({ price: 5 }, {}, 3);
    expect(product).toBeNull();
    expect(problems[0]).toContain("Row 4: no name");
  });
  it("treats sold / false / 0 as unavailable", () => {
    for (const v of ["sold", "false", 0, false, "no"]) {
      expect(mapFeedRow({ name: "a", url: "https://a.com/x", available: v }, {}, 0).product?.available).toBe(false);
    }
    expect(mapFeedRow({ name: "a", url: "https://a.com/x" }, {}, 0).product?.available).toBe(true);
  });
  it("pick walks dotted and indexed paths", () => {
    expect(pick({ a: { b: [{ c: 1 }] } }, "a.b[0].c")).toBe(1);
    expect(pick({ a: 1 }, "a.b")).toBeUndefined();
    expect(pick(null, "a")).toBeUndefined();
  });
  it("toCents handles strings with symbols", () => {
    expect(toCents("$1,299.99")).toBe(129999);
    expect(toCents(19.9)).toBe(1990);
    expect(toCents("")).toBeNull();
    expect(toCents("n/a")).toBeNull();
  });
});

describe("parseFeed", () => {
  it("reads JSON arrays and wrapped objects", () => {
    expect(parseFeed('[{"name":"a"}]', "application/json").rows).toHaveLength(1);
    expect(parseFeed('{"products":[{"name":"a"},{"name":"b"}]}', "application/json").rows).toHaveLength(2);
    expect(() => parseFeed('{"nope":1}', "application/json")).toThrow(/JSON array/);
  });
  it("reads CSV with a header", () => {
    const r = parseFeed('name,price,url\n"Glazed, dozen",12.00,https://s.com/g\nMaple,2.5,https://s.com/m\n', "text/csv");
    expect(r.format).toBe("csv");
    expect(r.rows).toEqual([
      { name: "Glazed, dozen", price: "12.00", url: "https://s.com/g" },
      { name: "Maple", price: "2.5", url: "https://s.com/m" },
    ]);
  });
});

describe("csv helpers", () => {
  it("parses quotes, escaped quotes and CRLF", () => {
    expect(parseCsv('a,"b ""q"" c",d\r\n1,2,3')).toEqual([["a", 'b "q" c', "d"], ["1", "2", "3"]]);
  });
  it("turns rows into labelled lines", () => {
    expect(csvToLines("item,price\nDonut,1.75\nCoffee,")).toBe("item: Donut · price: 1.75\nitem: Coffee");
  });
});

describe("search helpers", () => {
  it("builds prefix tsqueries and ignores one-letter words", () => {
    expect(toTsQuery("Glazed donuts!")).toBe("glazed:* | donuts:*");
    expect(toTsQuery("a")).toBeNull();
    expect(toTsQuery("2021 honda civic")).toBe("2021:* | honda:* | civic:*");
  });
  it("matchesFilters compares case-insensitively and by type", () => {
    const attrs = { make: "Honda", year: 2021, used: true };
    expect(matchesFilters(attrs, { make: "honda" })).toBe(true);
    expect(matchesFilters(attrs, { year: 2021 })).toBe(true);
    expect(matchesFilters(attrs, { year: 2020 })).toBe(false);
    expect(matchesFilters(attrs, { body: "SUV" })).toBe(false);
    expect(matchesFilters(attrs, undefined)).toBe(true);
  });
});
