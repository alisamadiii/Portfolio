import type { APIRoute } from "astro";
import { seo } from "../data/site";

type PageMeta = { path: string; sitemap?: boolean };

/** Every indexable page from _site.json seo.pages (skips the 404 and pages marked sitemap: false). */
export const GET: APIRoute = () => {
  const urls = Object.values(seo.pages as Record<string, PageMeta>)
    .filter((p) => p.path && p.sitemap !== false)
    .map((p) => `  <url><loc>${new URL(p.path, seo.site.url).href.replace(/\/$/, p.path === "/" ? "/" : "")}</loc></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
