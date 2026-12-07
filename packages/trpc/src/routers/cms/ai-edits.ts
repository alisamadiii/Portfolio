import { TRPCError } from "@trpc/server";

import { signEditToken, type EditTokenLimits } from "@workspace/trpc/lib/cms/edit-token";
import { getProjectUsage } from "@workspace/trpc/lib/content-pilot";
import { notify } from "@workspace/trpc/lib/notifications/notify";
import { notificationTemplates } from "@workspace/trpc/lib/notifications/templates";
import { getEntitlement, requireFeature } from "@workspace/trpc/lib/payment/entitlements";
import { usageLevel } from "@workspace/trpc/lib/payment/plans";

import { cmsProcedure, createTRPCRouter } from "../../init";
import { isAdminUser, roleAtLeast } from "../../lib/authz-shared";

// content-pilot enforces the edit caps without calling back, so the hub bell
// checks usage whenever the editor mints a token (background, best effort).
// The dedupe keys keep it to one warning / one cap notice per day or month.
async function notifyEditUsage(projectId: string, limits: EditTokenLimits) {
  const usage = await getProjectUsage(projectId);
  if (!usage) return;
  const day = new Date().toISOString().slice(0, 10);
  const checks = [
    { used: usage.editsToday, limit: limits.editsPerDay ?? null, period: day },
    { used: usage.editsThisMonth, limit: limits.editsPerMonth ?? null, period: day.slice(0, 7) },
  ];
  for (const { used, limit, period } of checks) {
    if (limit === null) continue;
    const level = usageLevel(used, limit);
    if (level === "full") {
      await notify({ projectId }, notificationTemplates["usage.edits_cap"].build({ projectId, limit, period }));
    } else if (level === "warn") {
      await notify({ projectId }, notificationTemplates["usage.edits_warning"].build({ projectId, used, limit, period }));
    }
  }
}

export const aiEditsRouter = createTRPCRouter({
  /**
   * Mints a short-lived, repo-scoped token for the canvas editor iframe. The
   * overlay sends it to the content-pilot intake as a Bearer, so the long-lived
   * content-pilot API key never reaches the browser. Access is gated by
   * `cmsProcedure` (the caller must already have CMS access to owner/repo).
   */
  mintEditToken: cmsProcedure.query(async ({ ctx }) => {
    // Request-a-change is an edit action — view-only collaborators can't mint.
    if (!roleAtLeast(ctx.role, "content-editor")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "View-only access." });
    }
    // AI chat is a paid feature: messages go straight to content-pilot with
    // this token, so gating the mint blocks chat server-side.
    await requireFeature(ctx.user, ctx.projectId, "ai-chat");
    const secret = process.env.EDIT_TOKEN_SECRET;
    if (!secret) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Edit tokens are not configured on this server.",
      });
    }

    // The plan's edit caps ride in the token so content-pilot can enforce
    // them on every message without calling back. Admins get no caps.
    let limits: EditTokenLimits | undefined;
    if (!isAdminUser(ctx.user)) {
      const { limits: l } = await getEntitlement(ctx.projectId);
      if (l.websiteEditsPerDay !== null || l.websiteEditsPerMonth !== null) {
        limits = { editsPerDay: l.websiteEditsPerDay, editsPerMonth: l.websiteEditsPerMonth };
      }
    }
    const token = signEditToken({ projectId: ctx.projectId, ...(limits ? { limits } : {}) }, secret);
    if (limits) void notifyEditUsage(ctx.projectId, limits);
    return { token };
  }),
});
