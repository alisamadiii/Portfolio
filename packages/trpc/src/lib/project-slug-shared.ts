import { slugify } from "./inspiration-shared";

// Pure half of the project slug (hub_project.slug): safe for client bundles.
// The slug is the project's URL name, unique like its id: it is what makes
// project names unique. It can never equal a hub route (it was the public
// rewards page URL until Loyalty moved to Javably, 2026-12-30, and stays
// reserved that way). The test next to this file reads apps/hub/app and fails
// when a new top-level page is missing from RESERVED_SLUGS.

export const PROJECT_SLUG_MAX = 60;

/** "Bunny's Donut Shop" -> "bunnys-donut-shop". Empty when the name has no letters or digits. */
export const projectSlug = (name: string | null | undefined) =>
  slugify((name ?? "").replace(/['’`]/g, ""))
    .slice(0, PROJECT_SLUG_MAX)
    .replace(/-+$/, "");

/** Every first path segment the hub answers itself: pages, redirects (next.config.mjs), files. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // app/ folders (route groups flattened)
  "account",
  "actions",
  "agency",
  "analytics",
  "api",
  "client-websites",
  "create",
  "domain",
  "e",
  "google-ads",
  "guide",
  "inbox",
  "inspirations",
  "integrations",
  "javably",
  "l",
  "local-rank",
  "loyalty",
  "mcp",
  "mcp-servers",
  "onboarding",
  "orders",
  "p",
  "partner",
  "ranking",
  "resend",
  "reset-password",
  "s",
  "seo",
  "settings",
  "shopify",
  "sign-in",
  "sign-up",
  "site-monitor",
  "sites",
  "source-code",
  "success",
  "website",
  "wix",
  // redirect and rewrite sources
  "ai-chat",
  "apps",
  "billing",
  "business-info",
  "doordash",
  "google",
  "google-reviews",
  "grubhub",
  "hosting",
  "ingest",
  "leads",
  "login",
  "marketing",
  "members",
  "origins",
  "reports",
  "reviews-ai",
  "signup",
  "speed",
  "templates",
  "uber-eats",
  "updates",
  "vercel",
  // files and words we may want later
  "_next",
  "admin",
  "app",
  "card",
  "favicon-ico",
  "help",
  "icon",
  "opengraph-image",
  "robots-txt",
  "sitemap-xml",
  "support",
  "twitter-image",
  "www",
]);

export const isReservedSlug = (slug: string) => RESERVED_SLUGS.has(slug);

/** The slug a project gets when its name has nothing URL-safe in it. */
export const fallbackProjectSlug = (projectId: string) => `project-${projectId.slice(0, 8)}`;

/** Whether `slug` is `base` or `base-<n>` (a slug we derived from that name). */
export const slugComesFrom = (slug: string, base: string) =>
  slug === base || (slug.startsWith(`${base}-`) && /^\d+$/.test(slug.slice(base.length + 1)));

export const NAME_TAKEN_MESSAGE = "That name is taken. Pick another.";
