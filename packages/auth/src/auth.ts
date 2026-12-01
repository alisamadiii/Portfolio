import { expo } from "@better-auth/expo";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import {
  admin,
  emailOTP,
  genericOAuth,
  magicLink,
  phoneNumber,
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
import VerifyEmail from "@workspace/email/emails/verify-email";

import { formatPhone, parseIdentifier, phonePlaceholderEmail } from "./phone";
import { sendSms } from "./sms";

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
const LINK_ONLY_PROVIDERS = new Set(["netlify", "resend", "neon"]);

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
      trustedProviders: ["google", "github", "netlify", "resend", "neon"],
      allowDifferentEmails: true,
      // Linking an account (Google, GitHub, Netlify, Resend…) never touches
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
  rateLimit: {
    customRules: {
      // Every code is a paid SMS: 3 sends per number/IP per minute.
      "/phone-number/send-otp": { window: 60, max: 3 },
    },
  },
  plugins: [
    expo(),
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
      async sendVerificationOTP({ email, otp, type }) {
        if (type === "sign-in") {
          // Send the OTP for sign in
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
    // Phone sign-in / sign-up: "Email or phone number" on the hub auth forms.
    // A phone user gets a 6-digit SMS code (no password). A new number creates
    // the account on first verify with a placeholder email (no inbox;
    // @workspace/email skips it). Numbers are only ever set through the code.
    phoneNumber({
      otpLength: 6,
      expiresIn: 5 * 60,
      allowedAttempts: 3,
      phoneNumberValidator: (number) =>
        parseIdentifier(number)?.kind === "phone",
      async sendOTP({ phoneNumber: to, code }) {
        const { error } = await sendSms({
          to,
          text: `${code} is your Ali Samadii Client Hub code. It expires in 5 minutes.`,
        });
        if (error) {
          throw new APIError(403, { message: error });
        }
      },
      signUpOnVerification: {
        getTempEmail: phonePlaceholderEmail,
        getTempName: formatPhone,
      },
    }),
    // Netlify: link-only (hub Integrations), never a sign-in method. The
    // token deploys the user's upload projects to their own Netlify account.
    // Netlify tokens don't expire, so there is no refresh token.
    genericOAuth({
      config: [
        {
          providerId: "netlify",
          clientId: process.env.NETLIFY_CLIENT_ID ?? "",
          clientSecret: process.env.NETLIFY_CLIENT_SECRET ?? "",
          authorizationUrl: "https://app.netlify.com/authorize",
          tokenUrl: "https://api.netlify.com/oauth/token",
          disableSignUp: true,
          getUserInfo: async (tokens) => {
            const res = await fetch("https://api.netlify.com/api/v1/user", {
              headers: { Authorization: `Bearer ${tokens.accessToken}` },
            });
            if (!res.ok) return null;
            const profile = (await res.json()) as {
              id: string;
              email: string;
              full_name?: string | null;
            };
            // Identity only: the user row is never updated from a link. Better
            // Auth still requires a name, so fall back to the email.
            return {
              id: profile.id,
              email: profile.email,
              name: profile.full_name || profile.email,
              emailVerified: false,
            };
          },
        },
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
        // Neon: link-only, OAuth + PKCE (partner client from Neon). offline +
        // offline_access return a refresh token. The hub lists/creates the
        // client's Neon projects and reads branches + connection strings.
        {
          providerId: "neon",
          clientId: process.env.NEON_CLIENT_ID ?? "",
          clientSecret: process.env.NEON_CLIENT_SECRET ?? "",
          authorizationUrl: "https://oauth2.neon.tech/oauth2/auth",
          tokenUrl: "https://oauth2.neon.tech/oauth2/token",
          scopes: [
            "openid",
            "offline",
            "offline_access",
            "urn:neoncloud:projects:create",
            "urn:neoncloud:projects:read",
            "urn:neoncloud:orgs:read",
          ],
          pkce: true,
          prompt: "consent",
          authentication: "post",
          disableSignUp: true,
          getUserInfo: async (tokens) => {
            const res = await fetch(
              "https://console.neon.tech/api/v2/users/me",
              {
                headers: { Authorization: `Bearer ${tokens.accessToken}` },
              }
            );
            if (!res.ok) return null;
            const profile = (await res.json()) as {
              id?: string;
              email?: string;
              name?: string;
              last_name?: string;
            };
            if (!profile.id) return null;
            const email =
              profile.email ||
              `neon-${profile.id}@users.noreply.alisamadii.com`;
            // Identity only: the user row is never updated from a link. Better
            // Auth still requires a name.
            return {
              id: profile.id,
              email,
              name:
                [profile.name, profile.last_name].filter(Boolean).join(" ") ||
                email,
              emailVerified: false,
            };
          },
        },
      ],
    }),
    nextCookies(),
  ],
});
