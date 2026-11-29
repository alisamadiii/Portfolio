// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import preact from "@astrojs/preact";
import netlify from "@astrojs/netlify";
import site from "./_site.json";

export default defineConfig({
  site: site.seo.site.url,
  // Static pages; only the /showcase routes (prerender = false) run on demand as a Netlify function.
  adapter: netlify(),
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "auto" },
  compressHTML: true,
  prefetch: { prefetchAll: true, defaultStrategy: "viewport" },
  integrations: [preact()],
  vite: { plugins: [tailwindcss()] },
});
