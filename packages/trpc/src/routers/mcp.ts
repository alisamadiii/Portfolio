import { TRPCError } from "@trpc/server";
import z from "zod";

import { signScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { listMcpProjects } from "@workspace/trpc/lib/cms/mcp-projects";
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
  /** Exactly the list pilot will receive from POST /api/pilot/mcp/projects. */
  projects: authenticatedProcedure.query(({ ctx }) => listMcpProjects(ctx.session.user)),

  approve: authenticatedProcedure
    .input(
      z.object({
        returnTo: z.string().url().max(2000),
        state: z.string().min(1).max(200),
      })
    )
    .mutation(({ ctx, input }) => {
      if (!isValidMcpReturnTo(input.returnTo, process.env.CONTENT_PILOT_URL)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid return address." });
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
        { scope: "mcp-grant", sub: id, email, name, nonce: input.state },
        secret,
        MCP_GRANT_TTL_SECONDS
      );
      const url = new URL(input.returnTo);
      url.searchParams.set("state", input.state);
      url.searchParams.set("grant", grant);
      return { redirectTo: url.toString() };
    }),
});
