import { parsePlacePayload, type Place } from "./place";

const INIT_KEY = "window.APP_INITIALIZATION_STATE=";

/** Reads APP_INITIALIZATION_STATE out of a Maps HTML document. */
export function readInitState(html: string): unknown {
  const start = html.indexOf(INIT_KEY);
  if (start < 0) return null;
  const end = html.indexOf("window.APP_FLAGS", start);
  if (end < 0) return null;
  const code = html.substring(start + INIT_KEY.length, end).trim().replace(/;$/, "");
  try {
    return JSON.parse(code);
  } catch {
    return null;
  }
}

/** The <link href="/maps/preview/place?..."> Maps puts in a place page's head. */
export function readPreviewUrl(html: string): string | null {
  const m = html.match(/<link[^>]+href="([^"]*\/maps\/preview\/place[^"]*)"/);
  return m?.[1] ? m[1].replace(/&amp;/g, "&") : null;
}

export type PlaceResult = { place: Place; payload: string };

/** Feature id from a Maps URL ("!1s0x…:0x…"). */
export function featureIdFromUrl(url: string): string | null {
  return url.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? null;
}

/**
 * Canonical place URL. URLs Maps builds while browsing a search carry the
 * search context and don't load the place's data; the bare feature id does.
 */
export function canonicalPlaceUrl(url: string, origin: string): string {
  const fid = featureIdFromUrl(url);
  if (!fid) return url;
  const hl = new URL(url, origin).searchParams.get("hl");
  return `${origin}/maps/place/data=!4m2!3m1!1s${fid}${hl ? `?hl=${hl}` : ""}`;
}

const cache = new Map<string, Promise<PlaceResult | null>>();

/**
 * Loads a Maps place URL (same origin as the page) and parses its place data:
 * the payload embedded in APP_INITIALIZATION_STATE[3][6] when present, else the
 * preview request the page links to.
 */
export function fetchPlace(url: string, origin = location.origin): Promise<PlaceResult | null> {
  const target = canonicalPlaceUrl(url, origin);
  const key = target;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async () => {
    const res = await fetch(target, { credentials: "include" });
    const html = await res.text();
    const state = readInitState(html) as unknown[] | null;
    const embedded = (state?.[3] as unknown[] | undefined)?.[6];
    if (typeof embedded === "string" && embedded.length > 5) {
      const place = parsePlacePayload(embedded);
      if (place) return { place, payload: embedded };
    }
    const preview = readPreviewUrl(html);
    if (!preview) return null;
    const payload = await (await fetch(new URL(preview, origin), { credentials: "include" })).text();
    const place = parsePlacePayload(payload);
    return place ? { place, payload } : null;
  })().catch(() => null);
  cache.set(key, job);
  // Failed lookups can be retried later.
  job.then((r) => r || cache.delete(key));
  return job;
}
