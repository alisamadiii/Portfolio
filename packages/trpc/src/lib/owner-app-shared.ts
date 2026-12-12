// Owner app (iOS): pure helpers, no server imports (tested in owner-app.test.ts).

const FALLBACK_TZ = "America/New_York";

/** A valid IANA zone, else the agency's. */
export const safeTimeZone = (tz: string | null | undefined): string => {
  if (!tz) return FALLBACK_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return FALLBACK_TZ;
  }
};

const partsIn = (date: Date, tz: string) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
};

/** The zone's offset from UTC at `date`, in ms (positive east of UTC). */
const offsetMs = (date: Date, tz: string) => {
  const p = partsIn(date, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000;
};

/** Local midnight of `now`'s calendar day in `tz`, as a UTC instant. */
export const startOfDayIn = (tz: string | null | undefined, now: Date = new Date()): Date => {
  const zone = safeTimeZone(tz);
  const p = partsIn(now, zone);
  const midnightAsUtc = Date.UTC(p.y, p.m - 1, p.d);
  // Two passes so a DST change at midnight still lands on the right instant.
  let guess = midnightAsUtc - offsetMs(new Date(midnightAsUtc), zone);
  guess = midnightAsUtc - offsetMs(new Date(guess), zone);
  return new Date(guess);
};

/** The project chip label: the whole name when short, else the first word(s) that fit. */
export const shortName = (name: string | null | undefined, max = 14): string => {
  const full = (name ?? "").replace(/\s+/g, " ").trim();
  if (!full) return "Business";
  if (full.length <= max) return full;
  const words = full.split(" ");
  let out = words[0] ?? full;
  for (const w of words.slice(1)) {
    if (`${out} ${w}`.length > max) break;
    out = `${out} ${w}`;
  }
  return out.length > max ? out.slice(0, max).trimEnd() : out;
};

/** Bare host of a stored website URL ("https://acme.com/x" → "acme.com"), or null. */
export const hostOf = (url: string | null | undefined): string | null => {
  if (!url) return null;
  const raw = url.trim();
  if (!raw) return null;
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
};
