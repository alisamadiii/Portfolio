import path from "path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-hosted (Docker/Coolify) deploys use the standalone server bundle;
  // Vercel ignores these two fields. Tracing root = monorepo root so
  // workspace deps land in the bundle.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  // The rewards link-preview image reads its fonts from disk at request time.
  outputFileTracingIncludes: {
    "/api/loyalty/og/[projectId]": ["./assets/fonts/*.woff"],
  },
  // Client website previews (app/client-websites) need "/<slug>/" kept: relative
  // links in the designs resolve against it. The route redirects itself.
  skipTrailingSlashRedirect: true,
  // Shared tRPC routers use the "use cache" directive.
  cacheComponents: true,
  // Apple Wallet passes (lib/loyalty/apple-pass.ts): node-forge signing, keep it out of the bundle.
  serverExternalPackages: ["passkit-generator"],
  transpilePackages: [
    "@workspace/ui",
    "@workspace/auth",
    "@workspace/cms-core",
    "@workspace/drizzle",
    "@workspace/trpc",
    "@workspace/email",
    "@workspace/storage",
    "@workspace/posthog",
  ],
  async headers() {
    // The AI chat widget: short cache so Design/Publish changes land fast, long SWR for speed.
    const widgetCache = [{ key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=86400" }];
    return [
      { source: "/chat-widget.js", headers: widgetCache },
      { source: "/loyalty-widget.js", headers: widgetCache },
      // Sites that pasted the original snippet keep working.
      { source: "/widget.js", headers: widgetCache },
    ];
  },
  async rewrites() {
    // The script was renamed 2026-12-07; the old URL serves the same file.
    return [{ source: "/widget.js", destination: "/chat-widget.js" }];
  },
  compiler: {
    // Remove all console logs
    // eslint-disable-next-line no-undef
    removeConsole: process.env.NODE_ENV === "production",
  },
};

export default nextConfig;
