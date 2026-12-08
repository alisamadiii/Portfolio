import { fetchPlace } from "../lib/google/fetch-place";
import type { Place } from "../lib/google/place";
import { openReport } from "../lib/messages";
import { newId, saveAudit } from "../lib/storage";

export type ScanRow = { rank: number; url: string; name: string; sponsored: boolean; place: Place | null };
export type LocalScanData = { query: string; location: string | null; rows: ScanRow[] };

const MAX_RESULTS = 20;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function isSponsored(card: Element): boolean {
  return (
    !!card.querySelector('[aria-label="Sponsored"], [aria-label="Why this ad?"]') ||
    !!card.querySelector('a[href*="/aclk?"]')
  );
}

export function mapsCards(): Element[] {
  return [...document.querySelectorAll('[role="feed"] [role="article"]')].filter((c) =>
    c.querySelector('a[href*="/maps/place/"]')
  );
}

/** Scrolls the results feed until it holds `max` organic results or stops growing. */
export async function loadResults(max: number, onProgress: (n: number) => void) {
  const feed = document.querySelector('[role="feed"]');
  if (!feed) return;
  let last = -1;
  let same = 0;
  while (same < 4) {
    const organic = mapsCards().filter((c) => !isSponsored(c)).length;
    onProgress(organic);
    if (organic >= max || feed.querySelector(".HlvSq, .m6QErb.tLjsW")) break; // "end of list" marker
    same = organic === last ? same + 1 : 0;
    last = organic;
    feed.scrollTo(0, feed.scrollHeight);
    await sleep(1200);
  }
  feed.scrollTo(0, 0);
}

function queryFromUrl(): string {
  const m = location.pathname.match(/\/maps\/search\/([^/]+)/);
  return m?.[1] ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
}

/** Compare every organic result of the current Maps search. Ads are listed but not ranked. */
export async function runMapsLocalScan(onProgress: (msg: string) => void) {
  onProgress("Loading results");
  await loadResults(MAX_RESULTS, (n) => onProgress(`Loading results (${n})`));
  const cards = mapsCards();
  let rank = 0;
  const base = cards.map((c) => {
    const a = c.querySelector<HTMLAnchorElement>('a[href*="/maps/place/"]')!;
    const sponsored = isSponsored(c);
    return { url: a.href, name: a.getAttribute("aria-label") ?? "", sponsored, rank: sponsored ? 0 : ++rank };
  });
  const organic = base.filter((b) => !b.sponsored).slice(0, MAX_RESULTS);
  const keep = base.filter((b) => b.sponsored || organic.includes(b));
  let done = 0;
  const rows: ScanRow[] = await Promise.all(
    keep.map(async (b, i) => {
      await sleep(i * 250);
      const r = await fetchPlace(b.url);
      onProgress(`Reading profiles ${++done}/${keep.length}`);
      return { ...b, place: r?.place ?? null };
    })
  );
  const id = newId();
  await saveAudit<LocalScanData>({
    id,
    kind: "local-scan",
    createdAt: Date.now(),
    sourceUrl: location.href,
    place: null,
    data: { query: queryFromUrl(), location: null, rows },
  });
  await openReport(`/local-scan/${id}`);
}
