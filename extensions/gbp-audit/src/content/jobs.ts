import { featureIdFromUrl } from "../lib/google/fetch-place";
import { collectPosts, type Post } from "../lib/google/posts-dom";
import { collectReviews, type Review } from "../lib/google/reviews-dom";
import { send, type Job } from "../lib/messages";
import type { RankData } from "../lib/rank";
import { getAudit, saveAudit } from "../lib/storage";
import { showJobBanner } from "./job-banner";
import { isSponsored, loadResults, mapsCards } from "./local-scan";
import { installDocumentRules } from "./mount";

/** Most reviews read per audit (Google slows down past this). */
export const MAX_REVIEWS = 800;

export type ReviewAuditData = {
  status: "collecting" | "done" | "error";
  rating: number | null;
  total: number | null;
  reviews: Review[];
  error?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined, timeoutMs: number): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(400);
  }
  return null;
}

/** Rank of a business in this Maps search (ads excluded), written into the rank audit. */
async function runRank(job: Extract<Job, { kind: "rank" }>) {
  const feed = await waitFor(() => document.querySelector('[role="feed"]'), 20000);
  if (feed) await loadResults(20, () => {});
  const organic = mapsCards().filter((c) => !isSponsored(c));
  const hrefs = organic.map((c) => c.querySelector<HTMLAnchorElement>('a[href*="/maps/place/"]')!);
  const names = hrefs.map((a) => a.getAttribute("aria-label") ?? "");
  let idx = job.featureId ? hrefs.findIndex((a) => featureIdFromUrl(a.href) === job.featureId) : -1;
  if (idx < 0) idx = names.findIndex((n) => n.trim() === job.name.trim());
  // A single exact hit lands on the place page instead of a list.
  if (!feed && job.featureId && featureIdFromUrl(location.href) === job.featureId) idx = 0;
  const rec = await getAudit<RankData>(job.auditId);
  if (rec) {
    const check = rec.data.checks[job.checkIndex];
    if (check) {
      Object.assign(check, { status: "done", rank: idx >= 0 ? idx + 1 : null, total: organic.length, top: names.slice(0, 3) });
      await saveAudit(rec);
    }
  }
  await send({ type: "job-done" });
}

async function runReviews(job: Extract<Job, { kind: "reviews" }>) {
  installDocumentRules();
  const progress = showJobBanner("Reading reviews");
  const want = Math.min(job.expected, MAX_REVIEWS);
  let data: ReviewAuditData;
  try {
    const r = await collectReviews(document, { expected: job.expected, max: MAX_REVIEWS, onProgress: (n) => progress(`${n} of ${want} loaded`) });
    data = { status: "done", rating: r.header.rating, total: r.header.total, reviews: r.reviews };
  } catch (e) {
    data = { status: "error", rating: null, total: null, reviews: [], error: (e as Error).message };
  }
  const rec = await getAudit<ReviewAuditData>(job.auditId);
  if (rec) await saveAudit({ ...rec, data });
  await send({ type: "job-done", openReport: `/review/${job.auditId}` });
}

export type PostAuditData = { status: "collecting" | "done" | "error"; posts: Post[]; error?: string };

/** Same cap as GMB Everywhere: the last 50 posts tell the cadence. */
export const MAX_POSTS = 50;

async function runPosts(job: Extract<Job, { kind: "posts" }>) {
  installDocumentRules();
  const progress = showJobBanner("Reading posts");
  let data: PostAuditData;
  try {
    const posts = await collectPosts(document, { max: MAX_POSTS, onProgress: (n) => progress(`${n} posts loaded`) });
    data = { status: "done", posts };
  } catch (e) {
    data = { status: "error", posts: [], error: (e as Error).message };
  }
  const rec = await getAudit<PostAuditData>(job.auditId);
  if (rec) await saveAudit({ ...rec, data });
  await send({ type: "job-done", openReport: `/post/${job.auditId}` });
}

export async function runJobIfAny(): Promise<boolean> {
  const job = await send<Job | null>({ type: "get-job" });
  if (!job) return false;
  if (job.kind === "rank") await runRank(job);
  else if (job.kind === "reviews") await runReviews(job);
  else if (job.kind === "posts") await runPosts(job);
  return true;
}
