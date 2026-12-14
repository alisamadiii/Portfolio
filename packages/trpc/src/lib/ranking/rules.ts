// Ranking: the 13 steps Google ticks, computed from the last Business Profile
// sync (hub_gbp_connection.snapshot) and the master business details. Rules
// from client-hub-design/ranking-handoff/SPEC-google-sync.md. Pure.

import type { GbpSnapshot } from "@workspace/drizzle/schema";

/** done / todo, or unknown when that part of the sync failed or is from another month. */
export type GoogleStepState = { state: "done" | "todo" | "unknown"; note: string | null };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

const unknown: GoogleStepState = { state: "unknown", note: null };
const check = (ok: boolean, note: string | null = null): GoogleStepState => ({ state: ok ? "done" : "todo", note });

export function googleStepStates(
  snap: GbpSnapshot,
  master: { name: string | null },
  /** "YYYY-MM" (UTC) now: month counts from another month are unknown. */
  month: string
): Record<string, GoogleStepState> {
  const thisMonth = snap.month === month;
  const reviews = snap.reviews;
  const out: Record<string, GoogleStepState> = {};

  out.g1 = snap.verified === null ? unknown : check(snap.verified);
  out.g2 = snap.title === null && snap.primaryCategory === null ? unknown : check(!!snap.primaryCategory, snap.primaryCategory ? `Main: ${snap.primaryCategory}.` : null);
  out.g3 =
    snap.title === null
      ? unknown
      : !master.name
        ? { state: "unknown", note: `On Google: ${snap.title}. Add the business name in Business info to check it.` }
        : check(same(snap.title, master.name), same(snap.title, master.name) ? snap.title : `Google shows "${snap.title}", Business info says "${master.name}".`);
  // A storefront shows its address; a home-based business hides it and lists areas.
  out.g4 =
    snap.hasStorefront === null
      ? unknown
      : snap.hasStorefront
        ? check(true, "Storefront address shown on Google.")
        : check(!!snap.serviceArea?.length, snap.serviceArea?.length ? `${snap.serviceArea.join(", ")}.` : null);
  out.g5 =
    snap.servicesWithDescription === null
      ? unknown
      : check(snap.servicesWithDescription >= 1, snap.servicesTotal ? `${snap.servicesWithDescription} of ${plural(snap.servicesTotal, "service")} have a description.` : null);
  out.g6 = snap.hasRegularHours === null ? unknown : check(snap.hasRegularHours);
  out.g7 = snap.mediaTotal === null ? unknown : check(snap.mediaTotal >= 10, `${snap.mediaTotal} of 10 photos on Google.`);
  out.g8 = snap.title === null ? unknown : check(!!snap.websiteUri, snap.websiteUri ? "Website is linked." : "No website link on Google yet.");

  out.r3 = !reviews
    ? unknown
    : check(reviews.waitingOver2Days === 0, reviews.waiting ? `${plural(reviews.waiting, "review")} ${reviews.waiting === 1 ? "is" : "are"} waiting for a reply.` : null);
  out.r4 = !reviews ? unknown : check(reviews.total >= 25, `${reviews.total} of 25 so far.`);

  out.m1 = !thisMonth || snap.postsThisMonth === null ? unknown : check(snap.postsThisMonth >= 4, `${snap.postsThisMonth} of 4 posts this month.`);
  out.m2 = !thisMonth || snap.mediaThisMonth === null ? unknown : check(snap.mediaThisMonth >= 5, `${snap.mediaThisMonth} of 5 this month.`);
  out.m3 = !thisMonth || !reviews ? unknown : check(reviews.waitingThisMonth === 0, reviews.waitingThisMonth ? `${reviews.waitingThisMonth} waiting.` : null);
  return out;
}

/** An empty snapshot: every Google step unknown. */
export const emptyGbpSnapshot = (month: string): GbpSnapshot => ({
  month,
  title: null,
  phone: null,
  websiteUri: null,
  description: null,
  primaryCategory: null,
  hasStorefront: null,
  serviceArea: null,
  servicesTotal: null,
  servicesWithDescription: null,
  hasRegularHours: null,
  hoursText: null,
  verified: null,
  mediaTotal: null,
  mediaThisMonth: null,
  postsThisMonth: null,
  reviews: null,
  performance: null,
  errors: [],
});
