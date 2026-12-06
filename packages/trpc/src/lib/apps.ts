import { FREE_PLAN, type Entitlement, type Feature } from "./payment/plans";

// The paid tools every project lists in the hub sidebar (nothing is
// installed). requireApp gates each one's procedures by plan with this list.
export const APP_IDS = [
  "analytics",
  "google-ads",
  "resend",
  "neon",
  "wix",
  "google-reviews",
  "reviews-ai",
  "uber-eats",
  "doordash",
  "grubhub",
  "shopify",
  "inbox",
] as const;
export type AppId = (typeof APP_IDS)[number];

/** Plan feature an app's data needs; absent = any paid plan. */
export const APP_FEATURES: Partial<Record<AppId, Feature>> = {
  // Inbox (Leads + AI chat, 2026-12-06) keeps the Leads plan feature.
  inbox: "leads",
  analytics: "analytics",
  "google-ads": "ads",
};

/**
 * Whether a project's plan opens an app. Every app needs a paid (monthly)
 * plan; free projects get none. No admin bypass here: requireApp adds it for
 * signed-in admins, crons and public feeds (projectsAllowingApp) never get it.
 */
export const planAllowsApp = (
  appId: AppId,
  entitlement: Pick<Entitlement, "plan" | "features">
): boolean => {
  if (entitlement.plan === FREE_PLAN) return false;
  const feature = APP_FEATURES[appId];
  return !feature || entitlement.features.includes(feature);
};
