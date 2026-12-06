import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 20_000,
    setupFiles: ["./src/test-stubs/setup.ts"],
  },
  resolve: {
    alias: {
      "@workspace/drizzle": path.resolve(__dirname, "../drizzle/src"),
      "@workspace/trpc": path.resolve(__dirname, "./src"),
      "@workspace/email": path.resolve(__dirname, "../email/src"),
      "@workspace/ui": path.resolve(__dirname, "../ui/src"),
      "@workspace/auth": path.resolve(__dirname, "../auth/src"),
      // server-only throws outside a React server bundle; tests import server libs.
      "server-only": path.resolve(__dirname, "./src/test-stubs/server-only.ts"),
    },
  },
});
