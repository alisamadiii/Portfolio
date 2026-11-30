import type { APIRoute } from "astro";
import { seo } from "../data/site";
import { listShowcase } from "../lib/showcase";
import { getCollection } from "astro:content";
import { locations, locationPath } from "../data/locations";

type PageMeta = { path: string; sitemap?: boolean };

// On demand so every showcase preview in R2 is listed the moment it's uploaded (a business searching its
// own name should find /showcase/<slug>). Static pages come from _site.json seo.pages.
export const prerender = false;

const loc = (path: string) => new URL(path, seo.site.url).href.replace(/\/$/, path === "/" ? "/" : "");

/** Every indexable page from _site.json seo.pages (skips the 404 and pages marked sitemap: false), every city page (locations.ts), every docs guide and blog post, plus each showcase preview. */
export const GET: APIRoute = async () => {
  const urls = Object.values(seo.pages as Record<string, PageMeta>)
    .filter((p) => p.path && p.sitemap !== false)
    .map((p) => `  <url><loc>${loc(p.path)}</loc></url>`);
  for (const l of locations) urls.push(`  <url><loc>${loc(locationPath(l))}</loc></url>`);
  for (const d of await getCollection("docs", ({ data }) => !data.draft)) {
    urls.push(`  <url><loc>${loc(`/docs/${d.id}`)}</loc>${d.data.updatedDate ? `<lastmod>${d.data.updatedDate.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`);
  }
  for (const p of await getCollection("blog")) {
    urls.push(`  <url><loc>${loc(`/blog/${p.id}`)}</loc><lastmod>${(p.data.updatedDate ?? p.data.publishDate).toISOString().slice(0, 10)}</lastmod></url>`);
  }
  for (const p of await listShowcase()) {
    urls.push(`  <url><loc>${loc(`/showcase/${p.path}`)}</loc>${p.createdAt ? `<lastmod>${p.createdAt.slice(0, 10)}</lastmod>` : ""}</url>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
};
