// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import preact from "@astrojs/preact";
import netlify from "@astrojs/netlify";
import site from "./_site.json";

export default defineConfig({
  site: site.seo.site.url,
  // Code blocks in the docs guides (src/content/docs) use a light theme to sit on the white article.
  markdown: { shikiConfig: { theme: "github-light" } },
  // Static pages; only the /showcase routes (prerender = false) run on demand as a Netlify function.
  // Build only: in `astro dev` the adapter's Netlify emulation starts an Edge Functions server that needs
  // Deno and throws; the dev server renders the on-demand routes on its own.
  adapter: process.argv.includes("dev") ? undefined : netlify(),
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "auto" },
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
