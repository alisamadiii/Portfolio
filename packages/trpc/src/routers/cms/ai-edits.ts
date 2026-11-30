import { TRPCError } from "@trpc/server";

import { signEditToken } from "@workspace/trpc/lib/cms/edit-token";
import { requireAiTier } from "@workspace/trpc/lib/payment/tier-gate";

import { cmsProcedure, createTRPCRouter } from "../../init";
import { roleAtLeast } from "../../lib/authz-shared";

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
    // AI chat needs a Basic or Pro workspace tier. content-pilot refuses
    // Free messages too; gating the mint shows the upgrade dialog up front.
    await requireAiTier(ctx.projectId);
    const secret = process.env.EDIT_TOKEN_SECRET;
    if (!secret) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Edit tokens are not configured on this server.",
      });
    }

    const token = signEditToken({ projectId: ctx.projectId }, secret);
    return { token };
  }),
});
