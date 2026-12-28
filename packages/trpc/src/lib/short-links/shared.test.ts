import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  RESERVED_SHORT_SLUGS,
  deviceOf,
  isBotRequest,
  isConfirmableTarget,
  isShortSlug,
  randomShortSlug,
  shortSlug,
  withOpenParam,
  withUtm,
} from "./shared";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const site = path.join(root, "apps/alisamadii-astro-project");

describe("shortSlug", () => {
  it("turns a business name into a link name", () => {
    expect(shortSlug("Bunny's Donut Shop")).toBe("bunnys-donut-shop");
    expect(shortSlug("Jax Auto Lab & Repair")).toBe("jax-auto-lab-and-repair");
    expect(shortSlug("!!!")).toBe("");
  });

  it("validates typed names", () => {
    expect(isShortSlug("bunnys-donuts")).toBe(true);
    expect(isShortSlug("a")).toBe(false);
    expect(isShortSlug("Bunnys")).toBe(false);
    expect(isShortSlug("bunnys--donuts")).toBe(false);
    expect(isShortSlug("-bunnys")).toBe(false);
    expect(isShortSlug("og.jpg")).toBe(false);
  });

  it("makes random names without look-alike characters", () => {
    for (let i = 0; i < 50; i++) {
      const slug = randomShortSlug();
      expect(slug).toMatch(/^[a-km-np-z2-9]{6}$/);
      expect(isShortSlug(slug)).toBe(true);
    }
  });
});

describe("withUtm", () => {
  const utm = { utmSource: "instagram", utmMedium: "social", utmCampaign: "launch" };

  it("adds the link's utm params", () => {
    expect(withUtm("https://example.com/menu", utm)).toBe(
      "https://example.com/menu?utm_source=instagram&utm_medium=social&utm_campaign=launch"
    );
  });

  it("keeps params the target already sets", () => {
    const out = new URL(withUtm("https://example.com/?utm_source=google&x=1", utm));
    expect(out.searchParams.get("utm_source")).toBe("google");
    expect(out.searchParams.get("utm_medium")).toBe("social");
    expect(out.searchParams.get("x")).toBe("1");
  });

  it("leaves the target untouched without utm", () => {
    expect(withUtm("https://example.com/a#b", {})).toBe("https://example.com/a#b");
  });
});

describe("isBotRequest", () => {
  it("treats link previews and scanners as bots", () => {
    for (const ua of [
      "facebookexternalhit/1.1 Facebot Twitterbot/1.0", // iMessage preview
      "WhatsApp/2.23.20.0",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "TelegramBot (like TwitterBot)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "curl/8.4.0",
      "",
    ]) {
      expect(isBotRequest(ua)).toBe(true);
    }
    expect(isBotRequest("Mozilla/5.0 (iPhone)", "HEAD")).toBe(true);
  });

  it("counts real browsers", () => {
    for (const ua of [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    ]) {
      expect(isBotRequest(ua)).toBe(false);
    }
  });

  it("tells devices apart", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)")).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131")).toBe("desktop");
  });
});

/** First URL segments the agency site serves itself: page files and folders, minus [params]. */
function siteSegments(): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.join(site, "src/pages"), { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith("[") || name.startsWith("_")) continue;
    if (entry.isDirectory()) out.push(name);
    else if (name.endsWith(".astro")) out.push(name.replace(/\.astro$/, ""));
    // .ts endpoints (llms.txt, robots.txt, sitemap.xml) have dots: never a valid slug
  }
  for (const entry of readdirSync(path.join(site, "public"), { withFileTypes: true })) {
    if (entry.isDirectory()) out.push(entry.name);
  }
  return out;
}

describe("RESERVED_SHORT_SLUGS", () => {
  it("covers every top-level page and public folder, so a link can never hide a page", () => {
    const missing = [...new Set(siteSegments())].filter((s) => !RESERVED_SHORT_SLUGS.has(s));
    expect(missing).toEqual([]);
  });

  it("covers every redirect source in the site's astro.config", () => {
    const config = readFileSync(path.join(site, "astro.config.mjs"), "utf8");
    const block = config.match(/redirects:\s*\{([\s\S]*?)\n\s*\},/)?.[1] ?? "";
    const sources = [...block.matchAll(/["']\/([a-z0-9-]+)/g)].map((m) => m[1]!);
    expect(sources.length).toBeGreaterThan(0);
    expect([...new Set(sources)].filter((s) => !RESERVED_SHORT_SLUGS.has(s))).toEqual([]);
  });
});

describe("open param", () => {
  it("only agency-site https pages can confirm an open", () => {
    expect(isConfirmableTarget("https://www.alisamadii.com/showcase/minute-movers")).toBe(true);
    expect(isConfirmableTarget("https://alisamadii.com/")).toBe(true);
    expect(isConfirmableTarget("http://www.alisamadii.com/")).toBe(false);
    expect(isConfirmableTarget("https://cal.com/alisamadii")).toBe(false);
    expect(isConfirmableTarget("https://alisamadii.com.evil.test/")).toBe(false);
    expect(isConfirmableTarget("not a url")).toBe(false);
  });

  it("adds sl next to the query and keeps the hash", () => {
    const id = "7e85312a-fb62-4e59-919b-59bd7913569a";
    expect(withOpenParam("https://www.alisamadii.com/work?utm_source=email#top", id)).toBe(
      `https://www.alisamadii.com/work?utm_source=email&sl=${id}#top`
    );
    expect(withOpenParam("https://www.alisamadii.com/?sl=old", id)).toBe(`https://www.alisamadii.com/?sl=${id}`);
  });
});
