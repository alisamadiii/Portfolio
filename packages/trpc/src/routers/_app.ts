import { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { createTRPCRouter } from "../init";
import { adminProjectsRouter } from "./admin-projects";
import { agencyRouter } from "./agency";
import { aiChatRouter } from "./ai-chat";
import { homeRouter } from "./home";
import { inboxRouter } from "./inbox";
import { javablyRouter } from "./javably";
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
import { leadTrackerRouter } from "./lead-tracker";
import { leadsRouter } from "./leads";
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
import { shortLinksRouter } from "./short-links";
import { siteMonitorRouter } from "./site-monitor";
import { sourcesRouter } from "./sources";
import { statsRouter } from "./stats";
import { uploadsRouter } from "./uploads";
import { usersRouter } from "./users";
import { vercelRouter } from "./vercel";
import { websitesRouter } from "./stripe/websites";

export const appRouter = createTRPCRouter({
  aiChat: aiChatRouter,
  home: homeRouter,
  inbox: inboxRouter,
  javably: javablyRouter,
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
  leadTracker: leadTrackerRouter,
  leads: leadsRouter,
  agency: agencyRouter,
  clientUpdates: clientUpdatesRouter,
  clientWebsites: clientWebsitesRouter,
  inspiration: inspirationRouter,
  loyalty: loyaltyRouter,
  ownerApp: ownerAppRouter,
  shortLinks: shortLinksRouter,
  adminProjects: adminProjectsRouter,
  siteMonitor: siteMonitorRouter,
  mcp: mcpRouter,
  vercel: vercelRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type RouterInputs = inferRouterInputs<AppRouter>;
