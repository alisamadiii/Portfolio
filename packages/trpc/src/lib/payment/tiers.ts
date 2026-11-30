// Workspace tiers, stored in content-pilot (tier:<projectId>) and enforced
// there. Client-safe: the hub UI imports the labels and gates from here.
// Free = no AI chat or MCP; Basic = AI with today's limits (no new pages, no
// full redesigns); Pro = no limits. Later a Stripe subscription sets it.
export const TIERS = ["free", "basic", "pro"] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_LABELS: Record<Tier, string> = {
  free: "Free",
  basic: "Basic",
  pro: "Pro",
};

export const TIER_DESCRIPTIONS: Record<Tier, string> = {
  free: "No AI chat and no MCP servers.",
  basic: "AI chat and MCP, without new pages or full redesigns.",
  pro: "AI chat and MCP with no limits, including new pages.",
};

export const tierAllowsAi = (tier: Tier | null | undefined) =>
  tier === "basic" || tier === "pro";
