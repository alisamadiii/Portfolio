// Builds the unpacked extension into dist/:
//   index.html + assets  report pages (React SPA)
//   background.js        service worker (ES module)
//   content.js           content script (IIFE: MV3 content scripts can't be modules)
// `--watch` rebuilds all three on change.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const watch = process.argv.includes("--watch") ? {} : null;

fs.rmSync(dist, { recursive: true, force: true });

const shared = {
  root,
  configFile: false,
  logLevel: "warn",
  plugins: [react(), tailwind()],
  define: { "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production") },
};

await build({
  ...shared,
  base: "./",
  publicDir: path.join(root, "public"),
  build: { outDir: dist, emptyOutDir: false, watch, rollupOptions: { input: path.join(root, "index.html") } },
});

await build({
  ...shared,
  publicDir: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    watch,
    lib: { entry: path.join(root, "src/background/index.ts"), formats: ["es"], fileName: () => "background.js" },
  },
});

await build({
  ...shared,
  publicDir: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    watch,
    cssCodeSplit: false,
    lib: { entry: path.join(root, "src/content/index.tsx"), formats: ["iife"], name: "gbpAudit", fileName: () => "content.js" },
  },
});

// Inter for injected UI: @font-face has to live in the page document, not the shadow root.
const fontSrc = path.join(root, "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
fs.mkdirSync(path.join(dist, "fonts"), { recursive: true });
fs.copyFileSync(fontSrc, path.join(dist, "fonts/inter.woff2"));

if (!watch) console.log("built", dist);
