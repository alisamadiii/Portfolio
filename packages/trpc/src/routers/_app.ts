import { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { createTRPCRouter } from "../init";
import { agencyRouter } from "./agency";
import { aiChatRouter } from "./ai-chat";
import { inboxRouter } from "./inbox";
import { analyticsRouter } from "./integrations/analytics";
import { searchConsoleRouter } from "./integrations/search-console";
import { authRouter } from "./auth";
import { clientUpdatesRouter } from "./client-updates";
import { clientWebsitesRouter } from "./client-websites";
import { cmsRouter } from "./cms/index";
import { contactRouter } from "./contact";
import { deployRouter } from "./deploy";
import { emailsRouter } from "./emails";
import { inspirationRouter } from "./inspiration";
import { integrationsRouter } from "./integrations/index";
import { leadsRouter } from "./leads";
import { localRankRouter } from "./local-rank";
import { rankingRouter } from "./ranking";
import { loyaltyRouter } from "./loyalty";
import { mcpRouter } from "./mcp";
import { partnersRouter } from "./partners";
import { paymentsRouter } from "./payments";
import { plansRouter } from "./plans";
import { usageRouter } from "./usage";
import { productsRouter } from "./products";
import { projectRouter } from "./project";
import { notificationsRouter } from "./notifications";
import { ownerAppRouter } from "./owner-app";
import { workspaceRouter } from "./workspace";
import { shopifyRouter } from "./shopify";
import { siteMonitorRouter } from "./site-monitor";
import { uberEatsRouter } from "./uber-eats";
import { doordashRouter } from "./doordash";
import { grubhubRouter } from "./grubhub";
import { wixRouter } from "./wix";
import { sourcesRouter } from "./sources";
import { statsRouter } from "./stats";
import { uploadsRouter } from "./uploads";
import { usersRouter } from "./users";
import { websitesRouter } from "./stripe/websites";

export const appRouter = createTRPCRouter({
  aiChat: aiChatRouter,
  inbox: inboxRouter,
  notifications: notificationsRouter,
  auth: authRouter,
  users: usersRouter,
  products: productsRouter,
  payments: paymentsRouter,
  partners: partnersRouter,
  plans: plansRouter,
  usage: usageRouter,
  sources: sourcesRouter,
  stats: statsRouter,
  uploads: uploadsRouter,
  contact: contactRouter,
  emails: emailsRouter,
  analytics: analyticsRouter,
  searchConsole: searchConsoleRouter,
  integrations: integrationsRouter,
  deploy: deployRouter,
  cms: cmsRouter,
  project: projectRouter,
  workspace: workspaceRouter,
  websites: websitesRouter,
  leads: leadsRouter,
  agency: agencyRouter,
  wix: wixRouter,
  clientUpdates: clientUpdatesRouter,
  clientWebsites: clientWebsitesRouter,
  inspiration: inspirationRouter,
  localRank: localRankRouter,
  ranking: rankingRouter,
  loyalty: loyaltyRouter,
  ownerApp: ownerAppRouter,
  uberEats: uberEatsRouter,
  shopify: shopifyRouter,
  doordash: doordashRouter,
  grubhub: grubhubRouter,
  siteMonitor: siteMonitorRouter,
  mcp: mcpRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type RouterInputs = inferRouterInputs<AppRouter>;
