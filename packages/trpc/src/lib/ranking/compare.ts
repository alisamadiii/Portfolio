// Ranking › Compare listings: every listing site checked against the master
// business details (hub_project). Pure and client-safe: the router computes
// progress with it and the hub pop-up renders the same states.

export const COMPARE_FIELDS = [
  { id: "name", label: "Name" },
  { id: "phone", label: "Phone" },
  { id: "website", label: "Website" },
  { id: "category", label: "Category" },
  { id: "shortBio", label: "Short bio", limit: "Most sites: 160 characters" },
  { id: "description", label: "Description", limit: "Google: 750 characters" },
  { id: "hours", label: "Hours" },
  { id: "serviceArea", label: "Service area" },
  { id: "logo", label: "Logo" },
] as const;

export type CompareField = (typeof COMPARE_FIELDS)[number]["id"];
export type CompareValues = Partial<Record<CompareField, string | null>>;

/** same · different · wrong (phone/website only) · missing (site has the field, empty) · na (site has no such field, or no master value). */
export type CompareState = "same" | "different" | "wrong" | "missing" | "na";

export type ListingSite = {
  id: string;
  name: string;
  /** Letters on the logo square. */
  mono: string;
  /** Brand colors of the logo square (brand marks, not hub colors). */
  logoBg: string;
  logoFg: string;
  fields: readonly CompareField[];
  /** Where the agency edits the listing. */
  homeUrl?: string;
};

const ALL: readonly CompareField[] = COMPARE_FIELDS.map((f) => f.id);
const except = (...drop: CompareField[]) => ALL.filter((f) => !drop.includes(f));

/** Google's column comes from the Business Profile sync; the rest are pasted. */
export const GOOGLE_SITE: ListingSite = {
  id: "google",
  name: "Google",
  mono: "G",
  logoBg: "#4285F4",
  logoFg: "#FFFFFF",
  fields: except("shortBio", "logo"),
  homeUrl: "https://business.google.com/",
};

export const LISTING_SITES: readonly ListingSite[] = [
  { id: "yelp", name: "Yelp", mono: "Y", logoBg: "#D32323", logoFg: "#FFFFFF", fields: except("shortBio"), homeUrl: "https://biz.yelp.com/" },
  { id: "facebook", name: "Facebook", mono: "f", logoBg: "#1877F2", logoFg: "#FFFFFF", fields: ALL, homeUrl: "https://www.facebook.com/" },
  { id: "apple-maps", name: "Apple Maps", mono: "", logoBg: "#1D1D1F", logoFg: "#FFFFFF", fields: ["name", "phone", "website", "category", "hours", "logo"], homeUrl: "https://businessconnect.apple.com/" },
  { id: "bing", name: "Bing Places", mono: "B", logoBg: "#008373", logoFg: "#FFFFFF", fields: except("shortBio", "serviceArea"), homeUrl: "https://www.bingplaces.com/" },
  { id: "bbb", name: "BBB", mono: "BBB", logoBg: "#005A78", logoFg: "#FFFFFF", fields: except("shortBio"), homeUrl: "https://www.bbb.org/" },
  { id: "nextdoor", name: "Nextdoor", mono: "N", logoBg: "#8ED500", logoFg: "#1B1B1B", fields: except("shortBio"), homeUrl: "https://business.nextdoor.com/" },
  { id: "angi", name: "Angi", mono: "A", logoBg: "#FF6153", logoFg: "#FFFFFF", fields: except("shortBio"), homeUrl: "https://www.angi.com/" },
  { id: "thumbtack", name: "Thumbtack", mono: "T", logoBg: "#009FD9", logoFg: "#FFFFFF", fields: ALL, homeUrl: "https://www.thumbtack.com/" },
  { id: "clutch", name: "Clutch", mono: "C", logoBg: "#17313B", logoFg: "#FFFFFF", fields: except("hours"), homeUrl: "https://clutch.co/" },
  { id: "designrush", name: "DesignRush", mono: "DR", logoBg: "#2A2A2A", logoFg: "#FFFFFF", fields: except("hours"), homeUrl: "https://www.designrush.com/" },
  { id: "chamber", name: "Chamber of Commerce", mono: "CC", logoBg: "#0B3D6B", logoFg: "#FFFFFF", fields: except("shortBio", "serviceArea") },
  { id: "other", name: "Other site", mono: "", logoBg: "#6B6560", logoFg: "#FFFFFF", fields: ALL },
];

export const listingSite = (id: string): ListingSite =>
  id === "google" ? GOOGLE_SITE : (LISTING_SITES.find((s) => s.id === id) ?? LISTING_SITES[LISTING_SITES.length - 1]!);

/** Logo letters for a listing: the site's, else the listing name's initials. */
export const listingMono = (site: ListingSite, name: string) =>
  site.mono ||
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") ||
  "?";

// ─── Normalize + compare ────────────────────────────────────────

const text = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
/** Last 10 digits: "+1 (904) 274-2126" = "904-274-2126". */
export const phoneDigits = (v: string) => v.replace(/\D/g, "").slice(-10);
/** Host + path without protocol, www and trailing slash. */
export const bareUrl = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");

/**
 * One cell. A phone or website that points somewhere else is "wrong"; the same
 * website written another way (http://www.x.com vs x.com) stays "different"
 * so the agency still cleans it up. Logo cells hold "same" / "different" as
 * the agency judged them (nobody compares images by text).
 */
export function compareValue(field: CompareField, master: string | null | undefined, site: string | null | undefined, supported = true): CompareState {
  if (!supported) return "na";
  const m = (master ?? "").trim();
  const v = (site ?? "").trim();
  if (field === "logo") {
    if (!m) return "na";
    if (!v) return "missing";
    return v === "same" ? "same" : "different";
  }
  if (!m) return "na";
  if (!v) return "missing";
  if (field === "phone") return phoneDigits(m) === phoneDigits(v) ? "same" : "wrong";
  if (field === "website") {
    if (bareUrl(m) !== bareUrl(v)) return "wrong";
    return m.toLowerCase().replace(/\/+$/, "") === v.toLowerCase().replace(/\/+$/, "") ? "same" : "different";
  }
  return text(m) === text(v) ? "same" : "different";
}

export type SiteComparison = {
  states: Record<CompareField, CompareState>;
  same: number;
  /** Fields that are not na. */
  counted: number;
  /** 0..1, null when nothing can be compared. */
  score: number | null;
  /** different + wrong + missing. */
  toFix: number;
};

export function compareSite(site: ListingSite, master: CompareValues, values: CompareValues): SiteComparison {
  const states = {} as Record<CompareField, CompareState>;
  let same = 0;
  let counted = 0;
  let toFix = 0;
  for (const { id } of COMPARE_FIELDS) {
    const state = compareValue(id, master[id], values[id], site.fields.includes(id));
    states[id] = state;
    if (state === "na") continue;
    counted += 1;
    if (state === "same") same += 1;
    else toFix += 1;
  }
  return { states, same, counted, score: counted ? same / counted : null, toFix };
}

/** Score bar tone: 100% green, ≥ 70% amber, else red. */
export const scoreTone = (score: number | null): "good" | "warn" | "bad" =>
  score === null ? "bad" : score >= 1 ? "good" : score >= 0.7 ? "warn" : "bad";

/** A listing counts as done when it is live and its name + phone match the master. */
export const listingMatches = (master: CompareValues, values: CompareValues) =>
  compareValue("name", master.name, values.name) === "same" && compareValue("phone", master.phone, values.phone) === "same";

// ─── Word diff ──────────────────────────────────────────────────

export type DiffPart = { text: string; changed: boolean };

/**
 * Word-level LCS between the master and a site's text (case-insensitive).
 * Returns both sides as runs; consecutive changed words merge into one run.
 * Master side: changed = only in the master. Site side: only on the site.
 */
export function wordDiff(master: string, site: string): { master: DiffPart[]; site: DiffPart[] } {
  const a = master.split(/(\s+)/).filter((w) => w.length);
  const b = site.split(/(\s+)/).filter((w) => w.length);
  const aw = a.filter((w) => !/^\s+$/.test(w));
  const bw = b.filter((w) => !/^\s+$/.test(w));
  const key = (w: string) => w.toLowerCase();
  const n = aw.length;
  const m = bw.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] = key(aw[i]!) === key(bw[j]!) ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const keepA = new Array<boolean>(n).fill(false);
  const keepB = new Array<boolean>(m).fill(false);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (key(aw[i]!) === key(bw[j]!)) {
      keepA[i] = keepB[j] = true;
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) i++;
    else j++;
  }
  return { master: runs(aw, keepA), site: runs(bw, keepB) };
}

function runs(words: string[], keep: boolean[]): DiffPart[] {
  const out: DiffPart[] = [];
  words.forEach((w, i) => {
    const changed = !keep[i];
    const last = out[out.length - 1];
    if (last && last.changed === changed) last.text += ` ${w}`;
    else out.push({ text: out.length ? ` ${w}` : w, changed });
  });
  // Keep the separating space outside the highlight.
  return out.flatMap((p, i) =>
    i > 0 && p.text.startsWith(" ") ? [{ text: " ", changed: false }, { text: p.text.slice(1), changed: p.changed }] : [p]
  ).reduce<DiffPart[]>((acc, p) => {
    const last = acc[acc.length - 1];
    if (last && last.changed === p.changed) last.text += p.text;
    else acc.push({ ...p });
    return acc;
  }, []);
}
