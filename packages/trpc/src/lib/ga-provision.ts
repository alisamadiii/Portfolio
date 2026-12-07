import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import {
  createGa4Property,
  createWebStream,
  deleteGa4Property,
  ga4PropertyAccount,
  updateWebStream,
} from "./ga4";
import { gaProvisionSteps, siteHost } from "./ga-provision-steps";
import {
  agencyGaAccountId,
  agencyGaTimeZone,
  getAgencyGoogleToken,
  isAgencyGoogleConfigured,
} from "./google-agency";

// ─── Analytics provisioning ──────────────────────────────────────
// Every project gets a GA4 property under the agency account the moment it
// exists, and a web stream (the "G-…" tag) as soon as it has a website URL.
// Creation paths (new workspace, upload, deploy, the Analytics tab) fire it
// at nearly the same moment, so each run holds a per-project advisory lock:
// the second caller waits, re-reads, and finds the property already saved.
// Nothing is ever created twice, so nothing is ever trashed (a trashed
// property emails everyone on the GA account).

export type GaProvision = { propertyId: string | null; measurementId: string | null };

type Db = Pick<typeof db, "select" | "update">;

const select = async (projectId: string, conn: Db = db) => {
  const [row] = await conn
    .select({
      gaPropertyId: hubProject.gaPropertyId,
      gaMeasurementId: hubProject.gaMeasurementId,
      websiteUrl: hubProject.websiteUrl,
      name: hubProject.name,
      repo: hubProject.repo,
    })
    .from(hubProject)
    .where(eq(hubProject.id, projectId))
    .limit(1);
  return row ?? null;
};

const none: GaProvision = { propertyId: null, measurementId: null };

/** Create what's missing (property, then stream once there's a URL). No-op without the agency credential. */
export async function ensureGaProperty(projectId: string): Promise<GaProvision> {
  if (!isAgencyGoogleConfigured()) return none;
  const quick = await select(projectId);
  if (!quick) return none;
  const steps = gaProvisionSteps(quick);
  if (!steps.createProperty && !steps.createStream) {
    return { propertyId: quick.gaPropertyId, measurementId: quick.gaMeasurementId };
  }

  try {
    return await db.transaction(async (tx) => {
      // A Google call that hangs must not queue every other caller forever.
      await tx.execute(sql`SET LOCAL lock_timeout = '30s'`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ga-provision:${projectId}`}))`);
      // Re-read under the lock: whoever held it may have created everything.
      const project = await select(projectId, tx);
      if (!project) return none;
      const todo = gaProvisionSteps(project);
      let { gaPropertyId: propertyId, gaMeasurementId: measurementId } = project;
      if (!todo.createProperty && !todo.createStream) return { propertyId, measurementId };

      const token = await getAgencyGoogleToken();
      if (todo.createProperty) {
        const displayName =
          project.name?.trim() || (project.websiteUrl && siteHost(project.websiteUrl)) || project.repo;
        propertyId = await createGa4Property(token, {
          accountId: agencyGaAccountId(),
          displayName,
          timeZone: agencyGaTimeZone(),
        });
        await tx.update(hubProject).set({ gaPropertyId: propertyId }).where(eq(hubProject.id, projectId));
      }
      if (propertyId && !measurementId && project.websiteUrl && siteHost(project.websiteUrl)) {
        // A failed stream must not roll back the property saved above (the
        // next run would create a second one); the stream is retried later.
        try {
          const created = await createWebStream(token, propertyId, project.websiteUrl);
          await tx.update(hubProject).set({ gaMeasurementId: created }).where(eq(hubProject.id, projectId));
          measurementId = created;
        } catch (error) {
          console.error("[ga] web stream failed", projectId, error);
        }
      }
      return { propertyId, measurementId };
    });
  } catch (error) {
    // Lock wait timed out (another run is stuck on Google): report what is saved.
    if ((error as { code?: string })?.code === "55P03" || (error as { cause?: { code?: string } })?.cause?.code === "55P03") {
      const row = await select(projectId);
      return { propertyId: row?.gaPropertyId ?? null, measurementId: row?.gaMeasurementId ?? null };
    }
    throw error;
  }
}

/**
 * The project is being deleted: trash its GA4 property (Google keeps it 35
 * days in the Trash Can). Only properties in the agency account are touched,
 * never one an admin linked from elsewhere. Best effort, never throws.
 */
export async function releaseGaProperty(projectId: string): Promise<void> {
  try {
    if (!isAgencyGoogleConfigured()) return;
    await db.transaction(async (tx) => {
      // Same lock as ensureGaProperty: a creation still running finishes first,
      // so its property is the one trashed here (never left orphaned).
      await tx.execute(sql`SET LOCAL lock_timeout = '30s'`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ga-provision:${projectId}`}))`);
      const project = await select(projectId, tx);
      if (!project?.gaPropertyId) return;
      const token = await getAgencyGoogleToken();
      const account = await ga4PropertyAccount(token, project.gaPropertyId);
      if (account !== agencyGaAccountId()) return;
      await deleteGa4Property(token, project.gaPropertyId);
      await tx
        .update(hubProject)
        .set({ gaPropertyId: null, gaMeasurementId: null })
        .where(eq(hubProject.id, projectId));
    });
  } catch (error) {
    console.error("[ga] release failed", projectId, error);
  }
}

/** The website URL changed: make sure the stream exists and points at it. */
export async function syncGaWebsite(projectId: string): Promise<void> {
  const before = await select(projectId);
  const hadStream = !!before?.gaMeasurementId;
  const after = await ensureGaProperty(projectId);
  if (!hadStream || !after.propertyId) return;
  const project = await select(projectId);
  if (project?.websiteUrl && siteHost(project.websiteUrl)) {
    await updateWebStream(await getAgencyGoogleToken(), after.propertyId, project.websiteUrl);
  }
}

/** Fire-and-forget wrapper for creation paths: never fails the caller. */
export const provisionInBackground = (projectId: string, sync = false) => {
  void (sync ? syncGaWebsite(projectId) : ensureGaProperty(projectId)).catch((error) =>
    console.error("[ga] provisioning failed", projectId, error)
  );
};
