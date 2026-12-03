// Client websites we've built. The single source for Home ("Real work"), /work and the industry case studies,
// so names, labels, screenshots and colors stay the same everywhere. Order here is the display order.
import type { ImageMetadata } from "astro";
import shotBunny from "../assets/work/bunnys-donut-shop.png";
import shotJax from "../assets/work/jax-auto-lab.png";
import shotEmpower from "../assets/work/empowerher-initiative.png";
import shotHazara from "../assets/work/hazara-oregon.png";
import shotA2z from "../assets/work/fl-a2z-construction.png";
import shotMsamadi from "../assets/work/mohammad-samadi.png";

export type Project = {
  slug: string;
  name: string;
  /** /work filter chip */
  group: string;
  /** Short label shown under/over the name */
  cat: string;
  text: string;
  url: string;
  host: string;
  /** Journal build story, when there is one */
  story?: string;
  /** Homepage screenshot, top 1440×1300 of the live site */
  shot: ImageMetadata;
  /** Shown in Home's "Real work" row */
  featured?: boolean;
  /** Full utility class strings for the card's colors */
  bg: string;
  panel: string;
  /** Business address, from the client's own site schema; geo is geocoded (US Census, OSM cross-check). Puts the client on the city page map. */
  location?: { city: string; address: string; geo: { lat: number; lng: number } };
};

export const projects: Project[] = [
  { slug: "bunnys-donut-shop", name: "Bunny’s Donut Shop", group: "Food", cat: "Food · Bakery", text: "Daily menu, catering and online ordering for a family-owned Jacksonville donut shop. Wix handles checkout.", url: "https://bunnysdonutshop.com/", host: "bunnysdonutshop.com", story: "/journal/bunnys-donut-shop", shot: shotBunny, featured: true, bg: "bg-bunny", panel: "bg-bunny-paper text-bunny-ink", location: { city: "Jacksonville", address: "6426 Bowden Rd, Jacksonville, FL 32216", geo: { lat: 30.2643, lng: -81.5977 } } },
  { slug: "jax-auto-lab", name: "Jax Auto Lab", group: "Automotive", cat: "Automotive · Repair & builds", text: "Services, online booking and a store for a Jacksonville auto repair shop. Shopify handles products and checkout.", url: "https://jaxautorepairlab.com/", host: "jaxautorepairlab.com", story: "/journal/jax-auto-lab", shot: shotJax, featured: true, bg: "bg-jax", panel: "bg-jax-panel text-jax-ink", location: { city: "Jacksonville", address: "8802 Corporate Square Ct, Jacksonville, FL 32216", geo: { lat: 30.3064, lng: -81.5636 } } },
  { slug: "empowerher", name: "EmpowerHer Initiative", group: "Nonprofit", cat: "Nonprofit · Women’s empowerment", text: "An advocacy site with programs, resources and ways to get involved.", url: "https://www.empowerher-initiative.org/", host: "empowerher-initiative.org", story: "/journal/empowerher", shot: shotEmpower, featured: true, bg: "bg-empower", panel: "bg-empower-paper text-empower-ink" },
  { slug: "hazara-oregon", name: "Hazara Community of Oregon", group: "Nonprofit", cat: "Nonprofit · Community", text: "Donations, programs and membership for an Afghan-immigrant community nonprofit.", url: "https://www.hazaraoregon.org/", host: "hazaraoregon.org", shot: shotHazara, featured: true, bg: "bg-hazara", panel: "bg-hazara-paper text-hazara-ink" },
  { slug: "fl-a2z-construction", name: "Florida A2Z Construction", group: "Home services", cat: "Construction · Remodeling", text: "Services, process and free-estimate requests for a residential remodeling contractor.", url: "https://fla2zconstruction.com/", host: "fla2zconstruction.com", shot: shotA2z, bg: "bg-a2z", panel: "bg-a2z-paper text-a2z-ink" },
  { slug: "mohammad-samadi", name: "Mohammad Samadi", group: "Home services", cat: "Home services · Remodeling", text: "A portfolio site for a Florida remodeling and handyman contractor, with a before/after gallery.", url: "https://mohammadsamadi.com/", host: "mohammadsamadi.com", shot: shotMsamadi, bg: "bg-msamadi", panel: "bg-msamadi-paper text-msamadi-ink" },
];

/** Clients in one city, for its location page (work cards + map pins). */
export const projectsIn = (city: string) => projects.filter((p) => p.location?.city === city);

/** Look up one project by slug (industry pages' case studies). Throws on a typo so the build fails loudly. */
export const project = (slug: string): Project => {
  const p = projects.find((x) => x.slug === slug);
  if (!p) throw new Error(`Unknown project "${slug}"`);
  return p;
};
