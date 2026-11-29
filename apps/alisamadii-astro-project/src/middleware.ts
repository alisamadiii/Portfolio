import { defineMiddleware } from "astro:middleware";

// Showcase sites (src/pages/showcase/site/[slug]) sometimes use root-absolute URLs (/img/x.png, a logo
// linking to /), which the preview iframe then asks for at this site's root. The Referer says which
// design asked, so send the request back under that design's folder. Same trick as apps/api/proxy.ts.
// Only runs for on-demand routes: prerendered pages are files on the CDN and never reach it.
const SITE_REFERER = /^\/showcase\/site\/([A-Za-z0-9][A-Za-z0-9_-]*)\//;

export const onRequest = defineMiddleware((ctx, next) => {
  if (ctx.isPrerendered || ctx.url.pathname.startsWith("/showcase/")) return next();
  const referer = ctx.request.headers.get("referer");
  if (!referer) return next();
  try {
    const from = new URL(referer);
    const slug = SITE_REFERER.exec(from.pathname)?.[1];
    if (slug && from.host === ctx.url.host) {
      return new Response(null, { status: 307, headers: { location: `/showcase/site/${slug}${ctx.url.pathname}${ctx.url.search}` } });
    }
  } catch {
    // unparseable Referer: fall through
  }
  return next();
});
