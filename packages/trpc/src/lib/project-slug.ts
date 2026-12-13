import "server-only";

import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject, hubProjectSlugHistory } from "@workspace/drizzle/schema";

import { isUniqueViolation } from "./db-errors";
import { NAME_TAKEN_MESSAGE, fallbackProjectSlug, isReservedSlug, projectSlug, slugComesFrom } from "./project-slug-shared";

// hub_project.slug: unique URL name per project. A typed name must be free
// ("strict": a taken one is refused); names we did not get from a person
// (GitHub repo, upload file name) take the next free -2, -3. A rename keeps the
// old slug in hub_project_slug_history: it redirects and nobody else can take it.

const nameTaken = () => new TRPCError({ code: "CONFLICT", message: NAME_TAKEN_MESSAGE });

/** Free = not a hub route, not another project's slug, not in another project's history. */
export async function isProjectSlugFree(slug: string, projectId?: string) {
  if (!slug || isReservedSlug(slug)) return false;
  const [live, old] = await Promise.all([
    db.query.hubProject.findFirst({
      where: projectId ? and(eq(hubProject.slug, slug), ne(hubProject.id, projectId)) : eq(hubProject.slug, slug),
      columns: { id: true },
    }),
    db.query.hubProjectSlugHistory.findFirst({
      where: projectId
        ? and(eq(hubProjectSlugHistory.slug, slug), ne(hubProjectSlugHistory.projectId, projectId))
        : eq(hubProjectSlugHistory.slug, slug),
      columns: { slug: true },
    }),
  ]);
  return !live && !old;
}

/** A person typed this name: throws CONFLICT when its slug is taken. Names with nothing URL-safe pass. */
export async function assertProjectNameFree(name: string | null | undefined, projectId?: string) {
  const slug = projectSlug(name);
  if (slug && !(await isProjectSlugFree(slug, projectId))) throw nameTaken();
}

/** The first free slug for `name`: the slug itself, then -2, -3… */
export async function freeProjectSlug(name: string | null | undefined, projectId: string) {
  const base = projectSlug(name) || fallbackProjectSlug(projectId);
  for (let n = 1; n <= 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (await isProjectSlugFree(slug, projectId)) return slug;
  }
  return `${base}-${projectId.slice(0, 8)}`;
}

/** The slug for a new row. strict = the name was typed by a person. */
export async function newProjectSlug(name: string | null | undefined, projectId: string, opts: { strict?: boolean } = {}) {
  if (opts.strict) await assertProjectNameFree(name);
  return freeProjectSlug(name, projectId);
}

/**
 * A reserved upload row (hidden) holds project-<id> so an unfinished import
 * never takes a real name; when the project is revealed it gets its slug.
 */
export const hiddenProjectSlug = fallbackProjectSlug;

export async function revealProjectSlug(projectId: string) {
  const row = await db.query.hubProject.findFirst({ where: eq(hubProject.id, projectId), columns: { name: true, repo: true, slug: true } });
  if (!row || row.slug !== fallbackProjectSlug(projectId)) return;
  const slug = await freeProjectSlug(row.name?.trim() || row.repo, projectId);
  if (slug !== row.slug) await db.update(hubProject).set({ slug }).where(eq(hubProject.id, projectId));
}

/** Point the project at `slug`; the one it had goes to the history. */
async function setProjectSlug(projectId: string, slug: string) {
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ slug: hubProject.slug }).from(hubProject).where(eq(hubProject.id, projectId)).for("update");
      if (!row || row.slug === slug) return;
      // Taking back one of its own old slugs.
      await tx.delete(hubProjectSlugHistory).where(and(eq(hubProjectSlugHistory.slug, slug), eq(hubProjectSlugHistory.projectId, projectId)));
      await tx.insert(hubProjectSlugHistory).values({ slug: row.slug, projectId }).onConflictDoNothing();
      await tx.update(hubProject).set({ slug }).where(eq(hubProject.id, projectId));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken();
    throw error;
  }
}

/**
 * Make the slug follow the project's name. Call after the name was written.
 * strict = a person typed the name (check with assertProjectNameFree BEFORE
 * writing it); otherwise a taken slug gets the next free suffix. No name, or
 * a slug that already comes from it: nothing happens.
 */
export async function syncProjectSlug(projectId: string, opts: { strict?: boolean } = {}) {
  const row = await db.query.hubProject.findFirst({ where: eq(hubProject.id, projectId), columns: { name: true, slug: true } });
  if (!row) return;
  const base = projectSlug(row.name);
  if (!base) return;
  if (opts.strict ? row.slug === base : slugComesFrom(row.slug, base)) return;
  if (opts.strict) {
    if (!(await isProjectSlugFree(base, projectId))) throw nameTaken();
    await setProjectSlug(projectId, base);
    return;
  }
  await setProjectSlug(projectId, await freeProjectSlug(row.name, projectId));
}
