// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import preact from "@astrojs/preact";
import node from "@astrojs/node";
import site from "./_site.json";

export default defineConfig({
  site: site.seo.site.url,
  // Code blocks in the docs guides (src/content/docs) use a light theme to sit on the white article.
  markdown: { shikiConfig: { theme: "github-light" } },
  // Self-hosted on Coolify (Dockerfile + server.mjs). Pages are prerendered; only the /showcase routes and
  // sitemap.xml (prerender = false) run on demand in the @astrojs/node standalone server.
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "never",
  // Directory format (about/index.html): the node standalone server resolves prerendered routes this way
  // (flat about.html files are missed). Links stay clean and extensionless.
  build: { format: "directory", inlineStylesheets: "auto" },
  // Old alisamadii.com URLs → their new homes (301 keeps search rankings and old links working).
  redirects: {
    "/services/seo-analytics": { status: 301, destination: "/services/seo-aeo" },
    "/services/google-ads": { status: 301, destination: "/services" },
    "/lead-generation": { status: 301, destination: "/services" },
    "/quote": { status: 301, destination: "/contact" },
    "/services/custom-web-apps": { status: 301, destination: "/services/custom-software" },
    // Leads + AI chat Conversations became one Inbox (2026-12-06).
    "/docs/client-hub/leads": { status: 301, destination: "/docs/client-hub/inbox" },
    // Google reviews moved to Javably (2026-12-09); the guide is gone.
    "/docs/client-hub/google-reviews": { status: 301, destination: "/docs/client-hub/apps" },
    // Orders and the delivery apps left Client Hub (2026-12-17); the guides are gone.
    "/docs/client-hub/orders": { status: 301, destination: "/docs/client-hub/apps" },
    "/docs/client-hub/uber-eats": { status: 301, destination: "/docs/client-hub/apps" },
    "/docs/client-hub/doordash": { status: 301, destination: "/docs/client-hub/apps" },
    "/docs/client-hub/grubhub": { status: 301, destination: "/docs/client-hub/apps" },
    // Jacksonville only (2026-12-13): the homepage is the Jacksonville page, the city pages are gone.
    "/locations": { status: 301, destination: "/" },
    "/locations/jacksonville": { status: 301, destination: "/" },
    "/locations/miami": { status: 301, destination: "/" },
    "/locations/orlando": { status: 301, destination: "/" },
    "/locations/tampa": { status: 301, destination: "/" },
  },
  compressHTML: true,
  prefetch: { prefetchAll: true, defaultStrategy: "viewport" },
  integrations: [preact()],
  vite: {
    plugins: [tailwindcss()],
    // maplibre-gl and the Preact hooks are imported lazily (map, islands). Pre-bundle them at dev start so Vite
    // doesn't discover them mid-session, re-optimize and break the import ("504 Outdated Optimize Dep").
    optimizeDeps: { include: ["maplibre-gl", "preact", "preact/hooks", "@astrojs/preact/client-dev.js"] },
  },
});
