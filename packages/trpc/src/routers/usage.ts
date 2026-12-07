import z from "zod";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { conversationsToday, nextUtcDayStart, nextUtcMonthStart } from "../lib/ai-chat/limits";
import { isAdminUser } from "../lib/authz-shared";
import { assertRepoAccessByProjectId } from "../lib/cms/authz";
import { getProjectUsage } from "../lib/content-pilot";
import { getEntitlement } from "../lib/payment/entitlements";
import { upgradeTarget, type PlanKey } from "../lib/payment/plans";

// Usage against the plan's caps, for the hub header meter and the editor's
// limit pane. Chat conversations are counted here (hub DB); AI edits are
// counted by content-pilot, which owns the transcripts. `used: null` = the
// pilot could not be reached.

export type UsageCounter = { used: number | null; limit: number | null };

export type ProjectUsageReport = {
  plan: PlanKey;
  label: string;
  /** Admins are never capped on edits; the meter still shows the client's numbers. */
  exempt: boolean;
  /** The sold tier to upgrade to, or null (then the UI offers a request dialog). */
  upgradeTo: PlanKey | null;
  chat: UsageCounter;
  edits: { day: UsageCounter; month: UsageCounter };
  /** ISO timestamps of the next UTC day / month boundary. */
  resetsAt: { day: string; month: string };
};

export const usageRouter = createTRPCRouter({
  get: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }): Promise<ProjectUsageReport> => {
      await assertRepoAccessByProjectId(ctx.session.user, input.projectId);
      const entitlement = await getEntitlement(input.projectId);
      const { limits } = entitlement;
      const wantsEdits = limits.websiteEditsPerDay !== null || limits.websiteEditsPerMonth !== null;
      const [chatUsed, pilot] = await Promise.all([
        limits.chatConversationsPerDay !== null ? conversationsToday(input.projectId) : 0,
        wantsEdits ? getProjectUsage(input.projectId) : null,
      ]);
      const now = new Date();
      return {
        plan: entitlement.plan,
        label: entitlement.label,
        exempt: isAdminUser(ctx.session.user),
        upgradeTo: upgradeTarget(entitlement.plan),
        chat: { used: chatUsed, limit: limits.chatConversationsPerDay },
        edits: {
          day: { used: wantsEdits ? (pilot?.editsToday ?? null) : 0, limit: limits.websiteEditsPerDay },
          month: { used: wantsEdits ? (pilot?.editsThisMonth ?? null) : 0, limit: limits.websiteEditsPerMonth },
        },
        resetsAt: { day: nextUtcDayStart(now).toISOString(), month: nextUtcMonthStart(now).toISOString() },
      };
    }),
});
