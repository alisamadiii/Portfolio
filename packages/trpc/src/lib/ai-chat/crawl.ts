import { convert } from "html-to-text";

import { sanitizeText } from "./shared";

// Website learning: sitemap → pages → plain text. Pure functions
// (extractPage, parseSitemap, robotsDisallows, rankPages) have unit tests;
// crawlSite does the fetching. Same host only, robots respected, small caps.

export const CRAWL_MAX_PAGES = 30;
export const CRAWL_PAGE_BYTES = 1_500_000;
export const CRAWL_PAGE_CHARS = 6000;
export const CRAWL_TIMEOUT_MS = 8000;
const UA = "Mozilla/5.0 (compatible; AliSamadiChat/1.0; +https://www.alisamadii.com)";

export type CrawledPage = { url: string; path: string; title: string; text: string };

const normalizeUrl = (href: string, base: URL): URL | null => {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    u.search = "";
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
    return u;
  } catch {
    return null;
  }
};

const sameHost = (a: URL, b: URL) => a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");

const SKIP_EXT = /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|mp3|css|js|xml|json|txt|woff2?)$/i;

/** `<loc>` entries of a urlset or sitemapindex. */
export const parseSitemap = (xml: string): { pages: string[]; sitemaps: string[] } => {
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]!.trim());
  const isIndex = /<sitemapindex/i.test(xml);
  return isIndex ? { pages: [], sitemaps: locs } : { pages: locs, sitemaps: [] };
};

/** Disallow prefixes that apply to everyone (`User-agent: *`). */
export const robotsDisallows = (robots: string): string[] => {
  const out: string[] = [];
  let applies = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = k!.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") applies = value === "*" || /alisamadichat/i.test(value);
    else if (key === "disallow" && applies && value) out.push(value);
  }
  return out;
};

export const isDisallowed = (pathname: string, disallows: string[]) =>
  disallows.some((d) => {
    const prefix = d.replace(/\*.*$/, "");
    return prefix && pathname.startsWith(prefix);
  });

/** Title + readable text of one HTML page: nav, footer, scripts, forms dropped. */
export const extractPage = (html: string, url: string): CrawledPage => {
  const u = new URL(url);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "";
  // convert() decodes entities ("&amp;" → "&") and drops any inline tags.
  const title = sanitizeText(convert(titleTag || h1, { wordwrap: false }), 120) || u.pathname;
  const text = convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "nav", format: "skip" },
      { selector: "header", format: "skip" },
      { selector: "footer", format: "skip" },
      { selector: "script", format: "skip" },
      { selector: "style", format: "skip" },
      { selector: "noscript", format: "skip" },
      { selector: "form", format: "skip" },
      { selector: "iframe", format: "skip" },
      { selector: "svg", format: "skip" },
      { selector: "img", format: "skip" },
      { selector: "a", options: { ignoreHref: true } },
      { selector: "h1", options: { uppercase: false } },
      { selector: "h2", options: { uppercase: false } },
      { selector: "h3", options: { uppercase: false } },
      { selector: "h4", options: { uppercase: false } },
    ],
  });
  const clean = sanitizeText(text, CRAWL_PAGE_CHARS * 2)
    .split("\n")
    .map((l) => l.trim())
    .filter((l, i, arr) => l && arr.indexOf(l) === i)
    .join("\n")
    .slice(0, CRAWL_PAGE_CHARS);
  return { url: u.toString(), path: u.pathname || "/", title, text: clean };
};

/** Home first, then the pages visitors ask about most, then the rest in sitemap order. */
export const rankPages = <T extends { path: string }>(pages: T[]): T[] => {
  const score = (p: string) => {
    if (p === "/" || p === "") return 0;
    if (/^\/(services?|menu|products?|inventory|pricing|prices)(\/|$)/i.test(p)) return 1;
    if (/^\/(contact|about|hours|locations?|book|booking|appointments?|schedule)(\/|$)/i.test(p)) return 2;
    if (/^\/(faq|faqs|reviews|team|gallery)(\/|$)/i.test(p)) return 3;
    if (/^\/(blog|news|posts?|articles?)(\/|$)/i.test(p)) return 6;
    return 4;
  };
  return pages
    .map((p, i) => ({ p, i, s: score(p.path) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.p);
};

const fetchText = async (url: string, maxBytes = CRAWL_PAGE_BYTES): Promise<{ status: number; text: string; type: string } | null> => {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(CRAWL_TIMEOUT_MS),
    });
    const type = res.headers.get("content-type") ?? "";
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > maxBytes) return { status: res.status, text: "", type };
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) return { status: res.status, text: "", type };
    return { status: res.status, text: new TextDecoder().decode(buf), type };
  } catch {
    return null;
  }
};

/** Links on the home page (fallback when there is no sitemap). */
export const linksFrom = (html: string, base: URL): string[] => {
  const out = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    const u = normalizeUrl(m[1]!, base);
    if (u && sameHost(u, base) && !SKIP_EXT.test(u.pathname)) out.add(u.toString());
  }
  return [...out];
};

export type CrawlResult = { pages: CrawledPage[]; skipped: number; error?: string };

/** Learn a website: up to CRAWL_MAX_PAGES same-host pages, robots respected. Never throws. */
export async function crawlSite(websiteUrl: string, opts: { maxPages?: number } = {}): Promise<CrawlResult> {
  const maxPages = opts.maxPages ?? CRAWL_MAX_PAGES;
  const base = normalizeUrl(websiteUrl, new URL("https://example.com"));
  if (!base) return { pages: [], skipped: 0, error: "Invalid website URL" };

  const robots = await fetchText(new URL("/robots.txt", base).toString(), 200_000);
  const disallows = robots && robots.status === 200 ? robotsDisallows(robots.text) : [];

  // Candidate URLs: sitemap(s), else the home page's links.
  let candidates: string[] = [];
  const sitemapUrls = [new URL("/sitemap.xml", base).toString(), new URL("/sitemap_index.xml", base).toString()];
  const seenMaps = new Set<string>();
  while (sitemapUrls.length && candidates.length < maxPages * 3 && seenMaps.size < 10) {
    const sm = sitemapUrls.shift()!;
    if (seenMaps.has(sm)) continue;
    seenMaps.add(sm);
    const res = await fetchText(sm, 3_000_000);
    if (!res || res.status !== 200 || !/<(urlset|sitemapindex)/i.test(res.text)) continue;
    const parsed = parseSitemap(res.text);
    sitemapUrls.push(...parsed.sitemaps);
    candidates.push(...parsed.pages);
  }
  let homeHtml: string | null = null;
  if (!candidates.length) {
    const home = await fetchText(base.toString());
    if (!home || home.status >= 400) return { pages: [], skipped: 0, error: "Couldn't reach the website" };
    homeHtml = home.text;
    candidates = [base.toString(), ...linksFrom(home.text, base)];
  }

  const unique = new Map<string, URL>();
  for (const c of candidates) {
    const u = normalizeUrl(c, base);
    if (!u || !sameHost(u, base) || SKIP_EXT.test(u.pathname)) continue;
    if (isDisallowed(u.pathname, disallows)) continue;
    unique.set(u.toString(), u);
  }
  if (!unique.has(base.toString())) unique.set(base.toString(), base);
  const ordered = rankPages([...unique.values()].map((u) => ({ path: u.pathname, u }))).slice(0, maxPages);

  const pages: CrawledPage[] = [];
  let skipped = 0;
  const queue = [...ordered];
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift()!;
      const url = item.u.toString();
      const html = url === base.toString() && homeHtml ? { status: 200, text: homeHtml, type: "text/html" } : await fetchText(url);
      if (!html || html.status !== 200 || !/html/i.test(html.type) || !html.text) {
        skipped++;
        continue;
      }
      const page = extractPage(html.text, url);
      if (page.text.length < 40) {
        skipped++;
        continue;
      }
      pages.push(page);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  return { pages: ordered.map((o) => byUrl.get(o.u.toString())).filter((p): p is CrawledPage => !!p), skipped };
}
