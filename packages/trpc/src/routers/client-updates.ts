import { createElement } from "react";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyClient, hubProject, hubClientUpdate, user, type ClientUpdateAnswer } from "@workspace/drizzle/schema";
import { email } from "@workspace/email";
import ClientUpdateReminderEmail from "@workspace/email/emails/client-update-reminder";
import { company, urls } from "@workspace/ui/lib/company";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { isAdminUser, roleAtLeast } from "../lib/authz-shared";
import { hostOf } from "../lib/agency/origins";
import { resolveProjectRole } from "../lib/cms/project-access";
import { notify } from "../lib/notifications/notify";
import { notificationTemplates } from "../lib/notifications/templates";
import { publicObjectUrl } from "../lib/r2";
import { answerSchema, answeredCount, questions, updateContentSchema } from "../lib/client-updates-shared";

// Client updates: free on every project. Project access reads, content
// editors answer, only admins write the updates. Saving never notifies
// anyone; the only email is the admin's explicit "Send reminder" (remind).
const projectProcedure = authenticatedProcedure
  .input(z.object({ projectId: z.string().uuid() }))
  .use(async ({ next, ctx, input }) => {
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, input.projectId),
      columns: { id: true, githubConnectedUserId: true },
    });
    if (!project) throw new TRPCError({ code: "NOT_FOUND" });
    const role = await resolveProjectRole(ctx.session.user, {
      projectId: project.id,
      githubConnectedUserId: project.githubConnectedUserId,
    });
    if (!role) throw new TRPCError({ code: "FORBIDDEN", message: "No access to this project." });
    return next({ ctx: { ...ctx, role, projectId: project.id } });
  });

const adminWriteProcedure = projectProcedure.use(async ({ next, ctx }) => {
  if (!isAdminUser(ctx.session.user)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admins only." });
  }
  return next({ ctx });
});

/** Done = every question answered, or an admin marked it done. */
const doneState = (r: Pick<typeof hubClientUpdate.$inferSelect, "sections" | "answers" | "completedAt">) => {
  const counts = answeredCount(r.sections, r.answers);
  return { ...counts, done: r.completedAt != null || counts.answered >= counts.total };
};

const findRow = async (projectId: string, id: string) => {
  const row = await db.query.hubClientUpdate.findFirst({
    where: and(eq(hubClientUpdate.id, id), eq(hubClientUpdate.projectId, projectId)),
  });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Update not found." });
  return row;
};

export const clientUpdatesRouter = createTRPCRouter({
  list: projectProcedure.query(async ({ ctx }) => {
    const rows = await db.query.hubClientUpdate.findMany({
      where: eq(hubClientUpdate.projectId, ctx.projectId),
      orderBy: desc(hubClientUpdate.createdAt),
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.createdAt,
      answeredAt: r.answeredAt,
      completedAt: r.completedAt,
      ...doneState(r),
    }));
  }),

  get: projectProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => findRow(ctx.projectId, input.id)),

  saveAnswers: projectProcedure
    .input(z.object({ id: z.string().uuid(), answers: z.record(z.string(), answerSchema) }))
    .mutation(async ({ ctx, input }) => {
      if (!roleAtLeast(ctx.role, "content-editor")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You have view-only access." });
      }
      const row = await findRow(ctx.projectId, input.id);
      // Only keys that are questions in this update; answers to
      // questions the admin later removed stay untouched.
      const ids = new Set(questions(row.sections).map((q) => q.id));
      const next: Record<string, ClientUpdateAnswer> = { ...row.answers };
      for (const [key, value] of Object.entries(input.answers)) {
        if (ids.has(key)) next[key] = value;
      }
      const now = new Date();
      await db
        .update(hubClientUpdate)
        .set({ answers: next, answeredBy: ctx.session.user.id, answeredAt: now, updatedAt: now })
        .where(eq(hubClientUpdate.id, row.id));
      return { answeredAt: now, ...answeredCount(row.sections, next) };
    }),

  create: adminWriteProcedure.input(updateContentSchema).mutation(async ({ ctx, input }) => {
    const [row] = await db
      .insert(hubClientUpdate)
      .values({ projectId: ctx.projectId, title: input.title, intro: input.intro, sections: input.sections })
      .returning({ id: hubClientUpdate.id });
    return row!;
  }),

  update: adminWriteProcedure
    .input(updateContentSchema.extend({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await findRow(ctx.projectId, input.id);
      await db
        .update(hubClientUpdate)
        .set({ title: input.title, intro: input.intro, sections: input.sections, updatedAt: new Date() })
        .where(eq(hubClientUpdate.id, row.id));
      return { id: row.id };
    }),

  /** Admin: mark done even with questions left (or reopen). Never notifies. */
  setDone: adminWriteProcedure
    .input(z.object({ id: z.string().uuid(), done: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const row = await findRow(ctx.projectId, input.id);
      await db
        .update(hubClientUpdate)
        .set(
          input.done
            ? { completedAt: new Date(), completedBy: ctx.session.user.id }
            : { completedAt: null, completedBy: null }
        )
        .where(eq(hubClientUpdate.id, row.id));
      return { ok: true };
    }),

  /**
   * Admin: emails the project owner a reminder to answer this update (and
   * puts it in their hub bell). Only ever sent from the button, never
   * automatically.
   */
  remind: adminWriteProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const row = await findRow(ctx.projectId, input.id);
      const project = await db.query.hubProject.findFirst({
        where: eq(hubProject.id, ctx.projectId),
        columns: { name: true, repo: true, websiteUrl: true, logoKey: true, githubConnectedUserId: true },
      });
      const agencyOwner = await db.query.agencyClient.findFirst({
        where: eq(agencyClient.projectId, ctx.projectId),
        columns: { userId: true },
      });
      const ownerId = project?.githubConnectedUserId ?? agencyOwner?.userId ?? null;
      const owner = ownerId
        ? await db.query.user.findFirst({ where: eq(user.id, ownerId), columns: { id: true, email: true, name: true } })
        : null;
      if (!owner) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This project has no owner to remind." });

      const { answered, total } = answeredCount(row.sections, row.answers);
      const siteName = project?.name?.trim() || hostOf(project?.websiteUrl) || project?.repo || "your website";
      const result = await email.send({
        from: "Ali Samadi Agency <noreply@alisamadii.com>",
        replyTo: company.agencyEmail,
        to: owner.email,
        subject: `Reminder: ${row.title}`,
        react: createElement(ClientUpdateReminderEmail, {
          name: owner.name,
          siteName,
          updateTitle: row.title,
          answered,
          total,
          updateUrl: `${urls.cms}/p/${ctx.projectId}/updates/${row.id}`,
          logoUrl: publicObjectUrl(project?.logoKey),
        }),
      });
      if ("error" in result && result.error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Couldn't send the reminder: ${String(result.error)}` });
      }
      void notify(
        { userId: owner.id, projectId: ctx.projectId },
        notificationTemplates["update.reminder"].build({ updateId: row.id, title: row.title, answered, total })
      );
      return { sentTo: owner.email };
    }),

  remove: adminWriteProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await db
        .delete(hubClientUpdate)
        .where(and(eq(hubClientUpdate.id, input.id), eq(hubClientUpdate.projectId, ctx.projectId)));
      return { ok: true };
    }),
});
