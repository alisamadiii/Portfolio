import { TRPCError } from "@trpc/server";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubProject } from "@workspace/drizzle/schema";

import {
  adminProcedure,
  authenticatedProcedure,
  collaboratorProcedure,
  createTRPCRouter,
} from "../../init";
import { accessibleProjectsWhere } from "../../lib/cms/accessible-projects";
import { assertRepoAccessByProjectId } from "../../lib/cms/authz";
import { toTRPCError } from "../../lib/cms/errors";
import {
  getProjectTier,
  getProjectTiers,
  setProjectTier,
} from "../../lib/content-pilot";
import { TIERS, type Tier } from "../../lib/payment/tiers";

// Workspace tiers (Free / Basic / Pro). Stored and enforced by content-pilot;
// the hub reads them for the MCP page and the admin switches them on Billing.
// Later the Stripe webhook calls setProjectTier too.
export const tierRouter = createTRPCRouter({
  get: authenticatedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }): Promise<Tier> => {
      await assertRepoAccessByProjectId(ctx.session.user, input.projectId);
      return getProjectTier(input.projectId);
    }),

  // Every accessible website with its tier, for the MCP Servers page.
  mine: collaboratorProcedure.query(async ({ ctx }) => {
    try {
      const projects = await db
        .select({
          id: hubProject.id,
          name: hubProject.name,
          owner: hubProject.owner,
          repo: hubProject.repo,
          websiteUrl: hubProject.websiteUrl,
        })
        .from(hubProject)
        .where(accessibleProjectsWhere(ctx));
      const tiers = await getProjectTiers(projects.map((p) => p.id));
      return projects.map((project) => ({
        ...project,
        tier: tiers[project.id] ?? ("free" as Tier),
      }));
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      throw toTRPCError(error);
    }
  }),

  set: adminProcedure
    .input(z.object({ projectId: z.string().uuid(), tier: z.enum(TIERS) }))
    .mutation(async ({ input }): Promise<Tier> =>
      setProjectTier(input.projectId, input.tier)
    ),
});
