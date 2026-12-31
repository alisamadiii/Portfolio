// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import preact from "@astrojs/preact";
import node from "@astrojs/node";
import site from "./_site.json";

// Every link inside a blog post (src/content/blog) opens in a new tab, so readers keep the post open.
// Same-page anchors (#...) stay in the tab.
function blogLinksNewTab() {
  /** @param {any} node */
  const walk = (node) => {
    if (node.type === "element" && node.tagName === "a") {
      const href = String(node.properties?.href ?? "");
      if (href && !href.startsWith("#")) {
        node.properties.target = "_blank";
        node.properties.rel = "noopener";
      }
    }
    node.children?.forEach(walk);
  };
  /** @param {any} tree @param {any} file */
  return (tree, file) => {
    if (String(file.path ?? file.history?.[0] ?? "").includes("/src/content/blog/")) walk(tree);
  };
}

export default defineConfig({
  site: site.seo.site.url,
  // Code blocks in the docs guides (src/content/docs) use a light theme to sit on the white article.
  markdown: { shikiConfig: { theme: "github-light" }, rehypePlugins: [blogLinksNewTab] },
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
    // Service pages renamed to the Google Business Profile service names (2026-12-26).
    "/services/web-development": { status: 301, destination: "/services/web-design" },
    "/services/website-management": { status: 301, destination: "/services/website-management-hosting" },
    "/services/custom-software": { status: 301, destination: "/services/software-development" },
    "/services/custom-web-apps": { status: 301, destination: "/services/software-development" },
    "/services/ios-apps": { status: 301, destination: "/services/iphone-app-development" },
    "/ecommerce": { status: 301, destination: "/services/ecommerce-website-development" },
    "/services/ecommerce": { status: 301, destination: "/services/ecommerce-website-development" },
    "/websites": { status: 301, destination: "/" },
    // Dead URLs Google still crawls (Search Console, 2026-12-22).
    "/blog/amazon-ses-vs-resend": { status: 301, destination: "/blog" },
    "/blog/services": { status: 301, destination: "/services" },
    // The Feedback app left Client Hub (2026-11-28); the guide is gone.
    "/docs/client-hub/feedback": { status: 301, destination: "/docs/client-hub/apps" },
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
    // Any other city (older sites had more) is caught by src/pages/locations/[...slug].ts.
    "/locations": { status: 301, destination: "/" },
    "/locations/jacksonville": { status: 301, destination: "/" },
    "/locations/miami": { status: 301, destination: "/" },
    "/locations/orlando": { status: 301, destination: "/" },
    "/locations/tampa": { status: 301, destination: "/" },
    // The Client Hub iPhone app was retired (2026-12-30); its page is gone.
    "/app": { status: 301, destination: "/" },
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
