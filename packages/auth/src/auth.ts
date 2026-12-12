import { expo } from "@better-auth/expo";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import {
  admin,
  bearer,
  emailOTP,
  genericOAuth,
  magicLink,
} from "better-auth/plugins";
import { and, eq, sql } from "drizzle-orm";

import { ALLOWED_ORIGINS } from "@workspace/trpc/lib/allow-origin";
import { parseRefCookie } from "@workspace/trpc/lib/partners-shared";
import { db } from "@workspace/drizzle/index";
import {
  account,
  partner,
  session,
  user,
  verification,
} from "@workspace/drizzle/schema";
import { email as emailService } from "@workspace/email";
import MagicLink from "@workspace/email/emails/magic-link";
import ResetPassword from "@workspace/email/emails/reset-password";
import SignInCode from "@workspace/email/emails/sign-in-code";
import { reviewCodeFor } from "./review-sign-in";
import VerifyEmail from "@workspace/email/emails/verify-email";

/** JWT payload without verification (the token came straight from the issuer). */
const decodeJwtPayload = (
  token: string | undefined
): Record<string, unknown> | null => {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return null;
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

/**
 * Providers the hub only links (Integrations), never signs in with. Their
 * emails are not trusted for identity, so a sign-in through them could log
 * into whichever user owns that email.
 */
const LINK_ONLY_PROVIDERS = new Set(["resend"]);

type Referral = { code: string; partnerId: string; at: string };

/**
 * The partner code from the 30-day `partner_ref` cookie (set by the api's
 * /api/partners/ref after a ?ref= visit), re-checked against approved
 * partners. Never throws: a referral must not block auth.
 */
const referralFromRequest = async (
  ctx: { headers?: Headers; request?: Request } | null | undefined
): Promise<Referral | null> => {
  try {
    const code = parseRefCookie(
      (ctx?.headers ?? ctx?.request?.headers)?.get("cookie")
    );
    if (!code) return null;
    const [row] = await db
      .select({ id: partner.id, code: partner.code })
      .from(partner)
      .where(
        and(
          sql`lower(${partner.code}) = ${code.toLowerCase()}`,
          eq(partner.status, "approved")
        )
      )
      .limit(1);
    return row?.code
      ? { code: row.code, partnerId: row.id, at: new Date().toISOString() }
      : null;
  } catch (err) {
    console.error("[auth] partner referral lookup failed", err);
    return null;
  }
};

export const auth = betterAuth({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user,
      account,
      session,
      verification,
    },
  }),
  trustedOrigins: ALLOWED_ORIGINS,
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (
        ctx.path === "/sign-in/oauth2" &&
        LINK_ONLY_PROVIDERS.has(String(ctx.body?.providerId ?? ""))
      ) {
        throw new APIError("FORBIDDEN", {
          message: "This provider can only be connected from Integrations.",
        });
      }
    }),
  },
  // Partner referrals (data only): the first valid partner_ref cookie seen at
  // sign-up or sign-in is kept in user.metadata.referral, never overwritten.
  databaseHooks: {
    user: {
      create: {
        before: async (newUser, ctx) => {
          const metadata =
            newUser.metadata && typeof newUser.metadata === "object"
              ? { ...(newUser.metadata as Record<string, unknown>) }
              : {};
          // metadata is a client input: a referral only ever comes from the cookie.
          delete metadata.referral;
          const referral = await referralFromRequest(ctx);
          if (referral) metadata.referral = referral;
          return { data: { ...newUser, metadata } };
        },
      },
    },
    session: {
      create: {
        after: async (newSession, ctx) => {
          const referral = await referralFromRequest(ctx);
          if (!referral) return;
          await db
            .update(user)
            .set({
              metadata: sql`coalesce(${user.metadata}, '{}'::jsonb) || jsonb_build_object('referral', ${JSON.stringify(referral)}::jsonb)`,
            })
            .where(
              and(
                eq(user.id, newSession.userId),
                sql`${user.metadata} -> 'referral' is null`
              )
            )
            .catch((err) =>
              console.error("[auth] partner referral stamp failed", err)
            );
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url, token }) => {
      await emailService.send({
        to: user.email,
        subject: "Reset your Ali Samadii Client Hub password",
        react: ResetPassword({ resetPasswordLink: `${url}?token=${token}` }),
      });
    },
  },
  account: {
    // OAuth tokens (access, refresh, id) are encrypted at rest with the auth
    // secret. Reads go through Better Auth (getAccessToken) or
    // readAccountToken (@workspace/auth/tokens); old plaintext rows still read fine
    // until packages/auth/scripts/encrypt-oauth-tokens.mts encrypts them.
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "github", "resend"],
      allowDifferentEmails: true,
      // Linking an account (Google, GitHub, Resend…) never touches
      // the user row: name/image change only from Account settings.
      updateUserInfoOnLink: false,
    },
  },
  user: {
    deleteUser: {
      enabled: true,
    },
    additionalFields: {
      metadata: {
        type: "json",
      },
      stripeCustomerId: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      // Offline access so Google issues a refresh token — required to read a
      // client's GA4 data server-side long after the consent flow. The
      // analytics.readonly scope is NOT requested here (that would force it on
      // every login); it's asked for only at connect time via linkSocial.
      accessType: "offline",
      prompt: "consent",
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
  },
  advanced: {
    crossSubDomainCookies: {
      enabled: true,
      domain:
        process.env.NODE_ENV === "production" ? "alisamadii.com" : "localhost",
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // Cache duration in seconds (5 minutes)
    },
  },
  plugins: [
    expo(),
    // Owner app (iOS): the session token travels as `Authorization: Bearer`
    // (read from the `set-auth-token` response header after sign-in). URLSession
    // sends no cookie or Origin, so the CSRF origin check does not apply.
    bearer(),
    admin(),
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        const { error: sendError } = await emailService.send({
          to: email,
          subject: "Your Ali Samadii Client Hub sign-in link",
          react: MagicLink({ magicLinkUrl: url }),
        });
        if (sendError) {
          throw new APIError(403, { message: sendError });
        }
      },
    }),
    emailOTP({
      overrideDefaultEmailVerification: true,
      // Account page: a new email is set only after its code is verified
      // (authClient.emailOtp.requestEmailChange + changeEmail).
      changeEmail: { enabled: true },
      // Code sign-in exists for the owner app (iOS) only and never creates an
      // account: unknown emails get the same 200 and no email (no probing).
      // 10 minutes, 5 tries, like the handoff.
      disableSignUp: true,
      expiresIn: 600,
      allowedAttempts: 5,
      // Beta App Review: OWNER_APP_REVIEW_EMAIL gets OWNER_APP_REVIEW_CODE and no
      // email (review-sign-in.ts). `undefined` = Better Auth's random code.
      generateOTP: ({ email, type }) => reviewCodeFor(email, type) ?? undefined,
      async sendVerificationOTP({ email, otp, type }) {
        if (type === "sign-in") {
          if (reviewCodeFor(email, type)) return;
          const { error: sendError } = await emailService.send({
            to: email,
            subject: `${otp} is your Client Hub sign-in code`,
            react: SignInCode({ code: otp }),
          });
          if (sendError) {
            throw new APIError(403, { message: sendError });
          }
        } else if (type === "email-verification" || type === "change-email") {
          const { error: sendError } = await emailService.send({
            to: email,
            subject: `${otp} is your Ali Samadii Client Hub code`,
            react: VerifyEmail({ verificationCode: otp }),
          });

          if (sendError) {
            throw new APIError(403, { message: sendError });
          }
        } else {
          // Send the OTP for password reset
        }
      },
    }),
    genericOAuth({
      config: [
        // Resend: link-only, OAuth 2.1 + PKCE. Access tokens live 15 minutes;
        // refresh tokens rotate on every use (Better Auth stores the new one).
        // full_access lets the hub read domains/emails and mint API keys.
        {
          providerId: "resend",
          clientId: process.env.RESEND_CLIENT_ID ?? "",
          clientSecret: process.env.RESEND_CLIENT_SECRET ?? "",
          authorizationUrl: "https://api.resend.com/oauth/authorize",
          tokenUrl: "https://api.resend.com/oauth/token",
          scopes: ["full_access"],
          pkce: true,
          // Always show Resend's consent screen: each project links its own team.
          prompt: "consent",
          authentication: "post",
          disableSignUp: true,
          // No userinfo endpoint: identify the grant from the access-token JWT.
          getUserInfo: async (tokens) => {
            const claims = decodeJwtPayload(tokens.accessToken);
            const id = String(claims?.team_id ?? claims?.sub ?? "");
            if (!id) return null;
            const email =
              typeof claims?.email === "string"
                ? claims.email
                : `resend-${id}@users.noreply.alisamadii.com`;
            // Identity only: the user row is never updated from a link. Better
            // Auth still requires a name.
            const name =
              typeof claims?.team_name === "string"
                ? claims.team_name
                : "Resend";
            return { id, email, name, emailVerified: false };
          },
        },
      ],
    }),
    nextCookies(),
  ],
});
