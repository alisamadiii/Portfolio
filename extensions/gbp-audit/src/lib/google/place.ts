// Parses the place array Google Maps embeds in its pages and in
// /maps/preview/place responses. Indices were mapped against real payloads
// (see __fixtures__). Every getter is defensive: a missing or reshaped field
// becomes null and the UI shows "—".

export type HoursDay = { day: string; text: string };
export type AttributeGroup = { id: string; label: string; items: string[] };
export type ServiceGroup = { category: string; services: string[] };

export type Place = {
  name: string;
  categories: string[];
  address: string | null;
  addressLines: string[];
  website: string | null;
  phone: string | null;
  phoneE164: string | null;
  rating: number | null;
  reviewCount: number | null;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  kgId: string | null;
  featureId: string | null;
  cid: string | null;
  profileId: string | null;
  claimed: boolean;
  hours: HoursDay[] | null;
  openNow: string | null;
  attributes: AttributeGroup[];
  /** Services by category. Google only sends these to signed-in sessions. */
  services: ServiceGroup[];
  reviewsUrl: string | null;
  photo: string | null;
};

type Json = unknown;

/** Safe nested read: at(x, 4, 7) === x?.[4]?.[7] for arrays only. */
export function at(value: Json, ...path: number[]): Json {
  let cur = value;
  for (const i of path) {
    if (!Array.isArray(cur)) return undefined;
    cur = cur[i];
  }
  return cur;
}

const str = (v: Json) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: Json) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Google prefixes JSON responses with `)]}'` + newline. */
export function stripXssi(text: string): string {
  return text.startsWith(")]}'") ? text.slice(text.indexOf("\n") + 1) : text;
}

/** Feature id "0x88e5…:0x9fb4…" → decimal CID (the second half). */
export function cidFromFeatureId(featureId: string | null): string | null {
  const hex = featureId?.split(":")[1];
  if (!hex || !/^0x[0-9a-f]+$/i.test(hex)) return null;
  return BigInt(hex).toString();
}

function parseHours(p: Json): HoursDay[] | null {
  const pick = [at(p, 203, 0), at(p, 184, 204, 0), at(p, 182, 204, 0)].find((d) => Array.isArray(d) && d.length);
  const days = pick;
  if (!Array.isArray(days) || !days.length) return null;
  const out: HoursDay[] = [];
  for (const d of days) {
    const day = str(at(d, 0));
    const ranges = at(d, 3);
    if (!day || !Array.isArray(ranges)) continue;
    const text = ranges
      .map((r) => str(at(r, 0)))
      .filter(Boolean)
      .join(", ")
      .replace(/ /g, " ");
    out.push({ day, text: text || "—" });
  }
  return out.length ? out : null;
}

function parseAttributes(p: Json): AttributeGroup[] {
  const groups = at(p, 100, 1);
  if (!Array.isArray(groups)) return [];
  const out: AttributeGroup[] = [];
  for (const g of groups) {
    const id = str(at(g, 0));
    const label = str(at(g, 1));
    const rows = at(g, 2);
    if (!id || !label || !Array.isArray(rows)) continue;
    const items = rows
      .map((r) => str(at(r, 1)))
      .filter((s): s is string => !!s);
    if (items.length) out.push({ id, label, items });
  }
  return out;
}

/**
 * p[125][0] = sections; the owner's services list is the one with [4] === 4
 * (booking-partner lists are type 5 and can come first). Each group:
 * [[categoryName], [[[serviceName, …], …]]].
 */
function parseServices(p: Json): ServiceGroup[] {
  const sections = at(p, 125, 0);
  if (!Array.isArray(sections) || !sections.length) return [];
  const main = sections.find((sec) => at(sec, 4) === 4) ?? sections[0];
  const groups = at(main, 1);
  if (!Array.isArray(groups)) return [];
  const out: ServiceGroup[] = [];
  for (const g of groups) {
    const category = str(at(g, 0, 0));
    const items = at(g, 1, 0);
    if (!category || !Array.isArray(items)) continue;
    const services = items.map((it) => str(at(it, 0, 0))).filter((x): x is string => !!x);
    if (services.length) out.push({ category, services });
  }
  return out;
}

/** CID: from the feature id; older payloads also carry it in a few links. */
function parseCid(p: Json, featureId: string | null): string | null {
  const fromFid = cidFromFeatureId(featureId);
  if (fromFid) return fromFid;
  for (const u of [at(p, 126, 4), at(p, 126, 5), at(p, 122, 1, 0, 8, 0)]) {
    const s = str(u);
    if (!s) continue;
    try {
      const cid = new URL(s).searchParams.get("ludocid");
      if (cid) return cid;
    } catch {
      /* not a URL */
    }
  }
  return str(at(p, 37, 0, 0, 29, 1)) ?? str(at(p, 37, 0, 1, 29, 1));
}

function parsePhone(p: Json): { phone: string | null; e164: string | null } {
  return { phone: str(at(p, 178, 0, 0)), e164: str(at(p, 178, 0, 3)) };
}

/** `p` = the place array (payload[6] of a place response). */
export function parsePlaceArray(p: Json): Place | null {
  const name = str(at(p, 11));
  if (!name) return null;
  const categories = (Array.isArray(at(p, 13)) ? (at(p, 13) as Json[]) : [])
    .map(str)
    .filter((c): c is string => !!c);
  const addressLines = (Array.isArray(at(p, 2)) ? (at(p, 2) as Json[]) : [])
    .map(str)
    .filter((l): l is string => !!l);
  const featureId = str(at(p, 10));
  const { phone, e164 } = parsePhone(p);
  return {
    name,
    categories,
    address: str(at(p, 39)) ?? (addressLines.length ? addressLines.join(", ") : null),
    addressLines,
    website: str(at(p, 7, 0)),
    phone,
    phoneE164: e164,
    rating: num(at(p, 4, 7)),
    reviewCount: num(at(p, 4, 8)),
    lat: num(at(p, 9, 2)),
    lng: num(at(p, 9, 3)),
    placeId: str(at(p, 78)),
    kgId: str(at(p, 89)),
    featureId,
    cid: parseCid(p, featureId),
    profileId: str(at(p, 181, 5)) ?? str(at(p, 227, 0, 5)),
    // Unclaimed listings carry the "Own this business?" block at 49.
    claimed: at(p, 49) == null,
    hours: parseHours(p),
    openNow: str(at(p, 203, 1, 4, 0))?.replace(/ /g, " ") ?? null,
    attributes: parseAttributes(p),
    services: parseServices(p),
    reviewsUrl: str(at(p, 4, 3, 0)),
    photo: str(at(p, 72, 0, 0, 6, 0)),
  };
}

/** Full response text of /maps/preview/place (or APP_INITIALIZATION_STATE[3][6]). */
export function parsePlacePayload(text: string): Place | null {
  try {
    return parsePlaceArray(at(JSON.parse(stripXssi(text)), 6));
  } catch {
    return null;
  }
}
