import { eq, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { account, user } from "@workspace/drizzle/schema";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { isJavablyConfigured, javablySsoUrl, provisionJavablyUser } from "../lib/javably";

// /javably: Javably inside the hub (lib/javably.ts). One Javably account per hub user,
// made from the user's own sign-in methods (Google id, password hash) on first open.
// The password hash only travels api → Javably over HTTPS; the browser gets an SSO URL.

export const javablyRouter = createTRPCRouter({
  /**
   * Provision (idempotent) and return a fresh one-time sign-in URL: for the iframe, or with
   * `next` for "Open in new tab" (each link works once).
   */
  open: authenticatedProcedure
    .input(z.object({ next: z.string().startsWith("/").max(300).optional() }).optional())
    .mutation(async ({ ctx, input }) => {
    const me = ctx.session.user;
    if (!isJavablyConfigured()) return { configured: false as const, url: null };

    const rows = await db
      .select({ providerId: account.providerId, accountId: account.accountId, password: account.password })
      .from(account)
      .where(eq(account.userId, me.id));
    const google = rows.find((r) => r.providerId === "google");
    const credential = rows.find((r) => r.providerId === "credential" && r.password);

    const { userId } = await provisionJavablyUser({
      hubUserId: me.id,
      email: me.email.toLowerCase(),
      emailVerified: Boolean(me.emailVerified),
      name: me.name ?? "",
      image: me.image ?? null,
      google: google ? { accountId: google.accountId } : null,
      passwordHash: credential?.password ?? null,
    });

    await db
      .update(user)
      .set({ metadata: sql`coalesce(${user.metadata}, '{}'::jsonb) || jsonb_build_object('javably', jsonb_build_object('userId', ${userId}::text))` })
      .where(eq(user.id, me.id));

    return { configured: true as const, url: javablySsoUrl(userId, me.email.toLowerCase(), input?.next) };
  }),
});
