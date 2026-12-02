/**
 * One-time move of every existing upload project onto agency hosting:
 * private repo in GITHUB_BACKUP_ORG (an old backup repo is adopted by its
 * description) + pilot links the workspace and pushes main + Vercel project
 * linked to the repo + first production deploy. Same ensureHosted the
 * import, publish and replace paths run, so a project this skips (or that
 * fails here) is still moved on its next publish.
 *
 * Never touches DNS or custom domains, and never touches the old Netlify
 * sites: point each client's domain at Vercel and delete the Netlify site by
 * hand. websiteUrl is only filled when empty.
 *
 * Needs (apps/api/.env): DATABASE_URL, GITHUB_BACKUP_ORG, GITHUB_BACKUP_TOKEN,
 * VERCEL_TOKEN, VERCEL_TEAM_ID, CONTENT_PILOT_URL, CONTENT_PILOT_API_KEY.
 * Deploy content-pilot first (POST /api/v1/imports/:id/origin).
 *
 * Run from the repo root:
 *   npx tsx packages/trpc/scripts/migrate-uploads-to-vercel.mts                 # dry run
 *   npx tsx packages/trpc/scripts/migrate-uploads-to-vercel.mts --commit --only <projectId>
 *   npx tsx packages/trpc/scripts/migrate-uploads-to-vercel.mts --commit        # all
 */

import * as path from "path";
import * as dotenv from "dotenv";
import { and, eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), "apps/api/.env") });

const COMMIT = process.argv.includes("--commit");
const onlyIdx = process.argv.indexOf("--only");
const ONLY = onlyIdx > -1 ? process.argv[onlyIdx + 1] : null;
const REQUIRED = COMMIT
  ? ["DATABASE_URL", "GITHUB_BACKUP_ORG", "GITHUB_BACKUP_TOKEN", "VERCEL_TOKEN", "VERCEL_TEAM_ID", "CONTENT_PILOT_URL", "CONTENT_PILOT_API_KEY"]
  : ["DATABASE_URL"];
for (const key of REQUIRED) {
  if (!process.env[key]) {
    console.error(`${key} is not set`);
    process.exit(1);
  }
}

const { db } = await import("@workspace/drizzle/index");
const { hubProject } = await import("@workspace/drizzle/schema");
const { ensureHosted } = await import("../src/lib/cms/hosted-project");

console.log(
  `Move uploads to Vercel ${COMMIT ? "(COMMIT)" : "(dry run)"} | db: ${new URL(process.env.DATABASE_URL!).host}\n`
);

const rows = await db
  .select({
    id: hubProject.id,
    repo: hubProject.repo,
    name: hubProject.name,
    websiteUrl: hubProject.websiteUrl,
    backupRepoId: hubProject.backupRepoId,
  })
  .from(hubProject)
  .where(and(eq(hubProject.source, "upload"), eq(hubProject.hidden, false)));

const targets = ONLY ? rows.filter((r) => r.id === ONLY) : rows;
console.log(`${targets.length} upload project(s)${ONLY ? ` (--only ${ONLY})` : ""}\n`);

let ok = 0;
let failed = 0;
for (const row of targets) {
  const label = `${row.name ?? row.repo} (${row.id})`;
  const plan = `${row.backupRepoId ? `adopt backup repo ${row.backupRepoId}` : "create org repo"}; site ${row.websiteUrl ?? "→ vercel.app"}`;
  if (!COMMIT) {
    console.log(`- ${label}: ${plan}`);
    continue;
  }
  try {
    await ensureHosted(row.id);
    const [after] = await db
      .select({ owner: hubProject.owner, repo: hubProject.repo, websiteUrl: hubProject.websiteUrl })
      .from(hubProject)
      .where(eq(hubProject.id, row.id));
    console.log(`✓ ${label}: ${after?.owner}/${after?.repo} ${after?.websiteUrl ?? ""}`);
    ok++;
  } catch (error) {
    console.error(`✗ ${label}: ${error instanceof Error ? error.message : String(error)}`);
    failed++;
  }
}

if (COMMIT) console.log(`\nDone: ${ok} moved, ${failed} failed.`);
process.exit(failed ? 1 : 0);
