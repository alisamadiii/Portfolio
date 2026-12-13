import { randomUUID } from "crypto";

import { TRPCError } from "@trpc/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import { deleteImport, getImport } from "../content-pilot";
import { deleteOrgRepo } from "../github-backup";
import { isUniqueViolation } from "../db-errors";
import { provisionInBackground, releaseGaProperty } from "../ga-provision";
import { signImportToken } from "./edit-token";
import { hiddenProjectSlug, newProjectSlug, revealProjectSlug } from "../project-slug";
import { ensureHosted } from "./hosted-project";
import { uploadSlug } from "./upload-slug";

// ─── Upload projects ────────────────────────────────────────────
// Shared by deploy.importUpload/finalizeUpload (browser zip upload), the
// agency starter project (server-side zip of a placeholder index.html) and
// client website Import (server-side zip of an R2 design folder). Finalize
// makes every one agency-hosted (org repo + Vercel, see ensureHosted).

export const importSecret = () => {
  const secret = process.env.EDIT_TOKEN_SECRET;
  if (!secret) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Uploads are not configured on this server.",
    });
  }
  return secret;
};

/**
 * Find a free 'uploads/<slug>' name for `name` and hand it to `write`
 * (insert or update), retrying with -2, -3… on a unique violation against
 * uq_hub_project_owner_repo_ci. Returns the slug that stuck.
 */
export async function claimUploadSlug(
  name: string,
  write: (repo: string) => Promise<void>
): Promise<string> {
  const base = uploadSlug(name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const repo = attempt === 0 ? base : `${base}-${attempt + 1}`;
    // A deleted upload project left before hard deletes existed still
    // holds its name as a tombstone (hidden, no owner). Uploads never
    // re-sync, so reclaim the name. A reserved in-progress import is also
    // hidden but keeps its owner, so it's never touched.
    await db
      .delete(hubProject)
      .where(
        and(
          eq(hubProject.source, "upload"),
          eq(hubProject.owner, "uploads"),
          sql`lower(${hubProject.repo}) = lower(${repo})`,
          eq(hubProject.hidden, true),
          isNull(hubProject.githubConnectedUserId)
        )
      );
    try {
      await write(repo);
      return repo;
    } catch (error) {
      // Unique violation on owner/repo — try the next suffix.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new TRPCError({
    code: "CONFLICT",
    message: "Could not reserve a project name. Try a different name.",
  });
}

/**
 * Reserve a hidden upload project row + mint its one-time import token.
 * `projectId` pins the id (an agency client's existing tenant id); otherwise
 * a fresh uuid is drawn. Uploads have no GitHub repo id (repoId stays null).
 */
export async function reserveUploadProject(userId: string, name: string, projectId?: string) {
  const secret = importSecret();
  const id = projectId ?? randomUUID();
  const repo = await claimUploadSlug(name, async (repo) => {
    await db.insert(hubProject).values({
      id,
      source: "upload",
      owner: "uploads",
      repo,
      slug: hiddenProjectSlug(id),
      private: true,
      defaultBranch: "main",
      githubUpdatedAt: new Date(),
      syncedAt: new Date(),
      githubConnectedUserId: userId,
      hidden: true,
    });
  });
  return { projectId: id, name: repo, importToken: signImportToken({ projectId: id }, secret) };
}

// ─── Workspaces with no website (source "none") ─────────────────
// A business-only project: no GitHub repo, no pilot workspace, no hosting.
// owner/repo are placeholders ('none/<slug>-<id>') for the NOT NULL columns.
// A website is attached later, in place (same id): attachGithub,
// attachUpload (browser zip) or attachPlaceholderToProject.

const noneRepo = (name: string, projectId: string) =>
  `${uploadSlug(name)}-${projectId.slice(0, 8)}`;

/**
 * Create a visible "none" project owned by `userId`. `strict` = a person
 * typed the name: one that is taken is refused (CONFLICT).
 */
export async function createBusinessProject(
  userId: string,
  name: string,
  projectId?: string,
  opts: { strict?: boolean } = {}
): Promise<{ projectId: string }> {
  const id = projectId ?? randomUUID();
  await db.insert(hubProject).values({
    id,
    source: "none",
    owner: "none",
    repo: noneRepo(name, id),
    name: name.trim().slice(0, 80) || null,
    slug: await newProjectSlug(name, id, opts),
    private: true,
    defaultBranch: "main",
    githubUpdatedAt: new Date(),
    syncedAt: new Date(),
    githubConnectedUserId: userId,
    hidden: false,
  });
  provisionInBackground(id);
  return { projectId: id };
}

/**
 * Switch a "none" project to an upload in place (visible, same id) and mint
 * the import token for its first files. Throws CONFLICT if it already has a
 * website.
 */
export async function claimProjectForUpload(projectId: string) {
  const secret = importSecret();
  const [row] = await db
    .select({ source: hubProject.source, name: hubProject.name, repo: hubProject.repo })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
  if (row.source !== "none") {
    throw new TRPCError({ code: "CONFLICT", message: "This workspace already has a website." });
  }
  const name = row.name?.trim() || "site";
  const repo = await claimUploadSlug(name, async (repo) => {
    const updated = await db
      .update(hubProject)
      .set({ source: "upload", owner: "uploads", repo, githubUpdatedAt: new Date() })
      .where(and(eq(hubProject.id, projectId), eq(hubProject.source, "none")))
      .returning({ id: hubProject.id });
    if (!updated.length) {
      throw new TRPCError({ code: "CONFLICT", message: "This workspace already has a website." });
    }
  });
  return { projectId, name: repo, importToken: signImportToken({ projectId }, secret) };
}

/**
 * Undo claimProjectForUpload after a failed or cancelled upload: back to
 * "none", pilot workspace dropped. Only while not yet hosted.
 */
export async function revertProjectToNone(projectId: string) {
  const [row] = await db
    .select({ source: hubProject.source, name: hubProject.name, vercelProjectId: hubProject.vercelProjectId })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  if (!row || row.source !== "upload" || row.vercelProjectId) return;
  await deleteImport(projectId).catch((error) =>
    console.error("[upload] revert: workspace cleanup failed", error)
  );
  await db
    .update(hubProject)
    .set({ source: "none", owner: "none", repo: noneRepo(row.name ?? "site", projectId), hidden: false })
    .where(and(eq(hubProject.id, projectId), eq(hubProject.source, "upload")));
  await revealProjectSlug(projectId);
}

const pilotBaseUrl = () => {
  const pilotUrl = (process.env.CONTENT_PILOT_URL ?? "").replace(/\/$/, "");
  if (!pilotUrl) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "CONTENT_PILOT_URL is not set.",
    });
  }
  return pilotUrl;
};

/** Server-side push of files (path -> bytes) to a reserved/claimed project's pilot workspace. */
async function pushFilesToPilot(
  projectId: string,
  name: string,
  importToken: string,
  files: Record<string, Uint8Array>
) {
  const res = await fetch(
    `${pilotBaseUrl()}/api/v1/imports?projectId=${projectId}&name=${encodeURIComponent(name)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${importToken}`,
        "Content-Type": "application/zip",
      },
      body: zipSync(files),
    }
  );
  if (!res.ok) {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: `Site upload failed (${res.status}).`,
    });
  }
}

/**
 * Give a "none" project the "coming soon" placeholder site in place, then
 * host it (org repo + Vercel; in the background unless hostInBackground is
 * false). On failure the project goes back to "none" and this returns false:
 * a workspace with no website is a valid state.
 */
export async function attachPlaceholderToProject(
  projectId: string,
  name: string,
  opts: { hostInBackground?: boolean } = {}
): Promise<boolean> {
  try {
    await pushPlaceholder(projectId, name, opts.hostInBackground ?? true);
    return true;
  } catch (error) {
    console.error("[upload] placeholder failed", projectId, error);
    await revertProjectToNone(projectId).catch(() => {});
    return false;
  }
}

async function pushPlaceholder(projectId: string, name: string, hostInBackground: boolean) {
  const claimed = await claimProjectForUpload(projectId);
  await pushFilesToPilot(projectId, claimed.name, claimed.importToken, {
    "index.html": strToU8(starterHtml(name)),
  });
  await finalizeUploadProject(projectId, { hostInBackground });
}

/**
 * Verify the workspace landed on content-pilot, host it (org repo + Vercel),
 * then reveal the row.
 */
export async function finalizeUploadProject(
  projectId: string,
  opts: { hostInBackground?: boolean } = {}
) {
  const status = await getImport(projectId);
  if (!status.exists) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "The upload did not reach the preview server. Try again.",
    });
  }
  // Hosting (org repo + Vercel) can take a minute. hostInBackground reveals
  // the row first and hosts after, for callers a person is waiting on.
  if (!opts.hostInBackground) await ensureHosted(projectId);
  await db
    .update(hubProject)
    .set({
      hidden: false,
      githubUpdatedAt: new Date(),
      syncedAt: new Date(),
    })
    .where(eq(hubProject.id, projectId));
  await revealProjectSlug(projectId);
  provisionInBackground(projectId);
  if (opts.hostInBackground) {
    void ensureHosted(projectId).catch((error) =>
      console.error("[upload] background hosting failed", projectId, error)
    );
  }
}

/** Drop a reserved-but-never-finalized row so the name frees up. */
export async function cancelUploadProject(projectId: string) {
  // Hard-delete only hidden rows — a visible project goes through
  // project.delete (billing settle + pilot cleanup).
  const [row] = await db
    .select({ id: hubProject.id })
    .from(hubProject)
    .where(
      and(
        eq(hubProject.id, projectId),
        eq(hubProject.source, "upload"),
        eq(hubProject.hidden, true)
      )
    )
    .limit(1);
  if (!row) return;
  // Nothing of a failed import may linger: its org repo (if one was made)
  // and the pilot workspace. Both best effort.
  await deleteOrgRepo(projectId);
  await deleteImport(projectId).catch((error) =>
    console.error("[upload] cancel: workspace cleanup failed", error)
  );
  await releaseGaProperty(projectId);
  await db
    .delete(hubProject)
    .where(
      and(
        eq(hubProject.id, projectId),
        eq(hubProject.source, "upload"),
        eq(hubProject.hidden, true)
      )
    );
}

/**
 * A one-page placeholder site for an agency client with no website yet, so
 * every agency lives inside a project. Owned by the client's user. Pass the
 * client's existing tenant id as `projectId` to keep its leads/subscription keyed.
 * Built as a "none" project + attached placeholder; a failure removes the row
 * and throws (the agency flow needs the site).
 */
export async function createStarterProject(input: {
  userId: string;
  name: string;
  projectId?: string;
  hostInBackground?: boolean;
}) {
  const { projectId } = await createBusinessProject(input.userId, input.name, input.projectId);
  try {
    await pushPlaceholder(projectId, input.name, input.hostInBackground ?? false);
  } catch (error) {
    await deleteImport(projectId).catch(() => {});
    await deleteOrgRepo(projectId).catch(() => {});
    await releaseGaProperty(projectId);
    await db.delete(hubProject).where(eq(hubProject.id, projectId));
    throw error;
  }
  const [row] = await db
    .select({ repo: hubProject.repo })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  return { projectId, name: row?.repo ?? input.name };
}

/**
 * Server-side upload project from files already in hand (path -> bytes):
 * reserve the row, zip, push to content-pilot, finalize. A failed push drops
 * the reserved row. Used by client website Import.
 */
export async function createUploadProjectFromFiles(input: {
  userId: string;
  name: string;
  files: Record<string, Uint8Array>;
  projectId?: string;
  hostInBackground?: boolean;
}) {
  pilotBaseUrl();
  const reserved = await reserveUploadProject(input.userId, input.name, input.projectId);
  try {
    await pushFilesToPilot(reserved.projectId, reserved.name, reserved.importToken, input.files);
    await finalizeUploadProject(reserved.projectId, { hostInBackground: input.hostInBackground });
    return { projectId: reserved.projectId, name: reserved.name };
  } catch (error) {
    await cancelUploadProject(reserved.projectId);
    throw error;
  }
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const starterHtml = (name: string) => {
  const title = escapeHtml(name);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: #faf8f5; color: #1c1b19; }
  main { text-align: center; padding: 24px; }
  h1 { font-size: clamp(32px, 6vw, 56px); margin: 0 0 12px; }
  p { font-size: 18px; color: #6b6760; margin: 0; }
</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p>Our new website is coming soon.</p>
</main>
</body>
</html>
`;
};
