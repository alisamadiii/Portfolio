import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Activity,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Building2,
  ClipboardList,
  Code,
  CreditCard,
  FileText,
  Gauge,
  Globe,
  Handshake,
  Home,
  Images,
  Inbox,
  LayoutGrid,
  MapPinned,
  Megaphone,
  MonitorSmartphone,
  Plug,
  ReceiptText,
  Search,
  Send,
  Settings,
  Settings2,
  ShoppingBag,
  Stamp,
  User,
  Users,
  UtensilsCrossed,
} from "lucide-react";


import type { AppId } from "@workspace/trpc/lib/apps";
import type { Feature } from "@workspace/trpc/lib/payment/plans";

import { docsUrl } from "@/lib/docs-links";

export type { AppId };

/**
 * Every paid tool a project gets with a monthly plan. Nothing is installed:
 * each one is always in the sidebar (projectNav) and its page shows the
 * "needs an active plan" card until the project subscribes. Names stay
 * neutral (Email, not Resend). Shopify and Wix keep their names because the
 * client connects their own account there. Google reviews are not a hub tool
 * anymore: the /javably page hands clients to javably.com (Ali, 2026-12-09),
 * reached from the Javably promo cards, not a sidebar row (2026-12-13).
 *
 * Calls, ad campaigns and reports live in GoHighLevel, not here. Don't add
 * pages for them. The AI chat app (website assistant + its conversations) is
 * the one chat surface the hub owns (2026-12-06).
 */
export type AppDef = {
  id: AppId;
  name: string;
  /** One line: the plan card and the "needs an active plan" page. */
  description: string;
  icon: LucideIcon;
  /** Route under the project, e.g. leads, orders/uber-eats */
  path: string;
  /** Plan feature that unlocks the app's data. Unset = any monthly plan. */
  feature?: Feature;
  /** Still waiting on the platform's partner approval: a "Coming soon" badge. */
  comingSoon?: boolean;
};

export const APPS: AppDef[] = [
  {
    id: "inbox",
    name: "Inbox",
    description: "Leads and AI chats in one place: one contact per person, with who needs a reply.",
    icon: Inbox,
    path: "inbox",
    feature: "leads",
  },
  {
    id: "analytics",
    name: "Analytics",
    description: "Visitors, sessions and your most-viewed pages, with what changed on your website.",
    icon: BarChart3,
    path: "analytics",
    feature: "analytics",
  },
  {
    id: "google-ads",
    name: "Ads",
    description: "Spend, campaigns, budget pacing, search terms and conversion tracking for your ads.",
    icon: Megaphone,
    path: "google-ads",
    feature: "ads",
  },
  {
    id: "uber-eats",
    name: "Uber Eats",
    description: "Your Uber Eats orders and sales in one place, and a Pause button for busy nights.",
    icon: UtensilsCrossed,
    path: "orders/uber-eats",
  },
  {
    id: "doordash",
    name: "DoorDash",
    description: "Connect your DoorDash store to Client Hub and follow the integration from sign-in to live.",
    icon: UtensilsCrossed,
    path: "orders/doordash",
    comingSoon: true,
  },
  {
    id: "grubhub",
    name: "Grubhub",
    description: "Grubhub orders in one place: confirm, reject, mark ready, and pause the store on busy nights.",
    icon: UtensilsCrossed,
    path: "orders/grubhub",
    comingSoon: true,
  },
  {
    id: "shopify",
    name: "Shopify",
    description: "Your Shopify orders and products in one place: ship, cancel, refund, and change prices and stock.",
    icon: ShoppingBag,
    path: "shopify",
  },
  {
    id: "resend",
    name: "Email",
    description: "Connect the email account your website sends from and see every message it sent.",
    icon: Send,
    path: "resend",
  },
  {
    id: "wix",
    name: "Wix",
    description: "Manage your Wix site's blog, form leads, contacts, orders and bookings.",
    icon: Globe,
    path: "wix",
  },
];

export const appById = (id: string) => APPS.find((a) => a.id === id);

export type NavItem = {
  id: string;
  label: string;
  /** Sub-pages listed as indented rows right under this one in the sidebar (Inbox). The row itself then lights only on its own page. */
  children?: { id: string; label: string; path: string }[];
  icon?: LucideIcon;
  /** Full-color brand mark, rendered instead of `icon`. */
  logo?: ComponentType<{ className?: string }>;
  /** The icon sits white on a small coral tile. */
  tile?: boolean;
  path: string;
  /** Needs a monthly plan: the page shows the "needs an active plan" card on free projects. */
  paid?: boolean;
  /** Plan feature the page needs on top of a monthly plan (Local Rank + Local SEO: "local-seo", Managed only). */
  feature?: Feature;
  /** One line about the page, used by that card. */
  description?: string;
  external?: boolean;
  /** Admin-only page: the sidebar shows a lock on it. */
  adminOnly?: boolean;
  /** Day the page shipped (YYYY-MM-DD). The sidebar shows "New" for NEW_NAV_DAYS. */
  addedAt?: string;
  /** Page stays routable and plan-gated, but gets no sidebar row (Ali, 2026-12-06). */
  hidden?: boolean;
};

/** How long a page keeps its "New" badge. */
export const NEW_NAV_DAYS = 14;

/** Whether a nav item shipped within the last NEW_NAV_DAYS days. */
export const isNewNav = (addedAt: string | undefined, now: Date = new Date()) => {
  if (!addedAt) return false;
  const added = new Date(`${addedAt}T00:00:00`);
  if (Number.isNaN(added.getTime())) return false;
  const age = now.getTime() - added.getTime();
  return age >= 0 && age < NEW_NAV_DAYS * 24 * 60 * 60 * 1000;
};

/** Project sidebar, top group (no label). Always shown for every client. */
export const PROJECT_CORE: NavItem[] = [
  { id: "home", label: "Home", icon: Home, path: "" },
  // Leads + AI chats in one place (paid; Ali, 2026-12-06: a main row, not under Grow).
  {
    id: "inbox",
    label: "Inbox",
    icon: Inbox,
    path: "inbox",
    paid: true,
    description: APPS.find((a) => a.id === "inbox")!.description,
    addedAt: "2026-12-06",
    children: [
      { id: "inbox-contacts", label: "Contacts", path: "inbox/contacts" },
      { id: "inbox-insights", label: "Insights", path: "inbox/insights" },
      { id: "inbox-setup", label: "Setup", path: "inbox/setup" },
    ],
  },
  // Opens the AI Canvas editor (unchanged).
  { id: "website", label: "Website", icon: Globe, path: "website" },
  // Uptime, problems, pages and check history from sitewatch. Comes with
  // the Basic plan (Ali, 2026-12-13): paid, so free projects see the lock.
  {
    id: "site-monitor",
    label: "Site Monitor",
    icon: Activity,
    path: "site-monitor",
    addedAt: "2026-11-20",
    paid: true,
    description: "Know the moment your website goes down, with the problems and slow pages we find on it.",
  },
];

// Business info, Updates and Templates moved under Settings (Ali, 2026-12-08).
export const BUSINESS_INFO_NAV: NavItem = {
  id: "business-info",
  label: "Business info",
  icon: Building2,
  path: "settings/business-info",
};
/** Admin-written pages (notes, comparisons, questions) the client answers. */
export const UPDATES_NAV: NavItem = {
  id: "updates",
  label: "Updates",
  icon: ClipboardList,
  path: "settings/updates",
  addedAt: "2026-12-02",
};
/** Appointment templates + "/" snippets with [[placeholders]]. */
export const TEMPLATES_NAV: NavItem = { id: "templates", label: "Templates", icon: FileText, path: "settings/templates" };

/** A paid tool as a sidebar row. */
const appNav = (id: AppId, extra?: Partial<NavItem>): NavItem => {
  const app = appById(id)!;
  return { id, label: app.name, icon: app.icon, path: app.path, paid: true, description: app.description, ...extra };
};

/** Geo-grid Google Maps rank tracking; links to the Local SEO guide. Managed plan only (2026-12-13). */
export const LOCAL_RANK_NAV: NavItem = {
  id: "seo",
  label: "Local Rank",
  icon: MapPinned,
  path: "local-rank",
  addedAt: "2026-11-30",
  paid: true,
  feature: "local-seo",
  description: "Where your business shows up on Google Maps, block by block around you.",
};

/** The local SEO guide (Google profile, website, reviews) at /seo. Managed plan only (2026-12-13). */
export const LOCAL_SEO_NAV: NavItem = {
  id: "local-seo",
  label: "Local SEO",
  icon: BookOpenCheck,
  path: "seo",
  paid: true,
  feature: "local-seo",
  description: "What helps you show up on Google Maps and in local search, step by step.",
};

/**
 * Loyalty stamp cards in Apple / Google Wallet. Its own subscription
 * (Basic / Pro / Business), so not `paid`: the page shows its own plan cards.
 */
export const LOYALTY_NAV: NavItem = {
  id: "loyalty",
  label: "Loyalty",
  icon: Stamp,
  path: "loyalty",
  addedAt: "2026-12-08",
};

/** Who has access to the project. Full-access only (the server 403s anyone else). */
export const MEMBERS_NAV: NavItem = {
  id: "members",
  label: "Members",
  icon: Users,
  path: "settings/members",
};
/** Connect Claude / ChatGPT / Gemini to the Content Pilot MCP server for this project; lists the apps that can edit it. */
export const MCP_SERVERS_NAV: NavItem = {
  id: "mcp-servers",
  label: "MCP Servers",
  icon: Bot,
  path: "mcp-servers",
  addedAt: "2026-11-29",
};
/** Every order from Uber Eats, DoorDash, Grubhub and Shopify in one list, plus where each one is connected. */
export const ORDERS_NAV: NavItem = {
  id: "orders",
  label: "Orders",
  icon: ReceiptText,
  path: "orders",
  paid: true,
  description: "Every Uber Eats, DoorDash, Grubhub and Shopify order in one list, with a Pause button for busy nights.",
};

export const SPEED_NAV: NavItem = {
  id: "speed",
  label: "Speed",
  icon: Gauge,
  path: "settings/speed",
  paid: true,
  description: "Real performance scores for your website, with clear fixes so visitors never wait.",
};
/** This website's plan + upgrade. Invoices and purchases live on account Billing (renamed 2026-12-06). */
export const BILLING_NAV: NavItem = { id: "billing", label: "Plan", icon: CreditCard, path: "settings/plan" };

/** Download the site's code. Owner and admins, once Website Setup is paid. */
export const SOURCE_CODE_NAV: NavItem = {
  id: "source-code",
  label: "Source Code",
  icon: Code,
  path: "source-code",
};

/** Project Settings (name, logo, website, domains, delete). Owner and admins only. "General" as a tab. */
export const SETTINGS_NAV: NavItem = {
  id: "settings",
  label: "General",
  icon: Settings,
  path: "settings",
};

/**
 * The Settings tabs, in order (Ali, 2026-12-08): one sidebar row opens the
 * first one, the page header switches between them. General is owner/admin
 * only; Business info, Updates and Templates are for everyone; Members, Speed
 * and Plan need full access.
 */
export const settingsNav = ({ members, projectSettings = false }: { members: boolean; projectSettings?: boolean }): NavItem[] => [
  ...(projectSettings ? [SETTINGS_NAV] : []),
  BUSINESS_INFO_NAV,
  UPDATES_NAV,
  TEMPLATES_NAV,
  ...(members ? [MEMBERS_NAV, SPEED_NAV, BILLING_NAV] : []),
];

/** The Settings tab a path belongs to: the longest matching tab path (General only on /settings itself). */
export const settingsTabFor = (pathname: string, items: NavItem[]): NavItem | undefined => {
  const path = pathname.replace(/^\/+|\/+$/g, "");
  return items
    .filter((i) => path === i.path || (i.path !== "settings" && path.startsWith(`${i.path}/`)))
    .sort((a, b) => b.path.length - a.path.length)[0];
};

/** Top sidebar group: the core pages (Website only when one is attached). */
export const projectCoreNav = ({ website = true }: { website?: boolean } = {}): NavItem[] =>
  website ? PROJECT_CORE : PROJECT_CORE.filter((i) => i.id !== "website");

/** A sidebar group. Labelled groups expand inline under their row; `icon` is the group row's icon. */
export type NavGroup = {
  id: "core" | "search" | "sell" | "settings";
  label?: string;
  icon?: LucideIcon;
  items: NavItem[];
  /** One sidebar row to the first item; the pages switch with header tabs (Settings). */
  tabs?: boolean;
};

/**
 * The whole project sidebar, grouped. Every tool is always listed (paid ones
 * show the plan card on free projects); only roles hide rows. A group left
 * with no rows is dropped.
 */
export const projectNav = ({
  members,
  website = true,
  projectSettings = false,
  sourceCode = false,
}: {
  /** Full access: Members, Speed and Billing. */
  members: boolean;
  /** False for a workspace with no website yet (source "none"). */
  website?: boolean;
  /** Owner or admin: the project Settings page. */
  projectSettings?: boolean;
  /** Agency-hosted project with Website Setup paid. */
  sourceCode?: boolean;
}): NavGroup[] =>
  (
    [
      // Grow and Tools are gone (Ali, 2026-12-08): their pages are plain
      // rows under the core pages. Hosting and the Neon Database app were
      // removed; Ads stays routable but hidden. Javably has no row, only
      // promo cards (2026-12-13).
      {
        id: "core",
        items: [
          ...projectCoreNav({ website }),
          LOYALTY_NAV,
          appNav("google-ads", { hidden: true }),
          appNav("resend"),
          MCP_SERVERS_NAV,
          ...(sourceCode ? [SOURCE_CODE_NAV] : []),
        ],
      },
      // Local Rank, Analytics and the Local SEO guide (Ali, 2026-12-13).
      { id: "search", label: "SEO", icon: Search, items: [LOCAL_RANK_NAV, appNav("analytics"), LOCAL_SEO_NAV] },
      { id: "sell", label: "Sell", icon: ShoppingBag, items: [ORDERS_NAV, appNav("shopify"), appNav("wix")] },
      {
        id: "settings",
        label: "Settings",
        icon: Settings2,
        tabs: true,
        items: settingsNav({ members, projectSettings }),
      },
    ] satisfies NavGroup[]
  ).filter((g) => g.items.length > 0);

/** Every row that needs a monthly plan, from any role's sidebar. */
export const PAID_NAV: NavItem[] = projectNav({ members: true, projectSettings: true, sourceCode: true })
  .flatMap((g) => g.items)
  .filter((i) => i.paid);

/**
 * The paid page a project path belongs to (/orders/uber-eats is Orders,
 * /inbox/contacts is Inbox, /settings/speed is Speed), or undefined for a free
 * page. Settings pages match on their two segments; others on the first.
 */
export const paidNavFor = (pathname: string): NavItem | undefined => {
  const segs = pathname.replace(/^\/+/, "").split("/");
  const key = (segs[0] === "settings" ? segs.slice(0, 2) : segs.slice(0, 1)).join("/");
  return PAID_NAV.find((i) => {
    const s = i.path.split("/");
    return (s[0] === "settings" ? s.slice(0, 2) : s.slice(0, 1)).join("/") === key;
  });
};

/** Account group of the workspace sidebar (below the project pages). Client websites, Inspirations: admins only. */
export const accountNav = ({ isAdmin }: { isAdmin: boolean }): NavItem[] => [
  { id: "sites", label: "Sites", icon: LayoutGrid, path: "/sites" },
  { id: "account", label: "Account", icon: User, path: "/account" },
  {
    id: "integrations",
    label: "Integrations",
    icon: Plug,
    path: "/integrations",
  },
  {
    id: "billing",
    label: "Billing",
    icon: CreditCard,
    path: "/account/billing",
  },
  {
    id: "partner",
    label: "Partner Program",
    icon: Handshake,
    path: "/partner",
  },
  // The Client Hub docs live on the agency site only.
  {
    id: "guide",
    label: "Guide",
    icon: BookOpen,
    path: docsUrl("client-hub/getting-started"),
    external: true,
  },
  ...(isAdmin
    ? [
        {
          id: "client-websites",
          label: "Client websites",
          icon: MonitorSmartphone,
          path: "/client-websites",
          adminOnly: true,
        },
        {
          id: "inspirations",
          label: "Inspirations",
          icon: Images,
          path: "/inspirations",
          adminOnly: true,
        },
      ]
    : []),
];

