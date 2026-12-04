import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";

import { readAccountToken } from "@workspace/auth/tokens";
import { db } from "@workspace/drizzle/index";
import { account, hubProject, hubReviewAi } from "@workspace/drizzle/schema";

import z from "zod";

import { authenticatedProcedure, createTRPCRouter } from "../../init";
import {
  GA_SCOPE,
  GBP_SCOPE,
  GSC_SCOPE,
  getIntegrationAccessToken,
  INTEGRATIONS,
  scopeSatisfied,
  type IntegrationId,
} from "../../lib/integrations";

// User-level app connections for the hub Integrations tab. Connect/disconnect
// happen through Better Auth directly (linkSocial / oauth2.link /
// unlinkAccount) — this router only reports status.

const SIGN_IN_SCOPES = new Set([
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
]);

/** True when a grant holds only `required` (plus sign-in scopes). */
const onlyScope = (scope: string | null, required?: string | string[]) => {
  const wanted = new Set(required ? (Array.isArray(required) ? required : [required]) : []);
  return (scope ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .every((entry) => SIGN_IN_SCOPES.has(entry) || wanted.has(entry));
};

export const integrationsRouter = createTRPCRouter({
  // One account-table query answering "is each app connected?" for the caller.
  status: authenticatedProcedure.query(async ({ ctx }) => {
    const providerIds = [...new Set(INTEGRATIONS.map((i) => i.providerId))];
    const rows = await db
      .select({
        providerId: account.providerId,
        accountId: account.accountId,
        scope: account.scope,
        accessTokenExpiresAt: account.accessTokenExpiresAt,
        refreshToken: account.refreshToken,
      })
      .from(account)
      .where(
        and(
          eq(account.userId, ctx.session.user.id),
          inArray(account.providerId, providerIds)
        )
      );
    const now = Date.now();
    return INTEGRATIONS.map((integration) => {
      const row = rows.find(
        (r) =>
          r.providerId === integration.providerId &&
          scopeSatisfied(r.scope, integration.requiredScope)
      );
      // Cheap DB-only health check: a token is dead only when its access token
      // has expired AND there's no refresh token to renew it (e.g. a provider
      // connected without offline access). Expired-but-refreshable is fine.
      const expired =
        !!row?.accessTokenExpiresAt &&
        row.accessTokenExpiresAt.getTime() < now;
      const needsReconnect = !!row && expired && !row.refreshToken;
      return {
        id: integration.id,
        providerId: integration.providerId,
        connected: !!row,
        needsReconnect,
        // Provider-side account id — needed by authClient.unlinkAccount.
        accountId: row?.accountId ?? null,
      };
    });
  }),

  // Remove an integration's account link. Server-side instead of Better
  // Auth's unlink-account endpoint: that one runs freshSessionMiddleware and
  // rejects any session older than the freshness window, which made
  // disconnect silently unusable in practice.
  disconnect: authenticatedProcedure
    .input(
      z.object({
        id: z.enum(["google-analytics", "google-calendar", "resend"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const integration = INTEGRATIONS.find((entry) => entry.id === input.id);
      if (!integration) throw new TRPCError({ code: "NOT_FOUND" });

      const rows = await db
        .select({
          id: account.id,
          scope: account.scope,
          accessToken: account.accessToken,
          refreshToken: account.refreshToken,
        })
        .from(account)
        .where(
          and(
            eq(account.userId, ctx.session.user.id),
            eq(account.providerId, integration.providerId)
          )
        );
      const target = integration.requiredScope
        ? rows.find((row) => scopeSatisfied(row.scope, integration.requiredScope))
        : rows[0];
      if (!target) return { success: true };

      const [{ total }] = (await db
        .select({ total: sql`count(*)` })
        .from(account)
        .where(eq(account.userId, ctx.session.user.id))) as [
        { total: number | string },
      ];
      if (Number(total) <= 1) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "This is your only sign-in method, so it can't be removed.",
        });
      }

      // One Google account row carries EVERY Google scope the user granted
      // (Better Auth links with include_granted_scopes), so deleting it for
      // one integration drops the others too. Refuse while another project
      // feature still runs on this account's token.
      if (integration.providerId === "google") {
        const inUse: string[] = [];
        if (input.id !== "google-analytics" && scopeSatisfied(target.scope, GA_SCOPE)) {
          const [ga] = await db
            .select({ id: hubProject.id })
            .from(hubProject)
            .where(eq(hubProject.gaConnectedUserId, ctx.session.user.id))
            .limit(1);
          if (ga) inUse.push("Google Analytics");
        }
        if (scopeSatisfied(target.scope, GSC_SCOPE)) {
          const [gsc] = await db
            .select({ id: hubProject.id })
            .from(hubProject)
            .where(eq(hubProject.gscConnectedUserId, ctx.session.user.id))
            .limit(1);
          if (gsc) inUse.push("Search Console");
        }
        if (scopeSatisfied(target.scope, GBP_SCOPE)) {
          const [reviews] = await db
            .select({ id: hubReviewAi.id })
            .from(hubReviewAi)
            .where(eq(hubReviewAi.connectedUserId, ctx.session.user.id))
            .limit(1);
          if (reviews) inUse.push("Reviews AI");
        }
        if (inUse.length) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `This Google account also runs ${inUse.join(" and ")}. Disconnect ${inUse.length > 1 ? "those" : "that"} first.`,
          });
        }
      }

      // Best-effort revoke at Google so the grant disappears from the user's
      // Google account permissions too; the row delete is what matters.
      // Google revokes the WHOLE grant (every scope, every client in the Cloud
      // project, e.g. the agency Google Ads token), so only revoke when the
      // grant holds nothing but this integration's scope + sign-in basics.
      if (integration.providerId === "google" && onlyScope(target.scope, integration.requiredScope)) {
        const token =
          (await readAccountToken(target.refreshToken)) ??
          (await readAccountToken(target.accessToken));
        if (token) {
          await fetch("https://oauth2.googleapis.com/revoke", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token }),
          }).catch(() => {});
        }
      }

      // Resend: revoking the refresh token ends the whole grant.
      const resendRefresh =
        integration.providerId === "resend"
          ? await readAccountToken(target.refreshToken)
          : null;
      if (resendRefresh) {
        await fetch("https://api.resend.com/oauth/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: process.env.RESEND_CLIENT_ID ?? "",
            client_secret: process.env.RESEND_CLIENT_SECRET ?? "",
            token: resendRefresh,
            token_type_hint: "refresh_token",
          }),
        }).catch(() => {});
      }

      await db.delete(account).where(eq(account.id, target.id));
      return { success: true };
    }),

  // Who the connected Google account actually is (email/name/avatar). The
  // account table only stores tokens + the numeric Google id, so this asks
  // Google's userinfo endpoint with the stored token — the sign-in profile
  // on `user` can be a different Google account than the integration one.
  profile: authenticatedProcedure
    .input(z.object({ id: z.enum(["google-analytics", "google-calendar"]) }))
    .query(async ({ ctx, input }) => {
      try {
        const token = await getIntegrationAccessToken(
          ctx.session.user.id,
          input.id as IntegrationId
        );
        const res = await fetch(
          "https://www.googleapis.com/oauth2/v3/userinfo",
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) return null;
        const data = (await res.json()) as {
          email?: string;
          name?: string;
          picture?: string;
        };
        return {
          email: data.email ?? null,
          name: data.name ?? null,
          picture: data.picture ?? null,
        };
      } catch {
        // Not connected / revoked — the status query drives that UI state.
        return null;
      }
    }),
});
