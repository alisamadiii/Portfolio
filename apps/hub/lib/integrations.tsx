import type { ReactNode } from "react";

// ─── Integrations registry (client side) ─────────────────────────
// One entry per installable app on the /integrations page. Adding an app =
// one entry here + a matching entry in packages/trpc lib/integrations
// (+ a genericOAuth config in @workspace/auth if it's a new OAuth provider).
// `id` must match the server registry — status rows are joined on it.
// Google Analytics and Search Console are not here on purpose: they run on
// the agency's own Google account for every project (GOOGLE_ANALYTICS_* env).

export type IntegrationApp = {
  id: string;
  name: string;
  description: string;
  logo: ReactNode;
  /** Kicks off the OAuth consent flow; the provider redirects back to callbackURL. */
  connect: (callbackURL: string) => Promise<{ message?: string } | null>;
  /**
   * Disconnect removes the whole provider link (Better Auth has no per-scope
   * revoke) — set when that deserves an extra warning, i.e. the provider is
   * also a sign-in method.
   */
  unlinkWarning?: string;
};

export const INTEGRATION_APPS: IntegrationApp[] = [];
