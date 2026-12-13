import "server-only";

import { createHash } from "crypto";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltySettings, hubProject, hubProjectSlugHistory } from "@workspace/drizzle/schema";

import { DEFAULT_LOYALTY_DESIGN } from "./shared";
import { formConfig, loyaltyProject, publishedDesign } from "./settings";
import { API_URL, joinUrl } from "./token";

// The hosted sign-up page lives at /<project slug> on the hub, which has no
// database: it asks the api (GET /api/loyalty/site/<slug>) which project a
// slug is, and what to put in the link preview. Read-only on purpose: a
// crawler opening a link must never create a settings row.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The project behind a slug. Also takes a project id (the old /l/<id> links)
 * and a slug the project had before a rename; `slug` is always the current one.
 */
export async function resolveLoyaltySlug(key: string): Promise<{ projectId: string; slug: string } | null> {
  const value = key.trim().toLowerCase();
  if (!value || value.length > 80) return null;
  if (UUID.test(value)) {
    const row = await db.query.hubProject.findFirst({ where: eq(hubProject.id, value), columns: { id: true, slug: true, hidden: true } });
    return row && !row.hidden ? { projectId: row.id, slug: row.slug } : null;
  }
  const live = await db.query.hubProject.findFirst({ where: eq(hubProject.slug, value), columns: { id: true, slug: true, hidden: true } });
  if (live) return live.hidden ? null : { projectId: live.id, slug: live.slug };
  const [old] = await db
    .select({ id: hubProject.id, slug: hubProject.slug, hidden: hubProject.hidden })
    .from(hubProjectSlugHistory)
    .innerJoin(hubProject, eq(hubProject.id, hubProjectSlugHistory.projectId))
    .where(eq(hubProjectSlugHistory.slug, value))
    .limit(1);
  return old && !old.hidden ? { projectId: old.id, slug: old.slug } : null;
}

/** What the link preview and the share image show: the published form, never the draft. */
export async function loyaltyShare(projectId: string) {
  const [project, settings] = await Promise.all([
    loyaltyProject(projectId),
    db.query.hubLoyaltySettings.findFirst({ where: eq(hubLoyaltySettings.projectId, projectId) }),
  ]);
  if (!project) return null;
  const design = settings ? publishedDesign(settings) : DEFAULT_LOYALTY_DESIGN;
  const form = formConfig(design, project, { enabled: settings?.enabled ?? false, full: false });
  // Changes with anything the image draws, so a new design gets a new image URL.
  const version = createHash("sha256")
    .update(JSON.stringify([form.businessName, form.logoUrl, form.accent, form.heading, form.subheading, form.card, project.slug]))
    .digest("hex")
    .slice(0, 10);
  return {
    projectId,
    slug: project.slug,
    form,
    title: `${form.businessName} rewards`,
    description: form.subheading,
    url: joinUrl(project.slug),
    imageUrl: `${API_URL}/api/loyalty/og/${projectId}?v=${version}`,
  };
}
