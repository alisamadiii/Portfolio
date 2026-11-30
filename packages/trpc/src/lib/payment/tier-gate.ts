import "server-only";

import { createHttpError, toTRPCError } from "../cms/errors";
import { getProjectTier } from "../content-pilot";
import { tierAllowsAi } from "./tiers";

/**
 * The AI chat / MCP gate: the workspace tier lives in content-pilot, which
 * enforces it for every caller, so admins get no bypass here either (set the
 * tier to Basic or Pro to use AI on a site). 402 opens the hub's purchase
 * dialog; a pilot outage keeps its own error, never "not subscribed".
 */
export const requireAiTier = async (projectId: string): Promise<void> => {
  const tier = await getProjectTier(projectId);
  if (!tierAllowsAi(tier)) {
    throw toTRPCError(
      createHttpError(
        "AI chat isn't included in this website's Free plan.",
        402
      )
    );
  }
};
