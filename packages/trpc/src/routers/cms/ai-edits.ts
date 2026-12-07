import { TRPCError } from "@trpc/server";

import { signEditToken, type EditTokenLimits } from "@workspace/trpc/lib/cms/edit-token";
import { getEntitlement, requireFeature } from "@workspace/trpc/lib/payment/entitlements";

import { cmsProcedure, createTRPCRouter } from "../../init";
import { isAdminUser, roleAtLeast } from "../../lib/authz-shared";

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
    return { token };
  }),
});
