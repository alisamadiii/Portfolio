import type { APIRoute } from "astro";
import { copyrightNotice, fingerprint, getShowcase, getSiteFile } from "../../../../lib/showcase";

// Trial: a showcase site's own files (index.html, pages, css, js, images, fonts), so the detail page can
// show the live design in its laptop and phone frames. Only this site may frame it, search engines skip it.
export const prerender = false;

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  ico: "image/x-icon",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  mp4: "video/mp4",
  webm: "video/webm",
  txt: "text/plain; charset=utf-8",
};
const HIDE_SCROLLBAR = "<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style>";
const STAMPED = new Set(["html", "css", "js", "mjs"]);
const FORWARDED = ["range", "if-none-match", "if-modified-since", "if-range"];
const PASSED = ["content-length", "content-range", "accept-ranges", "etag", "last-modified"];

export const GET: APIRoute = async ({ params, request }) => {
  const slug = params.slug ?? "";
  const headers: Record<string, string> = {};
  for (const name of FORWARDED) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  // The frames open /showcase/site/<slug>/index.html (the site has trailingSlash: "never"), so the
  // design's relative links resolve inside its folder.
  const project = await getShowcase(slug);
  const file = project && (await getSiteFile(project.slug, params.path ?? "", headers));
  if (!project || !file) return new Response("Not found", { status: 404 });

  const ext = file.key.split(".").pop()!.toLowerCase();
  const out = new Headers({
    "content-type": TYPES[ext] ?? "application/octet-stream",
    "cache-control": "public, max-age=300",
    "content-security-policy": "frame-ancestors 'self'",
    "x-frame-options": "SAMEORIGIN",
    "x-robots-tag": "noindex, nofollow",
    "x-content-type-options": "nosniff",
  });
  // Every page, stylesheet and script is stamped with the copyright notice and the design's fingerprint
  // (a /*! */ comment survives minifiers). Pages also get the scrollbar hidden: inside the laptop and phone
  // frames it would read as browser chrome. Scrolling (wheel, touch, keys) still works.
  if (STAMPED.has(ext) && file.res.status === 200) {
    const notice = copyrightNotice(project).replace(/\*\/|-->/g, "");
    const text = await file.res.text();
    const body =
      ext === "html"
        ? text
            // after the doctype, so the page never drops into quirks mode
            .replace(/^(\s*<!doctype[^>]*>)?/i, `$1\n<!-- ${notice} -->`)
            .replace(/<head([^>]*)>/i, `<head$1><meta name="copyright" content="${notice.replace(/"/g, "&quot;")}"><meta name="asa-design" content="${fingerprint(project.slug)}">`)
            .replace(/<\/head>/i, `${HIDE_SCROLLBAR}</head>`)
        : `/*! ${notice} */\n${text}`;
    out.set("x-design-id", fingerprint(project.slug));
    return new Response(body, { status: 200, headers: out });
  }
  for (const name of PASSED) {
    const value = file.res.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(file.res.body, { status: file.res.status, headers: out });
};
