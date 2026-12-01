// Links into /contact carry what the visitor was looking at, so the contact wizard opens pre-filled:
//   /contact?type=<industry>&need=<service,service>&note=<text>
// type -> the wizard's business chip, need -> pre-picked service cards (step 2), note -> the step 3 message.
// Every link to /contact goes through contactHref(); the wizard reads the same lists below.

import { locations, locationPath } from "./locations";

export const CONTACT_TYPES = [
  { id: "pest-control", label: "Pest control" },
  { id: "handyman", label: "Handyman" },
  { id: "restaurant", label: "Restaurant" },
  { id: "barbershop", label: "Barbershop" },
  { id: "other", label: "Other" },
] as const;
export type ContactType = (typeof CONTACT_TYPES)[number]["id"];

export const CONTACT_SERVICES = [
  { k: "new", label: "New website", sub: "Custom design, live fast.", icon: "M3 4h18v16H3zM3 9h18M7 6.5h.01" },
  { k: "redesign", label: "Redesign", sub: "Keep your content, new look.", icon: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" },
  { k: "store", label: "Online store", sub: "Shopify, Wix or Square.", icon: "M5 8h14l-1.2 12H6.2L5 8zM9 8V6.5a3 3 0 0 1 6 0V8" },
  { k: "ios", label: "iOS app", sub: "Your business on their home screen.", icon: "M7 2.5h10v19H7zM11 18.5h2" },
  { k: "webapp", label: "Custom software", sub: "Systems, portals, automations.", icon: "M3 4h18v16H3zM3 9h18M9 9v11" },
  { k: "branding", label: "Branding", sub: "Logo, colors and type.", icon: "M12 21a9 9 0 1 1 9-9c0 2-2 3-4 3h-2a2 2 0 0 0-1 3.7A2 2 0 0 1 12 21zM7.5 11h.01M12 7.5h.01M16.5 11h.01" },
  { k: "seo", label: "SEO & Google profile", sub: "Help nearby customers find you.", icon: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  { k: "care", label: "Website care", sub: "Hosting, updates and checks.", icon: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" },
  { k: "newsletter", label: "Newsletter", sub: "Email from your own domain.", icon: "M3 5h18v14H3zM3.5 6.5l8.5 6 8.5-6" },
  { k: "unsure", label: "Not sure yet", sub: "We’ll figure it out on the call.", icon: "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" },
] as const;
export type ContactNeed = (typeof CONTACT_SERVICES)[number]["k"];

export type ContactContext = { type?: ContactType; need?: ContactNeed[]; note?: string };

export const contactHref = (ctx: ContactContext = {}) => {
  const q = new URLSearchParams();
  if (ctx.type) q.set("type", ctx.type);
  if (ctx.need?.length) q.set("need", ctx.need.join(","));
  if (ctx.note) q.set("note", ctx.note);
  const qs = q.toString().replace(/%2C/g, ",");
  return qs ? `/contact?${qs}` : "/contact";
};

// What a page is about, for its generic "Get a free call" links (header, CTA band, page CTAs).
const BY_PATH: Record<string, ContactContext> = {
  "/pest-control": { type: "pest-control", need: ["new"] },
  "/handyman": { type: "handyman", need: ["new"] },
  "/restaurants": { type: "restaurant", need: ["new"] },
  "/barbershops": { type: "barbershop", need: ["new"] },
  "/services/web-development": { need: ["new"] },
  "/services/ui-ux-design": { need: ["new"] },
  "/services/brand-identity": { need: ["branding"] },
  "/services/seo-aeo": { need: ["seo"] },
  "/services/website-management": { need: ["care"] },
  "/services/custom-software": { need: ["webapp"] },
  "/services/ios-apps": { need: ["ios"] },
  "/ecommerce": { need: ["store"] },
  "/newsletter": { need: ["newsletter"] },
};

/** The contact link for a page, from its pathname ("/handyman", "/handyman.html" and "/handyman/" all match). */
export const contactFor = (pathname: string) => {
  const path = pathname.replace(/\.html$/, "").replace(/(.)\/$/, "$1");
  // City pages: tell the wizard which city the visitor was reading about.
  const city = locations.find((l) => path === locationPath(l));
  return contactHref(city ? { need: ["new"], note: `Business in ${city.city}, ${city.state}` } : BY_PATH[path]);
};

/** Reads ?type=&need=&note= back (contact wizard). Unknown values are dropped. */
export const readContactContext = (search: string) => {
  const q = new URLSearchParams(search);
  const typeIndex = CONTACT_TYPES.findIndex((t) => t.id === q.get("type"));
  const keys = new Set<string>(CONTACT_SERVICES.map((s) => s.k));
  const need = (q.get("need") ?? "").split(",").filter((k) => keys.has(k));
  const note = (q.get("note") ?? "").slice(0, 300);
  return { typeIndex, need, note };
};
