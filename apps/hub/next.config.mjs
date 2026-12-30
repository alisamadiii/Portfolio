import path from "path";

const HUB = "https://app.alisamadii.com";
const PORTAL_HOST = [{ type: "host", value: "portal.alisamadii.com" }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-hosted (Docker/Coolify) deploys use the standalone server bundle;
  // Vercel ignores these two fields. Tracing root = monorepo root so
  // workspace deps land in the bundle.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  transpilePackages: [
    "@workspace/ui",
    "@workspace/auth",
    "@workspace/cms-core",
    "@workspace/drizzle",
    "@workspace/trpc",
    "@workspace/email",
    "@workspace/email-editor",
    "@workspace/posthog",
  ],
  // PostHog through our own origin so ad blockers don't drop hub analytics.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: "https://us-assets.i.posthog.com/static/:path*" },
      { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
    ];
  },
  async redirects() {
    // portal.alisamadii.com now points at this project; old portal routes map
    // onto their hub equivalents. Query strings (redirectUrl, checkout_id,
    // session_id) are preserved automatically. Temporary (307) until the
    // transition settles — old emails and cached 308s link here indefinitely.
    return [
      { source: "/login", has: PORTAL_HOST, destination: `${HUB}/sign-in`, permanent: false },
      { source: "/signup", has: PORTAL_HOST, destination: `${HUB}/sign-up`, permanent: false },
      { source: "/reset-password", has: PORTAL_HOST, destination: `${HUB}/reset-password`, permanent: false },
      { source: "/billing", has: PORTAL_HOST, destination: `${HUB}/account/billing?tab=purchases`, permanent: false },
      { source: "/", has: PORTAL_HOST, destination: `${HUB}/account`, permanent: false },
      { source: "/:path*", has: PORTAL_HOST, destination: `${HUB}/:path*`, permanent: false },
      // Workspace (2026-11-19): pages lost their /p/<projectId> prefix. Old
      // project links are normalized here, then app/p/[projectId]/[[...rest]]
      // focuses the workspace and strips the prefix. Account billing moved
      // under /account so the project's /billing keeps its Stripe return URL.
      { source: "/p/:projectId/agency", destination: "/p/:projectId/inbox/contacts", permanent: false },
      { source: "/p/:projectId/agency/:leadId(\\d+)", destination: "/p/:projectId/inbox?c=lead-:leadId", permanent: false },
      // Inbox (2026-12-06): Leads and the AI chat Conversations tab merged into
      // /inbox; the AI chat settings tabs live under /inbox/setup. Old lead and
      // hand-off emails carry ?c=<conversation uuid>.
      // Settings (2026-12-08): Updates, Templates, Members, Speed and the
      // project Plan page moved under /settings with header tabs.
      // /billing is also Stripe's old return URL (?purchase=success is kept).
      // Business info was removed (2026-12-19).
      { source: "/business-info/:path*", destination: "/settings", permanent: false },
      { source: "/settings/business-info/:path*", destination: "/settings", permanent: false },
      { source: "/updates/:path*", destination: "/settings/updates/:path*", permanent: false },
      { source: "/templates", destination: "/settings/templates", permanent: false },
      { source: "/members", destination: "/settings/members", permanent: false },
      { source: "/speed", destination: "/settings/speed", permanent: false },
      { source: "/billing", destination: "/settings/plan", permanent: false },
      { source: "/leads", destination: "/inbox/contacts", permanent: false },
      // Local SEO guide, Local Rank and Ranking were removed (2026-12-17).
      { source: "/seo", destination: "/", permanent: false },
      { source: "/local-rank", destination: "/", permanent: false },
      { source: "/ranking", destination: "/", permanent: false },
      { source: "/leads/:leadId(\\d+)", destination: "/inbox?c=lead-:leadId", permanent: false },
      { source: "/p/:projectId/leads", destination: "/p/:projectId/inbox/contacts", permanent: false },
      { source: "/p/:projectId/leads/:leadId(\\d+)", destination: "/p/:projectId/inbox?c=lead-:leadId", permanent: false },
      {
        source: "/ai-chat",
        has: [{ type: "query", key: "tab", value: "(?<tab>knowledge|skills|design|install)" }],
        destination: "/inbox/setup/:tab",
        permanent: false,
      },
      {
        source: "/ai-chat",
        has: [{ type: "query", key: "c", value: "(?<c>[0-9a-f-]{36})" }],
        destination: "/inbox?c=chat-:c",
        permanent: false,
      },
      { source: "/ai-chat", destination: "/inbox", permanent: false },
      {
        source: "/p/:projectId/ai-chat",
        has: [{ type: "query", key: "c", value: "(?<c>[0-9a-f-]{36})" }],
        destination: "/p/:projectId/inbox?c=chat-:c",
        permanent: false,
      },
      { source: "/p/:projectId/ai-chat", destination: "/p/:projectId/inbox", permanent: false },
      { source: "/p/:projectId/agency/:path*", destination: "/p/:projectId", permanent: false },
      { source: "/p/:projectId/marketing/:path*", destination: "/p/:projectId", permanent: false },
      { source: "/p/:projectId/reports", destination: "/p/:projectId", permanent: false },
      { source: "/p/:projectId/settings/danger", destination: "/p/:projectId/billing", permanent: false },
      { source: "/p/:projectId/settings/:section(billing|domain|speed)", destination: "/p/:projectId/:section", permanent: false },
      // Google reviews moved to Javably (2026-12-09), and the hub's own Javably
      // page is gone (2026-12-29): that page, the old Reviews, Review replies
      // and Google pages (and the links in old notifications and the iOS app)
      // go to Javably itself.
      { source: "/javably", destination: "https://www.javably.com/app", permanent: false },
      { source: "/google-reviews", destination: "https://www.javably.com/app", permanent: false },
      { source: "/reviews-ai", destination: "https://www.javably.com/app", permanent: false },
      { source: "/google", destination: "https://www.javably.com/app", permanent: false },
      { source: "/google/:path*", destination: "https://www.javably.com/app", permanent: false },
      // Hosting (2026-12-04): the Vercel pages were renamed. Removed
      // 2026-12-08, back 2026-12-22.
      { source: "/vercel", destination: "/hosting", permanent: false },
      { source: "/vercel/:path*", destination: "/hosting/:path*", permanent: false },
      // No more installing apps (2026-12-04). The Sell apps were removed
      // (2026-12-17); old links land on Home.
      { source: "/apps", destination: "/", permanent: false },
      { source: "/:app(orders|uber-eats|doordash|grubhub|shopify|wix)", destination: "/", permanent: false },
      { source: "/:app(orders|shopify|wix)/:path*", destination: "/", permanent: false },
      { source: "/billing/support", destination: "/account/billing/support", permanent: false },
      {
        source: "/billing",
        has: [{ type: "query", key: "tab", value: "purchases" }],
        destination: "/account/billing?tab=purchases",
        permanent: false,
      },
      // Pages that left the hub (GoHighLevel handles booking / calls /
      // marketing / reports). /agency/:path* is NOT here: /agency/success is
      // the agency checkout landing page.
      ...["/marketing", "/reports", "/origins"].flatMap((source) => [
        { source, destination: "/", permanent: false },
        { source: `${source}/:path*`, destination: "/", permanent: false },
      ]),
    ];
  },
};

export default nextConfig;
