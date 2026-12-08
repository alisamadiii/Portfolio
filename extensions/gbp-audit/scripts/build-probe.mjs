// Bundles src/lib/google/probe-entry.ts → .parity/probe.js (IIFE) for injecting into real Chrome pages.
import path from "node:path";
import { build } from "vite";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await build({
  root, configFile: false, logLevel: "warn", publicDir: false,
  build: { outDir: path.join(root, ".parity"), emptyOutDir: false, lib: { entry: path.join(root, "src/lib/google/probe-entry.ts"), formats: ["iife"], name: "gbpProbe", fileName: () => "probe.js" } },
});
