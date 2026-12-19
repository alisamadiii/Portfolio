import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubAlertState, hubChatConversation, hubLoyaltySettings } from "@workspace/drizzle/schema";

import { cmsProcedure, createTRPCRouter } from "../init";
import { isDismissable, isSnoozable, SNOOZE_MS } from "../lib/home/alerts-shared";
import { chatNeedsReply, leadNeedsReply } from "../lib/inbox/needs-reply";
import { ensureInboxSettings } from "../lib/inbox/settings";
import { requireApp } from "../lib/payment/entitlements";

// Home alerts (lib/home/alerts-shared.ts builds them in the hub). This router
// gives the signals only the server can read cheaply, and stores a person's
// snoozes and dismissals. Nothing here sends anything.

const alertId = z.string().trim().min(3).max(300);

const inboxAllowed = async (user: { email: string; role?: string | null }, projectId: string) => {
  try {
    await requireApp(user, projectId, "inbox");
    return true;
  } catch {
    return false;
  }
};

export const homeRouter = createTRPCRouter({
  /** This person's snoozes and dismissals on this project, by alert id. */
  state: cmsProcedure.query(async ({ ctx }) => {
    const rows = await db.query.hubAlertState.findMany({
      where: and(eq(hubAlertState.userId, ctx.user.id), eq(hubAlertState.projectId, ctx.projectId)),
      columns: { alertId: true, snoozedUntil: true, dismissedAt: true },
    });
    return Object.fromEntries(rows.map((r) => [r.alertId, { snoozedUntil: r.snoozedUntil, dismissedAt: r.dismissedAt }]));
  }),

  /**
   * Server-side signals: contacts waiting for a reply (with when they started
   * waiting), the first lead from Google, whether Loyalty is in use.
   */
  signals: cmsProcedure.query(async ({ ctx }) => {
    const [inbox, firstGoogle, loyalty] = await Promise.all([
      inboxAllowed(ctx.user, ctx.projectId),
      db
        .select({ at: agencyLead.createdAt })
        .from(agencyLead)
        .where(
          and(
            eq(agencyLead.projectId, ctx.projectId),
            ne(agencyLead.status, "spam"),
            or(
              eq(agencyLead.channel, "google_ads"),
              and(eq(agencyLead.channel, "organic_search"), sql`${agencyLead.referrer} ilike '%google.%'`)
            )
          )
        )
        .orderBy(asc(agencyLead.createdAt))
        .limit(1),
      db.query.hubLoyaltySettings.findFirst({
        where: eq(hubLoyaltySettings.projectId, ctx.projectId),
        columns: { publishedAt: true },
      }),
    ]);

    let waitingLeads: { key: string; name: string | null; since: string }[] = [];
    if (inbox) {
      const settings = await ensureInboxSettings(ctx.projectId);
      // Waiting since: the oldest open handoff on the contact, else when the lead came in.
      const since = sql<Date>`coalesce((select min(${hubChatConversation.needsReplyAt}) from ${hubChatConversation} where ${hubChatConversation.leadId} = ${agencyLead.id} and ${chatNeedsReply(settings)}), ${agencyLead.createdAt})`;
      const [leads, chats] = await Promise.all([
        db
          .select({ id: agencyLead.id, name: agencyLead.name, since })
          .from(agencyLead)
          .where(and(eq(agencyLead.projectId, ctx.projectId), ne(agencyLead.status, "spam"), leadNeedsReply(settings)))
          .orderBy(asc(since))
          .limit(20),
        db
          .select({ id: hubChatConversation.id, name: hubChatConversation.contactName, since: hubChatConversation.needsReplyAt })
          .from(hubChatConversation)
          .where(
            and(
              eq(hubChatConversation.projectId, ctx.projectId),
              isNull(hubChatConversation.leadId),
              sql`${hubChatConversation.messageCount} > 0`,
              chatNeedsReply(settings)
            )
          )
          .orderBy(asc(hubChatConversation.needsReplyAt))
          .limit(20),
      ]);
      waitingLeads = [
        ...leads.map((l) => ({ key: `lead-${l.id}`, name: l.name, since: new Date(l.since).toISOString() })),
        ...chats.filter((c) => c.since).map((c) => ({ key: `chat-${c.id}`, name: c.name, since: c.since!.toISOString() })),
      ].sort((a, b) => a.since.localeCompare(b.since));
    }

    return {
      inbox,
      waitingLeads,
      firstGoogleLeadAt: firstGoogle[0]?.at.toISOString() ?? null,
      loyaltyPublished: loyalty?.publishedAt != null,
    };
  }),

  /** Hide a warning for one day. Critical and "Broken" alerts can't be snoozed. */
  snooze: cmsProcedure.input(z.object({ alertId })).mutation(async ({ ctx, input }) => {
    if (!isSnoozable(input.alertId)) throw new TRPCError({ code: "BAD_REQUEST", message: "This alert can't be snoozed." });
    const snoozedUntil = new Date(Date.now() + SNOOZE_MS);
    await db
      .insert(hubAlertState)
      .values({ userId: ctx.user.id, projectId: ctx.projectId, alertId: input.alertId, snoozedUntil })
      .onConflictDoUpdate({
        target: [hubAlertState.userId, hubAlertState.projectId, hubAlertState.alertId],
        set: { snoozedUntil },
      });
  }),

  /** Hide an announcement for good. */
  dismiss: cmsProcedure.input(z.object({ alertId })).mutation(async ({ ctx, input }) => {
    if (!isDismissable(input.alertId)) throw new TRPCError({ code: "BAD_REQUEST", message: "This alert can't be dismissed." });
    const dismissedAt = new Date();
    await db
      .insert(hubAlertState)
      .values({ userId: ctx.user.id, projectId: ctx.projectId, alertId: input.alertId, dismissedAt })
      .onConflictDoUpdate({
        target: [hubAlertState.userId, hubAlertState.projectId, hubAlertState.alertId],
        set: { dismissedAt },
      });
  }),
});
