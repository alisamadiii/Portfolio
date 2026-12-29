import { TRPCError } from "@trpc/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/index";
import { agencyClient, hubProject, user as userTable } from "@workspace/drizzle/schema";

import { adminProcedure, createTRPCRouter } from "../init";
import { getEntitlements } from "../lib/payment/entitlements";
import { fullAccessActive } from "../lib/payment/plans";
import { projectDisplayName } from "../lib/partners-shared";

// Admin › Projects: every client project, and the timed full access an admin
// gives one for a demo (hub_project.full_access_until). getEntitlement reads
// the end time, so the grant stops on its own; nothing is sent to anyone.

/** Longest grant an admin can give at once (extend for more). */
export const FULL_ACCESS_MAX_DAYS = 90;

const projectId = z.object({ projectId: z.string().uuid() });

export const adminProjectsRouter = createTRPCRouter({
  list: adminProcedure.query(async () => {
    const projects = await db
      .select({
        id: hubProject.id,
        name: hubProject.name,
        websiteUrl: hubProject.websiteUrl,
        repo: hubProject.repo,
        slug: hubProject.slug,
        ownerId: hubProject.githubConnectedUserId,
        fullAccessUntil: hubProject.fullAccessUntil,
        fullAccessBy: hubProject.fullAccessBy,
        syncedAt: hubProject.syncedAt,
      })
      .from(hubProject)
      .where(eq(hubProject.hidden, false))
      .orderBy(desc(hubProject.syncedAt));
    if (!projects.length) return [];

    const ids = projects.map((p) => p.id);
    const [entitlements, agencyOwners] = await Promise.all([
      getEntitlements(ids),
      db
        .select({ projectId: agencyClient.projectId, userId: agencyClient.userId })
        .from(agencyClient)
        .where(inArray(agencyClient.projectId, ids)),
    ]);
    const planOf = new Map(entitlements.map((e) => [e.projectId, e]));
    const agencyOwnerOf = new Map(agencyOwners.map((a) => [a.projectId, a.userId]));

    // Owner = the agency client, else whoever imported the project.
    const ownerIdOf = (p: (typeof projects)[number]) => agencyOwnerOf.get(p.id) ?? p.ownerId;
    const userIds = [
      ...new Set(projects.flatMap((p) => [ownerIdOf(p), p.fullAccessBy]).filter((id): id is string => !!id)),
    ];
    const users = userIds.length
      ? await db
          .select({ id: userTable.id, name: userTable.name, email: userTable.email })
          .from(userTable)
          .where(inArray(userTable.id, userIds))
      : [];
    const userOf = new Map(users.map((u) => [u.id, u]));

    return projects.map((p) => {
      const owner = userOf.get(ownerIdOf(p) ?? "");
      const entitlement = planOf.get(p.id)!;
      const active = fullAccessActive(p.fullAccessUntil);
      return {
        id: p.id,
        name: projectDisplayName(p),
        slug: p.slug,
        websiteUrl: p.websiteUrl,
        owner: owner ? { name: owner.name, email: owner.email } : null,
        // The plan it pays for, not the grant (Full access shows in its own column).
        planLabel: active ? null : entitlement.label,
        stripeStatus: entitlement.status,
        fullAccessUntil: active ? p.fullAccessUntil!.toISOString() : null,
        fullAccessBy: active ? (userOf.get(p.fullAccessBy ?? "")?.name ?? null) : null,
      };
    });
  }),

  grantFullAccess: adminProcedure
    .input(projectId.extend({ until: z.coerce.date() }))
    .mutation(async ({ ctx, input }) => {
      const now = Date.now();
      if (input.until.getTime() <= now + 60_000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a time at least a minute from now." });
      }
      if (input.until.getTime() > now + FULL_ACCESS_MAX_DAYS * 86_400_000) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Full access can run ${FULL_ACCESS_MAX_DAYS} days at most.`,
        });
      }
      const [row] = await db
        .update(hubProject)
        .set({ fullAccessUntil: input.until, fullAccessBy: ctx.session.user.id })
        .where(eq(hubProject.id, input.projectId))
        .returning({ id: hubProject.id });
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
      return { fullAccessUntil: input.until.toISOString() };
    }),

  endFullAccess: adminProcedure.input(projectId).mutation(async ({ input }) => {
    await db
      .update(hubProject)
      .set({ fullAccessUntil: null, fullAccessBy: null })
      .where(eq(hubProject.id, input.projectId));
    return { ok: true };
  }),
});
