import { projectSlug } from "../project-slug-shared";

// Pure half of the short links (alisamadii.com/<slug>): safe for the admin's
// client bundle. Links live at the site root, where Astro serves its own pages
// first, so a slug can never be one of the site's top-level segments. The test
// next to this file reads the Astro pages, public/ and the config redirects and
// fails when a new one is missing from RESERVED_SHORT_SLUGS.

export const SHORT_LINK_HOST = "www.alisamadii.com";
export const SHORT_SLUG_MAX = 60;

/** "Bunny's Donut Shop" -> "bunnys-donut-shop". */
export const shortSlug = (text: string | null | undefined) =>
  projectSlug(text).slice(0, SHORT_SLUG_MAX).replace(/-+$/, "");

/** What a typed slug must look like: lowercase letters, digits, single dashes. */
export const isShortSlug = (slug: string) =>
  slug.length >= 2 && slug.length <= SHORT_SLUG_MAX && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);

// No 0/o/1/l: the link gets read aloud and typed from screenshots.
const RANDOM_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** Only when Ali leaves the name empty. */
export const randomShortSlug = (length = 6) =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => RANDOM_ALPHABET[b % RANDOM_ALPHABET.length]).join("");

/** Every first path segment alisamadii.com answers itself: pages, public/ folders, redirect sources. */
export const RESERVED_SHORT_SLUGS: ReadonlySet<string> = new Set([
  // src/pages
  "404",
  "about",
  "app",
  "barbershops",
  "blog",
  "contact",
  "docs",
  "ecommerce",
  "free-preview",
  "handyman",
  "index",
  "journal",
  "locations",
  "newsletter",
  "partners",
  "pest-control",
  "pricing",
  "privacy",
  "restaurants",
  "review",
  "services",
  "showcase",
  "terms",
  "work",
  // public/ folders
  "docs-media",
  "og",
  // astro.config.mjs redirect sources
  "lead-generation",
  "quote",
  "websites",
  // build output and names worth keeping free
  "_astro",
  "api",
  "admin",
  "login",
  "home",
]);

export const isReservedShortSlug = (slug: string) => RESERVED_SHORT_SLUGS.has(slug);

export const shortLinkUrl = (slug: string) => `https://${SHORT_LINK_HOST}/${slug}`;

export type Utm = {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
};

/** The target with the link's utm_* added. Params the target already sets win. */
export function withUtm(target: string, utm: Utm): string {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return target;
  }
  const params: [string, string | null | undefined][] = [
    ["utm_source", utm.utmSource],
    ["utm_medium", utm.utmMedium],
    ["utm_campaign", utm.utmCampaign],
    ["utm_content", utm.utmContent],
    ["utm_term", utm.utmTerm],
  ];
  let changed = false;
  for (const [key, raw] of params) {
    const value = raw?.trim();
    if (value && !url.searchParams.has(key)) {
      url.searchParams.set(key, value);
      changed = true;
    }
  }
  return changed ? url.toString() : target;
}

// Opens are confirmed on the target page, not at the redirect: link previews
// follow the 307 too but never run scripts. The redirect adds ?sl=<click id> to
// targets on the agency site, whose Layout script (src/lib/short-link-open.ts)
// strips it and beacons api /api/links/open. Other hosts can't run that script,
// so their opens are never confirmed or notified.
export const SHORT_LINK_OPEN_PARAM = "sl";

const CONFIRMABLE_HOSTS = new Set(["alisamadii.com", "www.alisamadii.com"]);

/** Whether the target page runs the agency site's Layout (and so can confirm an open). */
export function isConfirmableTarget(target: string): boolean {
  try {
    const url = new URL(target);
    return url.protocol === "https:" && CONFIRMABLE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** The target with ?sl=<click id> added (replaces one already there). */
export function withOpenParam(target: string, clickId: string): string {
  try {
    const url = new URL(target);
    url.searchParams.set(SHORT_LINK_OPEN_PARAM, clickId);
    return url.toString();
  } catch {
    return target;
  }
}

/** One-click destinations under "Goes to" in Admin › Links. */
export const SUGGESTED_TARGETS = [
  { label: "Homepage", title: "Ali Samadi Agency", url: "https://www.alisamadii.com" },
  { label: "Free preview", title: "Free website preview", url: "https://www.alisamadii.com/free-preview" },
  { label: "Our work", title: "Our work", url: "https://www.alisamadii.com/work" },
  { label: "Showcase", title: "Showcase", url: "https://www.alisamadii.com/showcase" },
  { label: "Contact", title: "Contact us", url: "https://www.alisamadii.com/contact" },
  { label: "Book a call", title: "Book a call", url: "https://cal.com/alisamadii" },
  { label: "Leave a review", title: "Leave us a review", url: "https://www.alisamadii.com/review" },
] as const;

/** One-click UTM fills for the channels Ali posts on. */
export const UTM_PRESETS = [
  { label: "Instagram", utmSource: "instagram", utmMedium: "social" },
  { label: "Facebook", utmSource: "facebook", utmMedium: "social" },
  { label: "LinkedIn", utmSource: "linkedin", utmMedium: "social" },
  { label: "Email", utmSource: "email", utmMedium: "email" },
  { label: "Business card", utmSource: "business-card", utmMedium: "print" },
] as const;

// Link previews (iMessage, WhatsApp, Slack…) and mail scanners fetch the link
// on their own; they must never count as "the client opened it".
const BOT_UA =
  /bot\b|bot\/|crawler|spider|preview|facebookexternalhit|facebookcatalog|meta-externalagent|twitterbot|slackbot|slack-imgproxy|whatsapp|discordbot|telegrambot|linkedinbot|skypeuripreview|googlebot|google-inspectiontool|bingbot|bingpreview|applebot|yandex|duckduckbot|baiduspider|embedly|iframely|outlook|microsoft office|ms-office|safelinks|barracuda|proofpoint|mimecast|symantec|trendmicro|headlesschrome|phantomjs|curl\/|wget|python|go-http-client|node-fetch|axios|okhttp|java\/|libwww|httpclient|postman|insomnia/i;

export function isBotRequest(ua: string | null | undefined, method = "GET"): boolean {
  if (method.toUpperCase() !== "GET") return true;
  const agent = (ua ?? "").trim();
  if (!agent) return true;
  return BOT_UA.test(agent);
}

export type Device = "mobile" | "tablet" | "desktop";

export function deviceOf(ua: string | null | undefined): Device {
  const agent = ua ?? "";
  if (/ipad|tablet|kindle|silk|(android(?!.*mobile))/i.test(agent)) return "tablet";
  if (/mobi|iphone|ipod|android|phone/i.test(agent)) return "mobile";
  return "desktop";
}
