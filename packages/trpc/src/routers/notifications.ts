import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubNotification, hubProject } from "@workspace/drizzle/schema";

import { adminProcedure, authenticatedProcedure, createTRPCRouter } from "../init";
import { liveStreamCount } from "../lib/notifications/bus";
import { notificationTemplates, sampleNotification, type NotificationTemplateKey } from "../lib/notifications/templates";
import { notificationIcon } from "../lib/notifications/types";
import { userMemberProjects } from "../lib/project-owner";
import { notify, projectNameSql, toItem } from "../lib/notifications/notify";
import type { NotificationItem } from "../lib/notifications/types";

// The hub's bell: the caller's own notification rows (account + every project
// they're a member of). Rows are written by notify() and pushed live over
// apps/api /api/notifications/stream; this router lists and marks them.

const PAGE = 20;

export const notificationsRouter = createTRPCRouter({
  list: authenticatedProcedure
    .input(
      z.object({
        // createdAt ISO + id of the last row on the previous page.
        cursor: z.object({ createdAt: z.string(), id: z.string().uuid() }).nullish(),
        limit: z.number().int().min(1).max(50).default(PAGE),
      })
    )
    .query(async ({ ctx, input }): Promise<{ items: NotificationItem[]; nextCursor: { createdAt: string; id: string } | null }> => {
      const cursor = input.cursor;
      const rows = await db
        .select({ row: hubNotification, projectName: projectNameSql, logoKey: hubProject.logoKey })
        .from(hubNotification)
        .leftJoin(hubProject, eq(hubProject.id, hubNotification.projectId))
        .where(
          and(
            eq(hubNotification.userId, ctx.session.user.id),
            // created_at has microseconds, the cursor (ISO) only milliseconds:
            // compare at ms precision so same-ms rows aren't skipped.
            cursor
              ? sql`(date_trunc('milliseconds', ${hubNotification.createdAt}), ${hubNotification.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
              : undefined
          )
        )
        .orderBy(desc(sql`date_trunc('milliseconds', ${hubNotification.createdAt})`), desc(hubNotification.id))
        .limit(input.limit + 1);
      const items = rows.slice(0, input.limit).map((r) => toItem(r.row, r.row.projectId ? { name: r.projectName, logoKey: r.logoKey } : null));
      const last = items.at(-1);
      return {
        items,
        nextCursor: rows.length > input.limit && last ? { createdAt: last.createdAt, id: last.id } : null,
      };
    }),

  unreadCount: authenticatedProcedure.query(async ({ ctx }) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(hubNotification)
      .where(and(eq(hubNotification.userId, ctx.session.user.id), isNull(hubNotification.readAt)));
    return row?.count ?? 0;
  }),

  markRead: authenticatedProcedure
    .input(z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      await db
        .update(hubNotification)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(hubNotification.userId, ctx.session.user.id),
            inArray(hubNotification.id, input.ids),
            isNull(hubNotification.readAt)
          )
        );
    }),

  markAllRead: authenticatedProcedure.mutation(async ({ ctx }) => {
    await db
      .update(hubNotification)
      .set({ readAt: new Date() })
      .where(and(eq(hubNotification.userId, ctx.session.user.id), isNull(hubNotification.readAt)));
  }),

  // ─── Admin tester (admin › Users › user › Notifications) ───────
  // Sends any variation, built from its sample, to ONE user only (never the
  // rest of a project), so a send can be checked against what they receive.

  adminTemplates: adminProcedure.query(() =>
    (Object.keys(notificationTemplates) as NotificationTemplateKey[]).map((key) => {
      const preview = sampleNotification(key);
      return {
        key,
        label: notificationTemplates[key].label,
        icon: notificationIcon(preview.type),
        title: preview.title,
        body: preview.body ?? null,
        href: preview.href ?? null,
      };
    })
  ),

  adminProjects: adminProcedure
    .input(z.object({ userId: z.string().min(1) }))
    .query(({ input }) => userMemberProjects(input.userId)),

  adminStatus: adminProcedure.input(z.object({ userId: z.string().min(1) })).query(async ({ input }) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(hubNotification)
      .where(and(eq(hubNotification.userId, input.userId), isNull(hubNotification.readAt)));
    return { liveTabs: liveStreamCount(input.userId), unread: row?.count ?? 0 };
  }),

  adminList: adminProcedure.input(z.object({ userId: z.string().min(1) })).query(async ({ input }) => {
    const rows = await db
      .select({ row: hubNotification, projectName: projectNameSql, logoKey: hubProject.logoKey })
      .from(hubNotification)
      .leftJoin(hubProject, eq(hubProject.id, hubNotification.projectId))
      .where(eq(hubNotification.userId, input.userId))
      .orderBy(desc(hubNotification.createdAt))
      .limit(20);
    return rows.map((r) => toItem(r.row, r.row.projectId ? { name: r.projectName, logoKey: r.logoKey } : null));
  }),

  adminSend: adminProcedure
    .input(
      z.object({
        userId: z.string().min(1),
        key: z.enum(Object.keys(notificationTemplates) as [NotificationTemplateKey, ...NotificationTemplateKey[]]),
        projectId: z.string().uuid().nullish(),
      })
    )
    .mutation(async ({ input }) => {
      const n = sampleNotification(input.key);
      await notify(
        { userId: input.userId, projectId: input.projectId ?? null },
        { ...n, dedupeKey: null, data: { ...(n.data ?? {}), test: true } }
      );
    }),
});
