import "server-only";

import { eq, inArray, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { hubProject, subscriptions } from "@workspace/drizzle/schema";

import { type AppId, planAllowsApp } from "../apps";
import { createHttpError, toTRPCError } from "../cms/errors";
import {
  FREE_PLAN,
  canUse,
  entitlementFor,
  FEATURES,
  type Entitlement,
  type Feature,
} from "./plans";

// Server side of the plan catalog (./plans): reads each project's
// subscription row (synced by the Stripe webhook on metadata.projectId) and turns
// it into an Entitlement. Every gate and the hub's usePlans hook go through
// here, so "what can this project do" has exactly one answer.

// The tenant key is the subscription's metadata, not a column: a sub grants
// access to whatever `metadata.projectId` names (website repo or agency client).
const metaProjectId = sql<string>`${subscriptions.metadata} ->> 'projectId'`;

const subscriptionColumns = {
  projectId: metaProjectId,
  status: subscriptions.status,
  priceId: subscriptions.priceId,
  cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
  // Custom-priced client plans carry their tier here (see project_offer).
  metaPlan: sql<string | null>`${subscriptions.metadata} ->> 'plan'`,
};

// Admin demo grants (admin › Projects): the end time per project. Only uuids
// can match hub_project.id; other ids (legacy keys) simply have no grant.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fullAccessGrants = async (projectIds: string[]): Promise<Map<string, Date>> => {
  const ids = projectIds.filter((id) => UUID.test(id));
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: hubProject.id, until: hubProject.fullAccessUntil })
    .from(hubProject)
    .where(inArray(hubProject.id, ids));
  return new Map(rows.flatMap((row) => (row.until ? [[row.id, row.until] as const] : [])));
};

/** Entitlements for many projects in one query (missing row = website:free). */
const getEntitlements = async (projectIds: string[]): Promise<Entitlement[]> => {
  if (!projectIds.length) return [];
  const [rows, grants] = await Promise.all([
    db.select(subscriptionColumns).from(subscriptions).where(inArray(metaProjectId, projectIds)),
    fullAccessGrants(projectIds),
  ]);
  const byProject = new Map(rows.map((row) => [row.projectId, row]));
  return projectIds.map((projectId) =>
    entitlementFor(projectId, byProject.get(projectId) ?? null, grants.get(projectId))
  );
};

const getEntitlement = async (projectId: string): Promise<Entitlement> => {
  const [[row], grants] = await Promise.all([
    db.select(subscriptionColumns).from(subscriptions).where(eq(metaProjectId, projectId)).limit(1),
    fullAccessGrants([projectId]),
  ]);
  return entitlementFor(projectId, row ?? null, grants.get(projectId));
};

/**
 * The feature gate for procedures: throws 402 unless the project's tier
 * includes `feature`, for every user (admins too). 402 is reserved for this gate, the hub
 * opens the purchase dialog on it. A DB failure is a 503, so "store is down"
 * never reads as "not subscribed". Thrown as a ready TRPCError because gate
 * calls sit outside the routers' try/toTRPCError blocks.
 */
const requireFeature = async (
  user: { email: string; role?: string | null },
  projectId: string,
  feature: Feature
): Promise<void> => {
  let entitlement: Entitlement;
  try {
    entitlement = await getEntitlement(projectId);
  } catch (error) {
    console.error(`Plan check failed for repo ${projectId}`, error);
    throw toTRPCError(
      createHttpError("Could not verify this project's plan. Please try again.", 503)
    );
  }

  if (!canUse(entitlement, feature)) {
    throw toTRPCError(
      createHttpError(`${FEATURES[feature]} isn't included in this project's plan.`, 402)
    );
  }
};

/**
 * The app gate for procedures: same 402 as requireFeature unless the
 * project's plan allows `appId` (planAllowsApp). Without this
 * the hub's "needs an active plan" card (PlanGate) would only be UI.
 */
const requireApp = async (
  user: { email: string; role?: string | null },
  projectId: string,
  appId: AppId
): Promise<void> => {
  let entitlement: Entitlement;
  try {
    entitlement = await getEntitlement(projectId);
  } catch (error) {
    console.error(`Plan check failed for repo ${projectId}`, error);
    throw toTRPCError(
      createHttpError("Could not verify this project's plan. Please try again.", 503)
    );
  }

  if (!planAllowsApp(appId, entitlement)) {
    throw toTRPCError(
      createHttpError("This app isn't included in this project's plan.", 402)
    );
  }
};

/**
 * Paid-plan gate for core pages whose actions cost us money (Local Rank
 * scans): 402 on the free plan. Same 503 rule as requireFeature.
 */
const requirePaidPlan = async (
  user: { email: string; role?: string | null },
  projectId: string,
  what = "This"
): Promise<void> => {
  let entitlement: Entitlement;
  try {
    entitlement = await getEntitlement(projectId);
  } catch (error) {
    console.error(`Plan check failed for repo ${projectId}`, error);
    throw toTRPCError(
      createHttpError("Could not verify this project's plan. Please try again.", 503)
    );
  }

  if (entitlement.plan === FREE_PLAN) {
    throw toTRPCError(createHttpError(`${what} needs a monthly plan.`, 402));
  }
};

/**
 * Of these projects, the ones whose plan includes the app. For crons and
 * public feeds: a connected store only syncs
 * while the project pays.
 */
const projectsAllowingApp = async (projectIds: string[], appId: AppId): Promise<Set<string>> => {
  const entitlements = await getEntitlements([...new Set(projectIds)]);
  return new Set(entitlements.filter((e) => planAllowsApp(appId, e)).map((e) => e.projectId));
};

export { getEntitlement, getEntitlements, projectsAllowingApp, requireApp, requireFeature, requirePaidPlan };
