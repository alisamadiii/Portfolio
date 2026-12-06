import { describe, expect, it } from "vitest";

import { extractPage, isDisallowed, linksFrom, parseSitemap, rankPages, robotsDisallows } from "./crawl";

const HTML = `<!doctype html><html><head><title>Brake Repair · Harbor Auto</title></head>
<body>
<nav><a href="/">Home</a><a href="/services">Services</a></nav>
<header><h1>Brake repair in Jacksonville</h1></header>
<main>
  <h2>What we do</h2>
  <p>Pads, rotors and calipers. Most jobs take about 45 minutes.</p>
  <p>Call <a href="tel:9045550182">(904) 555-0182</a> to book.</p>
  <script>window.track("x")</script>
  <form><input name="q"><button>Search</button></form>
  <img src="/brakes.jpg" alt="brakes">
  <a href="/services/oil-change">Oil change</a>
  <a href="https://other.com/page">External</a>
  <a href="/menu.pdf">Menu</a>
</main>
<footer>© Harbor Auto · <a href="/privacy">Privacy</a></footer>
</body></html>`;

describe("extractPage", () => {
  const page = extractPage(HTML, "https://harborauto.com/services/brakes");
  it("keeps the title, headings and body text", () => {
    expect(page.title).toBe("Brake Repair · Harbor Auto");
    expect(page.path).toBe("/services/brakes");
    expect(page.text).toContain("What we do");
    expect(page.text).toContain("45 minutes");
    expect(page.text).toContain("(904) 555-0182");
  });
  it("drops nav, footer, scripts, forms and images", () => {
    expect(page.text).not.toContain("window.track");
    expect(page.text).not.toContain("Privacy");
    expect(page.text).not.toContain("Search");
    expect(page.text).not.toMatch(/Home\s+Services/);
  });
  it("decodes entities in the title", () => {
    expect(extractPage("<title>Jax Auto Lab &amp; Repair Shop</title><p>enough body text to count as a page here</p>", "https://x.com/").title).toBe("Jax Auto Lab & Repair Shop");
  });
  it("falls back to the h1, then the path, for a title", () => {
    expect(extractPage("<h1>Only H1</h1><p>text text text text text text text</p>", "https://x.com/about").title).toBe("Only H1");
    expect(extractPage("<p>no title at all here but enough text</p>", "https://x.com/about").title).toBe("/about");
  });
});

describe("linksFrom", () => {
  it("keeps same-host page links only", () => {
    const links = linksFrom(HTML, new URL("https://harborauto.com/"));
    expect(links).toContain("https://harborauto.com/services/oil-change");
    expect(links).toContain("https://harborauto.com/services");
    expect(links.some((l) => l.includes("other.com"))).toBe(false);
    expect(links.some((l) => l.endsWith(".pdf"))).toBe(false);
    expect(links.some((l) => l.startsWith("tel:"))).toBe(false);
  });
});

describe("parseSitemap", () => {
  it("reads a urlset", () => {
    const r = parseSitemap(`<?xml version="1.0"?><urlset><url><loc>https://a.com/</loc></url><url><loc> https://a.com/b </loc></url></urlset>`);
    expect(r.pages).toEqual(["https://a.com/", "https://a.com/b"]);
    expect(r.sitemaps).toEqual([]);
  });
  it("reads a sitemap index", () => {
    const r = parseSitemap(`<sitemapindex><sitemap><loc>https://a.com/s1.xml</loc></sitemap></sitemapindex>`);
    expect(r.sitemaps).toEqual(["https://a.com/s1.xml"]);
    expect(r.pages).toEqual([]);
  });
  it("returns nothing for junk", () => {
    expect(parseSitemap("<html>404</html>")).toEqual({ pages: [], sitemaps: [] });
  });
});

describe("robots", () => {
  const robots = `User-agent: Googlebot\nDisallow: /g-only\n\nUser-agent: *\nDisallow: /admin\nDisallow: /cart # comment\nAllow: /\n`;
  it("collects Disallow lines for *", () => {
    expect(robotsDisallows(robots)).toEqual(["/admin", "/cart"]);
  });
  it("applies prefixes", () => {
    const d = robotsDisallows(robots);
    expect(isDisallowed("/admin/login", d)).toBe(true);
    expect(isDisallowed("/cart", d)).toBe(true);
    expect(isDisallowed("/services", d)).toBe(false);
    expect(isDisallowed("/g-only", d)).toBe(false);
  });
});

describe("rankPages", () => {
  it("puts home, services, contact first and blog last", () => {
    const ranked = rankPages([{ path: "/blog/post" }, { path: "/about" }, { path: "/services/brakes" }, { path: "/" }, { path: "/team" }]).map((p) => p.path);
    expect(ranked).toEqual(["/", "/services/brakes", "/about", "/team", "/blog/post"]);
  });
});
