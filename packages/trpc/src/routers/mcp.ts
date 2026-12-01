import { TRPCError } from "@trpc/server";
import z from "zod";

import { signScopedToken } from "@workspace/trpc/lib/cms/edit-token";
import { listMcpProjects, listMcpProjectsDetailed } from "@workspace/trpc/lib/cms/mcp-projects";
import { isValidMcpReturnTo, MCP_GRANT_TTL_SECONDS } from "@workspace/trpc/lib/cms/mcp-shared";
import { listMcpGrants, revokeMcpGrant, setMcpGrantProjects } from "@workspace/trpc/lib/content-pilot";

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

  /**
   * AI apps the user has connected that can edit the focused project (MCP
   * Servers page, canvas badge, Home promo): "all websites" grants plus the
   * ones ticked for this project. Each grant's allowlist is resolved against
   * what the user can edit today, so a website they lost access to never
   * shows up as "connected"; a project they can't edit lists nothing.
   */
  connections: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [grants, projects] = await Promise.all([
        listMcpGrants(ctx.session.user.id),
        listMcpProjects(ctx.session.user),
      ]);
      const byId = new Map(projects.map((p) => [p.id, p]));
      if (!byId.has(input.projectId)) return [];
      return grants
        .filter((grant) => grant.allowedProjectIds?.includes(input.projectId) ?? true)
        .map((grant) => ({
          ...grant,
          allProjects: grant.allowedProjectIds === null,
          projects: (grant.allowedProjectIds ?? projects.map((p) => p.id)).flatMap((id) => {
            const project = byId.get(id);
            return project ? [{ id, name: project.name, websiteUrl: project.websiteUrl ?? null }] : [];
          }),
        }));
    }),

  setProjects: authenticatedProcedure
    .input(
      z.object({
        grantId: z.number().int().positive(),
        /** null = every website the user can edit, now and later. */
        projectIds: z.array(z.string().uuid()).max(200).nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      let projectIds: string[] | null = null;
      if (input.projectIds) {
        const editable = new Set((await listMcpProjects(ctx.session.user)).map((p) => p.id));
        projectIds = [...new Set(input.projectIds)].filter((id) => editable.has(id));
        if (!projectIds.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Select at least one website." });
        }
      }
      await setMcpGrantProjects(ctx.session.user.id, input.grantId, projectIds);
      return { ok: true };
    }),

  revoke: authenticatedProcedure
    .input(z.object({ grantId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await revokeMcpGrant(ctx.session.user.id, input.grantId);
      return { ok: true };
    }),
});
