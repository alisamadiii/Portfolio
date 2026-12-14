import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  PROJECT_SLUG_MAX,
  RESERVED_SLUGS,
  fallbackProjectSlug,
  isReservedSlug,
  projectSlug,
  slugComesFrom,
} from "./project-slug-shared";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const hubApp = path.join(root, "apps/hub/app");

describe("projectSlug", () => {
  it("lowercases, dashes spaces and drops symbols", () => {
    expect(projectSlug("Bunny's Donut Shop")).toBe("bunnys-donut-shop");
    expect(projectSlug("  Jax Auto Lab & Repair Shop ")).toBe("jax-auto-lab-and-repair-shop");
    expect(projectSlug("Café #1 (Downtown)!")).toBe("cafe-1-downtown");
    expect(projectSlug("A  --  B")).toBe("a-b");
  });

  it("treats names that differ only by symbols as the same name", () => {
    expect(projectSlug("Joe's Pizza")).toBe(projectSlug("Joes Pizza"));
    expect(projectSlug("Joe’s  PIZZA!")).toBe("joes-pizza");
  });

  it("is empty when nothing URL-safe is left", () => {
    expect(projectSlug("")).toBe("");
    expect(projectSlug(null)).toBe("");
    expect(projectSlug("!!! ???")).toBe("");
  });

  it("caps the length without a trailing dash", () => {
    const slug = projectSlug(`${"a".repeat(PROJECT_SLUG_MAX - 1)} bcd`);
    expect(slug.length).toBeLessThanOrEqual(PROJECT_SLUG_MAX);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("slugComesFrom", () => {
  it("accepts the base and its numbered copies only", () => {
    expect(slugComesFrom("website", "website")).toBe(true);
    expect(slugComesFrom("website-3", "website")).toBe(true);
    expect(slugComesFrom("website-design", "website")).toBe(false);
    expect(slugComesFrom("web", "website")).toBe(false);
  });
});

describe("fallbackProjectSlug", () => {
  it("is project-<first 8 of the id> and never reserved", () => {
    const slug = fallbackProjectSlug("0b1c2d3e-aaaa-bbbb-cccc-000000000000");
    expect(slug).toBe("project-0b1c2d3e");
    expect(isReservedSlug(slug)).toBe(false);
  });
});

/** First URL segments of every hub page: route groups "(x)" are flattened, "[x]" and "@x" skipped. */
function topSegments(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (name.startsWith("(")) out.push(...topSegments(path.join(dir, name)));
    else if (name.startsWith("@")) out.push(...topSegments(path.join(dir, name)));
    else if (!name.startsWith("[") && !name.startsWith("_")) out.push(name);
  }
  return out;
}

describe("RESERVED_SLUGS", () => {
  it("covers every top-level hub route, so /<slug> can never shadow a page", () => {
    const missing = [...new Set(topSegments(hubApp))].filter((s) => !RESERVED_SLUGS.has(s));
    expect(missing).toEqual([]);
  });

  it("covers every redirect and rewrite source in the hub's next.config", () => {
    const config = readFileSync(path.join(root, "apps/hub/next.config.mjs"), "utf8");
    const sources = [...config.matchAll(/source:\s*["'`]\/([a-z0-9-]+)/g)].map((m) => m[1]!);
    expect(sources.length).toBeGreaterThan(0);
    expect([...new Set(sources)].filter((s) => !RESERVED_SLUGS.has(s))).toEqual([]);
  });

  it("matches the list the 0107 backfill used", () => {
    const sql = readFileSync(path.join(root, "packages/drizzle/drizzle/0107_project_slug.sql"), "utf8");
    const list = sql.match(/reserved text\[\] := ARRAY\[([\s\S]*?)\];/)?.[1] ?? "";
    const inSql = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
    // DELIBERATE CHANGE (2026-12-13): routes added after 0107 are checked by the migration that reserved them.
    const addedLater = new Set(["ranking"]);
    expect(inSql.sort()).toEqual([...RESERVED_SLUGS].filter((s) => !addedLater.has(s)).sort());
  });

  it("reserves /ranking (2026-12-13, 0110 moves any project already named ranking)", () => {
    expect(RESERVED_SLUGS.has("ranking")).toBe(true);
    const sql = readFileSync(path.join(root, "packages/drizzle/drizzle/0110_ranking.sql"), "utf8");
    expect(sql).toContain("'ranking'");
  });
});
