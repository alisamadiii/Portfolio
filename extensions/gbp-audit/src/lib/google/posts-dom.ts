// Reads Google posts ("Updates") from the knowledge panel posts view
// (google.com/search?kgmid=…#lpstate=pid:-1). DOM mapped 2026-12: each post is
// article[data-post-id]; the body sits in [data-post-type].

import { approxDate } from "./reviews-dom";

export type Post = {
  id: string;
  /** As shown: "Apr 23, 2024" or "2 weeks ago". */
  when: string;
  date: string | null;
  text: string;
  postType: string | null;
  cta: string | null;
  ctaUrl: string | null;
  images: number;
};

export const POST_SELECTOR = "article[data-post-id]";
const DATE_RE = /^([A-Z][a-z]{2} \d{1,2}, \d{4}|(an?|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago)$/;

function visibleText(el: Element): string {
  const it = (el as HTMLElement).innerText;
  return (typeof it === "string" ? it : (el.textContent ?? "")).trim();
}

export function toIsoDate(when: string, now = new Date()): string | null {
  const abs = Date.parse(when);
  if (!Number.isNaN(abs) && /\d{4}/.test(when)) {
    const d = new Date(abs);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return approxDate(when, now);
}

export function parsePost(el: Element, now = new Date()): Post {
  const when = [...el.querySelectorAll("div, span")].map((d) => (d.children.length ? "" : (d.textContent ?? "").trim())).find((t) => DATE_RE.test(t)) ?? "";
  const body = el.querySelector("[data-post-type]");
  const text = body
    ? [...body.querySelectorAll("span")]
        .filter((s) => !s.querySelector("span"))
        .map(visibleText)
        .filter((t) => t && !/^(\(Original\)|\(Translated by Google\)|More|Less)$/.test(t))
        .sort((a, b) => b.length - a.length)[0] ?? ""
    : "";
  const link = [...el.querySelectorAll<HTMLAnchorElement>("a[href]")].find((a) => visibleText(a) && !/share/i.test(a.getAttribute("aria-label") ?? ""));
  return {
    id: el.getAttribute("data-post-id") ?? "",
    when,
    date: toIsoDate(when, now),
    text,
    postType: body?.getAttribute("data-post-type") ?? null,
    cta: link ? visibleText(link) : null,
    ctaUrl: link?.href ?? null,
    // First image is the business avatar in the post header.
    images: Math.max(0, el.querySelectorAll("img").length - 1),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function scroller(doc: Document): HTMLElement | null {
  let el: HTMLElement | null = doc.querySelector(POST_SELECTOR);
  while (el && !(el.scrollHeight > el.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  return el;
}

export async function collectPosts(doc: Document, opts: { max: number; onProgress?: (n: number) => void }): Promise<Post[]> {
  const start = Date.now();
  while (!doc.querySelector(POST_SELECTOR) && Date.now() - start < 15000) await sleep(400);
  let last = -1;
  let stale = 0;
  for (;;) {
    const n = doc.querySelectorAll(POST_SELECTOR).length;
    opts.onProgress?.(n);
    if (n >= opts.max) break;
    stale = n === last ? stale + 1 : 0;
    if (stale > 6) break;
    last = n;
    const sc = scroller(doc);
    if (sc) sc.scrollTo(0, sc.scrollHeight);
    await sleep(1200);
  }
  doc.querySelectorAll<HTMLElement>(`${POST_SELECTOR} [role=button]`).forEach((b) => {
    if (/^More$/.test(b.textContent?.trim() ?? "")) b.click();
  });
  await sleep(600);
  const now = new Date();
  // Posts can repeat (pinned + list): keep the first of each id.
  const seen = new Set<string>();
  return [...doc.querySelectorAll(POST_SELECTOR)]
    .map((el) => parsePost(el, now))
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .slice(0, opts.max);
}
