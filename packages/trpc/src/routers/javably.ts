import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { account, hubProject, user } from "@workspace/drizzle/schema";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { isProjectOwner } from "../lib/cms/project-access";
import { isJavablyConfigured, javablySsoUrl, provisionJavablyUser } from "../lib/javably";

// /javably: Javably inside the hub (lib/javably.ts). One Javably account per hub user,
// made from the user's own sign-in methods (Google id, password hash) on first open.
// The password hash only travels api → Javably over HTTPS; the browser gets an SSO URL.
// Only the project's owner sees Javably (Ali, 2026-12-19): not admins, not members.

export const javablyRouter = createTRPCRouter({
  /**
   * Provision (idempotent) and return a fresh one-time sign-in URL: for the iframe, or with
   * `next` for "Open in new tab" (each link works once).
   */
  open: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid(), next: z.string().startsWith("/").max(300).optional() }))
    .mutation(async ({ ctx, input }) => {
    const me = ctx.session.user;
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, input.projectId),
      columns: { id: true, githubConnectedUserId: true },
    });
    if (!project || !(await isProjectOwner(me.id, { projectId: project.id, githubConnectedUserId: project.githubConnectedUserId }))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner of this project can open Javably." });
    }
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

    return { configured: true as const, url: javablySsoUrl(userId, me.email.toLowerCase(), input.next) };
  }),
});
