// Reads reviews out of Google's reviews dialog (search.google.com/local/reviews
// → google.com/search with the dialog open). DOM mapped 2026-12: each review is
// div[data-id][jsname=ShBeI]; stars are 5 svgs, filled = gold path.

export type Review = {
  id: string;
  author: string;
  authorMeta: string;
  localGuide: boolean;
  authorReviews: number | null;
  authorPhotos: number | null;
  rating: number | null;
  when: string;
  edited: boolean;
  /** Approximate date from the relative time ("2 weeks ago"). */
  approxDate: string | null;
  text: string;
  photos: number;
  ownerReply: string | null;
  ownerReplyWhen: string | null;
};

export const REVIEW_SELECTOR = "div[data-id][jsname=ShBeI]";

const UNITS: Record<string, number> = {
  minute: 1 / 1440,
  hour: 1 / 24,
  day: 1,
  week: 7,
  month: 30.44,
  year: 365.25,
};

/** "2 weeks ago" / "a month ago" / "Edited 3 years ago" → days back, null if unknown. */
export function relativeDays(s: string): number | null {
  const m = s.toLowerCase().match(/(an?|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/);
  if (!m) return null;
  const n = m[1] === "a" || m[1] === "an" ? 1 : Number(m[1]);
  return n * UNITS[m[2]!]!;
}

export function approxDate(when: string, now = new Date()): string | null {
  const d = relativeDays(when);
  if (d == null) return null;
  return new Date(now.getTime() - d * 86400000).toISOString().slice(0, 10);
}

function isGold(fill: string | null): boolean {
  const m = fill?.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h!, 16));
  return r! > 180 && g! > 120 && b! < 120;
}

function starCount(el: Element): number | null {
  const label = el.querySelector('[aria-label*="out of 5"], [aria-label^="Rated"]')?.getAttribute("aria-label");
  const fromLabel = label?.match(/([\d.]+)/)?.[1];
  if (fromLabel) return Number(fromLabel);
  const svgs = [...el.querySelectorAll("svg")].filter((s) => s.querySelector("path")?.getAttribute("d")?.startsWith("M6 .6"));
  if (svgs.length !== 5) return null;
  return svgs.filter((s) => isGold(s.querySelector("path")!.getAttribute("fill"))).length;
}

function visibleText(el: Element): string {
  const it = (el as HTMLElement).innerText;
  return (typeof it === "string" ? it : (el.textContent ?? "")).trim();
}

const num = (s: string | undefined) => (s ? Number(s.replace(/\D/g, "")) : null);

export function parseReview(el: Element, now = new Date()): Review {
  const id = el.getAttribute("data-id") ?? "";
  const optionsLabel = el.querySelector('[aria-label^="Review options for review by "]')?.getAttribute("aria-label");
  const author =
    optionsLabel?.replace("Review options for review by ", "").trim() ??
    el.querySelector('[role="img"][aria-label]')?.getAttribute("aria-label") ??
    "";
  // Author line: "Local Guide · 25 reviews · 23 photos"
  const metaEl = el.querySelector("a span div:last-child div:last-child") ?? null;
  const headerText = (el.querySelector("a")?.textContent ?? "").replace(author, "").trim();
  const authorMeta = (metaEl?.textContent?.trim() || headerText).replace(/\s+/g, " ");
  const timeEl = [...el.querySelectorAll("span")].find((s) => /\bago$/i.test(s.textContent?.trim() ?? ""));
  const when = (timeEl?.textContent ?? "").trim();

  // Body: the expanded text block. Prefer the longest text block outside the owner reply.
  const reply = findOwnerReply(el);
  const blocks = [...el.querySelectorAll("div")]
    .filter((d) => d.children.length === 0 || [...d.children].every((c) => c.tagName === "SPAN" || c.tagName === "BR" || c.tagName === "A"))
    .filter((d) => !reply?.el.contains(d) && !d.closest("a, ul, [role=menu], g-scrolling-carousel, button"))
    // innerText: keeps line breaks and is empty for hidden tooltips ("Hover to react").
    .map((d) => visibleText(d))
    .filter((t) => t && t !== author && t !== when && t !== authorMeta && !/^(More|Less|New)$/.test(t) && !/^(Report (review|owner response)|Hover to react)/.test(t));
  const text = (blocks.sort((a, b) => b.length - a.length)[0] ?? "").replace(/\s*…\s*More$/, "");

  return {
    id,
    author,
    authorMeta,
    localGuide: /Local Guide/i.test(authorMeta),
    authorReviews: num(authorMeta.match(/([\d,]+)\s+reviews?/i)?.[1]),
    authorPhotos: num(authorMeta.match(/([\d,]+)\s+photos?/i)?.[1]),
    rating: starCount(el),
    when: when.replace(/^Edited\s+/i, ""),
    edited: /^Edited/i.test(when),
    approxDate: approxDate(when, now),
    text,
    photos: el.querySelectorAll('[role="listitem"] img').length,
    ownerReply: reply?.text ?? null,
    ownerReplyWhen: reply?.when ?? null,
  };
}

/** Owner reply block: labelled "<Business> (Owner)" (older UI: "Response from the owner"). */
function findOwnerReply(el: Element): { el: Element; text: string; when: string | null } | null {
  const label = [...el.querySelectorAll("span, div")].find((n) => {
    const t = n.children.length === 0 ? (n.textContent?.trim() ?? "") : "";
    return /\(Owner\)$/.test(t) || /^Response from the owner/i.test(t);
  });
  if (!label) return null;
  // Climb until the block holds the reply text as well as the label + time.
  let box: Element = label;
  for (let i = 0; i < 5 && box.parentElement && box.parentElement !== el; i++) {
    box = box.parentElement;
    const rest = (box.textContent ?? "").replace(label.textContent ?? "", "").replace(/(Edited\s+)?(an?|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/i, "");
    if (rest.trim().length > 15) break;
  }
  const full = visibleText(box).replace(label.textContent?.trim() ?? "", "").trim();
  const whenMatch = full.match(/(an?|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/i);
  const text = full
    .replace(/^Response from the owner/i, "")
    .replace(/^(Edited\s+)?/i, "")
    .replace(whenMatch?.[0] ?? "", "")
    .replace(/^[\s·]+/, "")
    .replace(/\s*…\s*More$/, "")
    .trim();
  return { el: box, text, when: whenMatch?.[0] ?? null };
}

export function readHeader(doc: Document): { rating: number | null; total: number | null } {
  const totalEl = [...doc.querySelectorAll("span")].find((s) => /^[\d,]+ reviews?$/.test(s.textContent?.trim() ?? ""));
  const total = totalEl ? Number(totalEl.textContent!.replace(/\D/g, "")) : null;
  let rating: number | null = null;
  let n: Element | null = totalEl ?? null;
  for (let i = 0; i < 4 && n && rating == null; i++) {
    n = n.parentElement;
    const m = n?.textContent?.match(/^\s*(\d[.,]\d)/);
    if (m) rating = Number(m[1]!.replace(",", "."));
  }
  return { rating, total };
}

/** Clicks every "More" in reviews and owner replies so text isn't truncated. */
export function expandAll(doc: Document) {
  doc.querySelectorAll<HTMLElement>(`${REVIEW_SELECTOR} a[role=button][aria-label^="Read more"], ${REVIEW_SELECTOR} a[role=button]`).forEach((a) => {
    if (/^More$/i.test(a.textContent?.trim() ?? "")) a.click();
  });
}

export function scrollerFor(doc: Document): HTMLElement | null {
  let el: HTMLElement | null = doc.querySelector(REVIEW_SELECTOR);
  while (el && !(el.scrollHeight > el.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  return el;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sorts by newest, scrolls until `expected` (or `max`) reviews are loaded or the
 * list stops growing, then parses them all.
 */
export async function collectReviews(
  doc: Document,
  opts: { expected: number; max: number; onProgress?: (n: number) => void }
): Promise<{ header: ReturnType<typeof readHeader>; reviews: Review[] }> {
  const start = Date.now();
  while (!doc.querySelector(REVIEW_SELECTOR) && Date.now() - start < 20000) await sleep(400);
  doc.querySelector<HTMLElement>('[data-sort="2"]')?.click();
  await sleep(2500);
  let last = -1;
  let stale = 0;
  for (;;) {
    const n = doc.querySelectorAll(REVIEW_SELECTOR).length;
    opts.onProgress?.(n);
    if (n >= Math.min(opts.expected, opts.max)) break;
    stale = n === last ? stale + 1 : 0;
    if (stale > 12) break; // ~10s without new reviews
    last = n;
    const sc = scrollerFor(doc);
    if (sc) sc.scrollTo(0, sc.scrollHeight);
    else doc.querySelectorAll(REVIEW_SELECTOR)[n - 1]?.scrollIntoView();
    await sleep(800);
  }
  expandAll(doc);
  await sleep(800);
  const now = new Date();
  const reviews = [...doc.querySelectorAll(REVIEW_SELECTOR)].slice(0, opts.max).map((el) => parseReview(el, now));
  return { header: readHeader(doc), reviews };
}
