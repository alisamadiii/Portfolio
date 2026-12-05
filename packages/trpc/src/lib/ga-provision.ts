import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import {
  createGa4Property,
  createWebStream,
  deleteGa4Property,
  updateWebStream,
} from "./ga4";
import {
  agencyGaAccountId,
  agencyGaTimeZone,
  getAgencyGoogleToken,
  isAgencyGoogleConfigured,
} from "./google-agency";

// ─── Analytics provisioning ──────────────────────────────────────
// Every project gets a GA4 property under the agency account the moment it
// exists, and a web stream (the "G-…" tag) as soon as it has a website URL.
// Both helpers are idempotent, so creation paths fire them without waiting
// and the Analytics tab re-runs them for anything that slipped through.

export type GaProvision = { propertyId: string | null; measurementId: string | null };

const select = async (projectId: string) => {
  const [row] = await db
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

const siteHost = (websiteUrl: string) => {
  try {
    return new URL(websiteUrl).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Create what's missing (property, then stream once there's a URL). No-op without the agency credential. */
export async function ensureGaProperty(projectId: string): Promise<GaProvision> {
  if (!isAgencyGoogleConfigured()) return { propertyId: null, measurementId: null };
  let project = await select(projectId);
  if (!project) return { propertyId: null, measurementId: null };
  const token = await getAgencyGoogleToken();

  if (!project.gaPropertyId) {
    const displayName =
      project.name?.trim() || (project.websiteUrl && siteHost(project.websiteUrl)) || project.repo;
    const propertyId = await createGa4Property(token, {
      accountId: agencyGaAccountId(),
      displayName,
      timeZone: agencyGaTimeZone(),
    });
    // Two callers racing: only the first write lands, the loser trashes its property.
    const claimed = await db
      .update(hubProject)
      .set({ gaPropertyId: propertyId })
      .where(and(eq(hubProject.id, projectId), isNull(hubProject.gaPropertyId)))
      .returning({ id: hubProject.id });
    if (claimed.length === 0) await deleteGa4Property(token, propertyId).catch(() => undefined);
    project = (await select(projectId))!;
  }

  if (project.gaPropertyId && !project.gaMeasurementId && project.websiteUrl && siteHost(project.websiteUrl)) {
    const measurementId = await createWebStream(token, project.gaPropertyId, project.websiteUrl);
    const claimed = await db
      .update(hubProject)
      .set({ gaMeasurementId: measurementId })
      .where(and(eq(hubProject.id, projectId), isNull(hubProject.gaMeasurementId)))
      .returning({ id: hubProject.id });
    if (claimed.length > 0) project = { ...project, gaMeasurementId: measurementId };
    else project = (await select(projectId))!;
  }

  return { propertyId: project.gaPropertyId, measurementId: project.gaMeasurementId };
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
