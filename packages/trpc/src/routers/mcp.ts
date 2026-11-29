import { TRPCError } from "@trpc/server";
import z from "zod";

import { signScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { listMcpProjects, listMcpProjectsDetailed } from "@workspace/trpc/lib/cms/mcp-projects";
import { isValidMcpReturnTo, MCP_GRANT_TTL_SECONDS } from "@workspace/trpc/lib/cms/mcp-shared";

import { authenticatedProcedure, createTRPCRouter } from "../init";

/**
 * The hub's half of content-pilot's MCP connector OAuth flow. Pilot bounces
 * the browser to the hub's consent page (apps/hub /mcp/authorize); the page
 * lists what the connector will get (`projects`) and, on Allow, asks the api
 * to mint the signed grant (`approve`) because only the api holds
 * EDIT_TOKEN_SECRET. The browser then carries the grant back to pilot.
 */
export const mcpRouter = createTRPCRouter({
  /** Exactly what pilot receives from POST /api/pilot/mcp/projects: the list plus the left-out websites and why. */
  projects: authenticatedProcedure.query(({ ctx }) => listMcpProjectsDetailed(ctx.session.user)),

  approve: authenticatedProcedure
    .input(
      z.object({
        returnTo: z.string().url().max(2000),
        state: z.string().min(1).max(200),
        /**
         * The websites the user ticked. Pilot stores this allowlist with the
         * grant and never exposes anything else to the AI, even when the
         * user's project list grows later. Omitted = everything they can edit.
         */
        projectIds: z.array(z.string().uuid()).max(200).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isValidMcpReturnTo(input.returnTo, process.env.CONTENT_PILOT_URL)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid return address." });
      }
      let projectIds: string[] | undefined;
      if (input.projectIds) {
        // Only projects the user may actually edit can be granted.
        const editable = new Set((await listMcpProjects(ctx.session.user)).map((p) => p.id));
        projectIds = [...new Set(input.projectIds)].filter((id) => editable.has(id));
        if (!projectIds.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Select at least one website." });
        }
      }
      const secret = process.env.EDIT_TOKEN_SECRET;
      if (!secret) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Connector tokens are not configured on this server.",
        });
      }
      const { id, email, name } = ctx.session.user;
      const grant = signScopedToken(
        { scope: "mcp-grant", sub: id, email, name, nonce: input.state, ...(projectIds ? { projectIds } : {}) },
        secret,
        MCP_GRANT_TTL_SECONDS
      );
      const url = new URL(input.returnTo);
      url.searchParams.set("state", input.state);
      url.searchParams.set("grant", grant);
      return { redirectTo: url.toString() };
    }),
});
