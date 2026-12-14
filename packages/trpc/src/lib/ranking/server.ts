import "server-only";

import { and, desc, eq, isNotNull, or } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  hubGbpConnection,
  hubLocalRankScan,
  hubProject,
  hubRankingListing,
  hubRankingStep,
  type GbpSnapshot,
} from "@workspace/drizzle/schema";

import { projectDisplayName } from "../partners-shared";
import { COMPARE_FIELDS, GOOGLE_SITE, compareSite, listingMatches, listingSite, type CompareValues } from "./compare";
import { gbpToken, readGbpSnapshot } from "./gbp";
import { googleStepStates, type GoogleStepState } from "./rules";
import { RANKING_SECTIONS, rankingMonth } from "./steps";

/** Google data older than this is re-read when the page opens. */
export const GBP_STALE_MS = 6 * 60 * 60 * 1000;

/** Read the location again and store the snapshot. Never throws: errors land in last_error. */
export async function syncGbp(projectId: string) {
  const conn = await db.query.hubGbpConnection.findFirst({ where: eq(hubGbpConnection.projectId, projectId) });
  if (!conn) return null;
  try {
    const token = await gbpToken(conn.userId, conn.accountId);
    const snapshot = await readGbpSnapshot(token, conn.gbpAccount, conn.location);
    await db
      .update(hubGbpConnection)
      .set({ snapshot, title: snapshot.title ?? conn.title, syncedAt: new Date(), lastError: null })
      .where(eq(hubGbpConnection.projectId, projectId));
    return snapshot;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[ranking] gbp sync ${projectId} failed: ${message}`);
    await db
      .update(hubGbpConnection)
      .set({ lastError: message.slice(0, 300), syncedAt: new Date() })
      .where(eq(hubGbpConnection.projectId, projectId));
    return null;
  }
}

/** Every connected project, for the nightly cron. */
export async function connectedGbpProjects() {
  const rows = await db.select({ projectId: hubGbpConnection.projectId }).from(hubGbpConnection);
  return rows.map((r) => r.projectId);
}

/** The master details every listing is compared to (Business info). */
export async function masterValues(projectId: string): Promise<{ values: CompareValues; name: string | null }> {
  const p = await db.query.hubProject.findFirst({ where: eq(hubProject.id, projectId) });
  if (!p) return { values: {}, name: null };
  const name = p.name?.trim() || projectDisplayName(p);
  return {
    name,
    values: {
      name,
      phone: p.phone,
      website: p.websiteUrl,
      category: p.businessCategory,
      shortBio: p.shortBio,
      description: p.description,
      hours: p.hours,
      serviceArea: p.serviceArea,
      // Logos are judged by the agency per site; the master only needs one.
      logo: p.logoKey ? "yes" : null,
    },
  };
}

/** Google's column in Compare listings, from the last sync. */
export const googleValues = (snap: GbpSnapshot | null): CompareValues =>
  snap
    ? {
        name: snap.title,
        phone: snap.phone,
        website: snap.websiteUri,
        category: snap.primaryCategory,
        description: snap.description,
        hours: snap.hoursText,
        serviceArea: snap.serviceArea?.join(", ") || null,
      }
    : {};

/** Average of each keyword's latest finished scan, and of the one before it. */
async function mapRank(projectId: string) {
  const scans = await db
    .select({ keyword: hubLocalRankScan.keyword, avgRank: hubLocalRankScan.avgRank })
    .from(hubLocalRankScan)
    .where(and(eq(hubLocalRankScan.projectId, projectId), eq(hubLocalRankScan.status, "done"), isNotNull(hubLocalRankScan.avgRank)))
    .orderBy(desc(hubLocalRankScan.createdAt))
    .limit(120);
  const byKeyword = new Map<string, number[]>();
  for (const s of scans) byKeyword.set(s.keyword, [...(byKeyword.get(s.keyword) ?? []), s.avgRank!]);
  const latest: number[] = [];
  const previous: number[] = [];
  for (const ranks of byKeyword.values()) {
    latest.push(ranks[0]!);
    if (ranks[1] !== undefined) previous.push(ranks[1]);
  }
  const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  return { current: mean(latest), previous: mean(previous) };
}

export type StepStatus = "todo" | "done" | "google-done" | "google-waiting" | "google-unknown" | "google-disconnected";

/** Everything the Ranking page shows for one project. */
export async function rankingData(projectId: string, now = new Date()) {
  const month = rankingMonth(now);
  const [rows, listings, conn, master, rank] = await Promise.all([
    db
      .select()
      .from(hubRankingStep)
      .where(and(eq(hubRankingStep.projectId, projectId), or(eq(hubRankingStep.period, ""), eq(hubRankingStep.period, month)))),
    db.select().from(hubRankingListing).where(eq(hubRankingListing.projectId, projectId)).orderBy(hubRankingListing.createdAt),
    db.query.hubGbpConnection.findFirst({ where: eq(hubGbpConnection.projectId, projectId) }),
    masterValues(projectId),
    mapRank(projectId),
  ]);
  const snap = conn?.snapshot ?? null;
  const google: Record<string, GoogleStepState> = snap ? googleStepStates(snap, { name: master.name }, month) : {};

  const sections = RANKING_SECTIONS.map((section) => {
    const period = section.repeatsMonthly ? month : "";
    const steps = section.steps.map((step) => {
      const row = rows.find((r) => r.stepId === step.id && r.period === period);
      let status: StepStatus;
      let done = false;
      let googleNote: string | null = null;
      if (step.source === "google") {
        const g = google[step.id];
        if (!conn) status = "google-disconnected";
        else if (!g || g.state === "unknown") status = "google-unknown";
        else status = g.state === "done" ? "google-done" : "google-waiting";
        done = status === "google-done";
        googleNote = g?.note ?? null;
      } else {
        done = !!row?.done;
        status = done ? "done" : "todo";
      }
      return {
        id: step.id,
        title: step.title,
        why: step.why,
        source: step.source,
        status,
        done,
        doneAt: row?.done ? (row.doneAt?.toISOString() ?? null) : null,
        note: row?.note ?? null,
        googleNote,
      };
    });
    return { ...section, steps };
  });

  const listingRows = listings.map((l) => {
    const site = listingSite(l.site);
    const values = l.values as CompareValues;
    const comparison = compareSite(site, master.values, values);
    const pasted = !!(values.name || values.phone);
    const matches = listingMatches(master.values, values);
    return {
      id: l.id,
      site: l.site,
      name: l.name,
      status: l.status,
      url: l.url,
      note: l.note,
      values,
      pastedAt: l.pastedAt?.toISOString() ?? null,
      /** Live with name + phone matching the master: counts as done. */
      done: l.status === "live" && matches,
      /** Live, details pasted, and the name or phone is off. */
      mismatch: l.status === "live" && pasted && !matches,
      pasted,
      comparison,
    };
  });

  const stepsTotal = sections.reduce((n, s) => n + s.steps.length, 0);
  const stepsDone = sections.reduce((n, s) => n + s.steps.filter((x) => x.done).length, 0);
  const listingsDone = listingRows.filter((l) => l.done).length;

  // Next up: the first manual step not done, in section order; else the first Google step waiting.
  const all = sections.flatMap((s) => s.steps.map((step) => ({ step, section: s })));
  const next =
    all.find(({ step }) => step.source === "manual" && !step.done) ??
    all.find(({ step }) => step.status === "google-waiting") ??
    null;

  const googleSite = compareSite(GOOGLE_SITE, master.values, googleValues(snap));

  return {
    month,
    sections: sections.map((s) => ({
      id: s.id,
      title: s.title,
      short: s.short,
      sub: s.sub,
      repeatsMonthly: s.repeatsMonthly,
      hasListings: s.hasListings,
      hasReviewsStrip: s.hasReviewsStrip,
      steps: s.steps,
      done: s.steps.filter((x) => x.done).length + (s.hasListings ? listingsDone : 0),
      total: s.steps.length + (s.hasListings ? listingRows.length : 0),
    })),
    listings: listingRows,
    progress: { done: stepsDone + listingsDone, total: stepsTotal + listingRows.length },
    next: next ? { stepId: next.step.id, sectionId: next.section.id, sectionShort: next.section.short, title: next.step.title, why: next.step.why, source: next.step.source } : null,
    mapRank: rank,
    master: master.values,
    google: conn
      ? {
          connected: true as const,
          title: conn.title,
          location: conn.location,
          syncedAt: conn.syncedAt?.toISOString() ?? null,
          lastError: conn.lastError,
          stale: !conn.syncedAt || now.getTime() - conn.syncedAt.getTime() > GBP_STALE_MS,
          reviews: snap?.reviews ?? null,
          performance: snap?.month === month ? (snap.performance ?? null) : null,
          values: googleValues(snap),
          comparison: googleSite,
        }
      : { connected: false as const },
    fields: COMPARE_FIELDS,
  };
}
