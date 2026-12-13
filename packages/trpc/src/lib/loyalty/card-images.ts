import "server-only";

import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { TRPCError } from "@trpc/server";
import { LRUCache } from "lru-cache";
import sharp from "sharp";

import { deleteObject, listAllObjects, publicObjectUrl, putObject } from "../r2";
import { CARD_IMAGE_MAX_BYTES, CARD_IMAGE_MIN_WIDTH, COVER_SIZE, POSTER_SIZE } from "./shared";

// Cover photo (Photo style strip) and poster artwork (Poster style) of a
// Wallet card. The client uploads a file or picks an image found on the
// project's website; the server crops it once and stores the crop under a
// hashed key, so the pass builder only ever reads small, fixed-size files.

export type CardImageKind = "cover" | "poster";

const SIZES = { cover: COVER_SIZE, poster: POSTER_SIZE } as const;
const TIMEOUT_MS = 8000;
const UA = "Mozilla/5.0 (compatible; AliSamadiLoyalty/1.0; +https://www.alisamadii.com)";
const PAGE_BYTES = 1_500_000;
export const SITE_IMAGES_MAX = 40;
const SITE_PAGES_MAX = 6;

// ─── Crop + store ───────────────────────────────────────────────

/** The stored crop: upright (EXIF applied then dropped), center crop to the kind's size, JPEG. */
export async function cropCardImage(kind: CardImageKind, source: Buffer | Uint8Array): Promise<Buffer> {
  const bad = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
  let upright: Buffer;
  let width: number;
  try {
    const out = await sharp(source, { limitInputPixels: 60_000_000 }).rotate().toBuffer({ resolveWithObject: true });
    upright = out.data;
    width = out.info.width;
  } catch {
    throw bad("That file isn't a photo we can read. Use a JPG, PNG or WebP.");
  }
  if (width < CARD_IMAGE_MIN_WIDTH) {
    throw bad(`That photo is too small (${width} px wide). Use one at least ${CARD_IMAGE_MIN_WIDTH} px wide.`);
  }
  return sharp(upright)
    .resize({ ...SIZES[kind], fit: "cover", position: "centre" })
    .flatten({ background: "#FFFFFF" })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

export const cardImageKey = (projectId: string, kind: CardImageKind, crop: Buffer) =>
  `loyalty/${projectId}/${kind}-${createHash("sha1").update(crop).digest("hex").slice(0, 16)}.jpg`;

/** Crop and store. The hash in the key makes the object immutable. */
export async function saveCardImage(input: { projectId: string; kind: CardImageKind; source: Buffer | Uint8Array }) {
  const crop = await cropCardImage(input.kind, input.source);
  const key = cardImageKey(input.projectId, input.kind, crop);
  await putObject(key, new Uint8Array(crop), "image/jpeg", { cacheControl: "public, max-age=31536000, immutable" });
  images.set(key, crop);
  return key;
}

/** The raw file the browser uploaded (presignImage), removed once read. */
export async function takeRawUpload(key: string): Promise<Buffer> {
  const url = publicObjectUrl(key);
  const res = url ? await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null) : null;
  if (!res?.ok) throw new TRPCError({ code: "BAD_REQUEST", message: "The upload didn't arrive. Try again." });
  const buf = Buffer.from(await res.arrayBuffer());
  void deleteObject(key).catch(() => {});
  return buf;
}

/** Stored crops (never the raw uploads) under a project that nothing points to anymore. */
export const staleCardImages = (projectId: string, keys: string[], keep: (string | null | undefined)[]) => {
  const crop = new RegExp(`^loyalty/${projectId}/(cover|poster)-[0-9a-f]{16}\\.jpg$`);
  return keys.filter((k) => crop.test(k) && !keep.includes(k));
};

/** Delete replaced crops. `keep` = the published and the draft keys. Best effort: the next change sweeps again. */
export async function sweepCardImages(projectId: string, keep: (string | null | undefined)[]) {
  try {
    const objects = await listAllObjects(`loyalty/${projectId}/`);
    await Promise.all(staleCardImages(projectId, objects.map((o) => o.key), keep).map((k) => deleteObject(k)));
  } catch (error) {
    console.error("[loyalty] card image sweep failed", projectId, error);
  }
}

const images = new LRUCache<string, Buffer>({ max: 60, maxSize: 40_000_000, sizeCalculation: (b) => b.length || 1 });

/** A stored crop for the pass builder (kept in memory: the same file goes on every member's pass). */
export async function cardImage(key: string | null): Promise<Buffer | null> {
  if (!key) return null;
  const hit = images.get(key);
  if (hit) return hit;
  const url = publicObjectUrl(key);
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    images.set(key, buf);
    return buf;
  } catch {
    return null;
  }
}

// ─── Remote fetch guard (the URLs come from a website we don't control) ───

const v4Private = (ip: string) => {
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
};

/** Loopback, private, link-local, CGNAT, multicast and the IPv6 forms of them. */
export const isPrivateAddress = (ip: string): boolean => {
  const v = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(v) === 4) return v4Private(v);
  if (isIP(v) !== 6) return true;
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return v4Private(mapped[1]!);
  return v === "::" || v === "::1" || v.startsWith("::ffff:") || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff") || v.startsWith("64:ff9b:");
};

/** A URL we are willing to request by its shape alone: https, a real host name, default port. */
export const isPublicHttpsUrl = (raw: string): boolean => {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, ""))) return false;
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(host)) return false;
  return true;
};

/** Shape check plus DNS: every address the host resolves to must be public. */
async function assertPublic(url: string) {
  if (!isPublicHttpsUrl(url)) throw new Error("blocked url");
  const addrs = await lookup(new URL(url).hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("blocked host");
}

/** GET with every redirect hop re-checked and the body capped. Null on any failure. */
async function guardedGet(url: string, accept: string, maxBytes: number): Promise<{ body: Buffer; type: string; url: string } | null> {
  try {
    let current = url;
    for (let hop = 0; hop < 4; hop++) {
      await assertPublic(current);
      const res = await fetch(current, { headers: { "user-agent": UA, accept }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        if (!next) return null;
        current = new URL(next, current).toString();
        continue;
      }
      if (!res.ok || !res.body) return null;
      if (Number(res.headers.get("content-length") ?? 0) > maxBytes) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > maxBytes) return null;
        chunks.push(chunk);
      }
      return { body: Buffer.concat(chunks), type: res.headers.get("content-type") ?? "", url: current };
    }
    return null;
  } catch {
    return null;
  }
}

/** An image from the client's website, or a BAD_REQUEST the dialog can show. */
export async function fetchRemoteImage(url: string): Promise<Buffer> {
  const res = await guardedGet(url, "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", CARD_IMAGE_MAX_BYTES);
  if (!res || (res.type && !/^image\//i.test(res.type))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Couldn't load that image from your website. Upload the file instead." });
  }
  return res.body;
}

// ─── Pick from your website ─────────────────────────────────────

const SKIP_IMAGE = /(\.svg|\.gif|\.ico)(\?|$)|sprite|favicon|logo|icon|avatar|badge|pixel|placeholder|data:/i;
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find((v) => v !== undefined);
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"').trim();

/** The widest candidate of a srcset ("a.jpg 400w, b.jpg 1200w"). */
const widest = (srcset: string) =>
  srcset
    .split(",")
    .map((part) => part.trim().split(/\s+/))
    .map(([u, d]) => ({ u: u ?? "", w: d?.endsWith("w") ? parseInt(d, 10) : d?.endsWith("x") ? parseFloat(d) * 1000 : 0 }))
    .sort((a, b) => b.w - a.w)[0]?.u;

/** Image URLs in a page's HTML, biggest-looking first: og:image, then <img> / <source> (srcset's widest). Absolute https, deduped. */
export const imagesInHtml = (html: string, pageUrl: string): string[] => {
  const found: string[] = [];
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = attr(m[0], "property") ?? attr(m[0], "name");
    if (key && /^(og:image(:secure_url)?|twitter:image)$/i.test(key)) found.push(attr(m[0], "content") ?? "");
  }
  for (const m of html.matchAll(/<(?:img|source)\b[^>]*>/gi)) {
    const set = attr(m[0], "srcset") ?? attr(m[0], "data-srcset");
    const src = (set && widest(decode(set))) || attr(m[0], "src") || attr(m[0], "data-src");
    if (src) found.push(src);
  }
  for (const m of html.matchAll(/background(?:-image)?\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/gi)) found.push(m[1]!);
  const out = new Set<string>();
  for (const raw of found) {
    const value = decode(raw);
    if (!value || SKIP_IMAGE.test(value)) continue;
    try {
      const u = new URL(value, pageUrl);
      u.hash = "";
      if (isPublicHttpsUrl(u.toString())) out.add(u.toString());
    } catch {
      // not a URL
    }
  }
  return [...out];
};

const SKIP_PAGE = /\.(png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|mp3|css|js|xml|json|txt|woff2?)$/i;

/** Same-site pages linked from a page (menu, gallery, about first). */
export const pagesInHtml = (html: string, pageUrl: string): string[] => {
  const base = new URL(pageUrl);
  const host = (h: string) => h.replace(/^www\./, "");
  const out = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) {
    try {
      const u = new URL(decode(m[1]!), base);
      u.hash = "";
      u.search = "";
      if (u.protocol !== "https:" || host(u.hostname) !== host(base.hostname) || SKIP_PAGE.test(u.pathname)) continue;
      if (u.pathname.replace(/\/+$/, "") === base.pathname.replace(/\/+$/, "")) continue;
      out.add(u.toString());
    } catch {
      // not a URL
    }
  }
  const score = (p: string) => (/(gallery|photos?|menu|about|services?|work|portfolio)/i.test(p) ? 0 : /(blog|news|privacy|terms|cart|login|account)/i.test(p) ? 2 : 1);
  return [...out].sort((a, b) => score(new URL(a).pathname) - score(new URL(b).pathname));
};

const scans = new LRUCache<string, string[]>({ max: 200, ttl: 10 * 60_000 });

/** Photos found on the client's website (home page + a few linked pages). Empty when the site can't be read. */
export async function siteImages(websiteUrl: string | null): Promise<string[]> {
  const raw = websiteUrl?.trim();
  if (!raw) return [];
  const home = /^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, "https:") : `https://${raw}`;
  const cached = scans.get(home);
  if (cached) return cached;
  const first = await guardedGet(home, "text/html,application/xhtml+xml", PAGE_BYTES);
  if (!first) return [];
  const html = first.body.toString("utf8");
  const out = new Set(imagesInHtml(html, first.url));
  const pages = pagesInHtml(html, first.url).slice(0, SITE_PAGES_MAX - 1);
  const more = await Promise.all(pages.map((p) => guardedGet(p, "text/html,application/xhtml+xml", PAGE_BYTES)));
  for (const page of more) {
    if (!page) continue;
    for (const u of imagesInHtml(page.body.toString("utf8"), page.url)) out.add(u);
  }
  const list = [...out].slice(0, SITE_IMAGES_MAX);
  scans.set(home, list);
  return list;
}
