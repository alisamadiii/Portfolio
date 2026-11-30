import type { APIRoute } from "astro";
import { seo, site } from "../data/site";
import { locations, locationPath } from "../data/locations";

type PageMeta = { title: string; description: string; path: string; sitemap?: boolean };

/** llms.txt (llmstxt.org): a plain summary of the business and its pages for AI assistants. */
export const GET: APIRoute = () => {
  const abs = (p: string) => new URL(p, seo.site.url).href;
  const pages = Object.values(seo.pages as Record<string, PageMeta>).filter((p) => p.path && p.sitemap !== false);
  const lines = [
    `# ${site.name}`,
    "",
    `> ${site.name} is a custom web design and development agency. ${site.tagline} Built for pest control, handyman, restaurant and barbershop businesses. Every project is quoted in writing; online stores, newsletters and iOS apps are add-ons.`,
    "",
    "## Key facts",
    `- Business: ${site.legalName}`,
    `- Based in: ${site.address.city}, ${site.address.region}`,
    `- Serves: ${site.areaServed.map((a) => a.name).join(", ")} (remote outside Jacksonville; no other offices)`,
    `- Phone: ${site.phone}`,
    `- Email: ${site.email}`,
    `- Google rating: ${site.rating.value} (${site.rating.count} reviews)`,
    `- Book a call: ${site.links.booking}`,
    `- Client Hub (for clients): ${site.links.clientHub}`,
    "",
    "## Pages",
    ...pages.map((p) => `- [${p.title.split(" | ")[0]}](${abs(p.path)}): ${p.description}`),
    "",
    "## City pages",
    ...locations.map((l) => `- [${l.seo.title.split(" | ")[0]}](${abs(locationPath(l))}): ${l.seo.description}`),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
