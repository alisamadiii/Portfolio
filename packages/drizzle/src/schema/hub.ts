import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

// Client Hub (app.alisamadii.com) — GitHub-backed content management

// Framer-style collaborator roles: view-only < content-editor < full-access.
export const COLLABORATOR_ROLE_VALUES = [
  "full-access",
  "content-editor",
  "view-only",
] as const;

export type CollaboratorRole = (typeof COLLABORATOR_ROLE_VALUES)[number];

export const hubCollaborator = pgTable(
  "hub_collaborator",
  {
    id: serial("id").primaryKey(),
    type: text("type").notNull(),
    // = hubProject.id. Cascade handled in application code (deleteProject).
    projectId: uuid("project_id"),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    email: text("email").notNull(),
    userId: text("user_id").references(() => user.id),
    invitedBy: text("invited_by").references(() => user.id),
    // Plain text (not pgEnum): drizzle-kit push mishandles adding enum-typed
    // columns to existing tables (see mediaProvider on hubProject).
    role: text("role").$type<CollaboratorRole>().notNull().default("view-only"),
  },
  (table) => ({
    idxHubCollaboratorOwnerRepoEmail: index(
      "idx_hub_collaborator_owner_repo_email"
    ).on(table.owner, table.repo, table.email),
    idxHubCollaboratorUserId: index("idx_hub_collaborator_user_id").on(
      table.userId
    ),
    // Identity/access match key: collaborators are scoped by projectId
    // (owner/repo are display-only; one GitHub repo can back several projects).
    idxHubCollaboratorProjectId: index("idx_hub_collaborator_project_id").on(
      table.projectId
    ),
    uqHubCollaboratorProjectEmailCi: uniqueIndex(
      "uq_hub_collaborator_project_email_ci"
    ).on(table.projectId, sql`lower(${table.email})`),
  })
);

export const hubCollaboratorInvite = pgTable(
  "hub_collaborator_invite",
  {
    id: serial("id").primaryKey(),
    token: text("token").notNull(),
    email: text("email").notNull(),
    // = hubProject.id. Invites are scoped by projectId; owner/repo stay for
    // display. Nullable only so the backfill migration is clean.
    projectId: uuid("project_id"),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqHubCollaboratorInviteToken: uniqueIndex(
      "uq_hub_collaborator_invite_token"
    ).on(table.token),
    idxHubCollaboratorInviteOwnerRepoEmail: index(
      "idx_hub_collaborator_invite_owner_repo_email"
    ).on(table.owner, table.repo, table.email),
    idxHubCollaboratorInviteProjectId: index(
      "idx_hub_collaborator_invite_project_id"
    ).on(table.projectId),
    uqHubCollaboratorInviteProjectEmailCi: uniqueIndex(
      "uq_hub_collaborator_invite_project_email_ci"
    ).on(table.projectId, sql`lower(${table.email})`),
  })
);

export const hubConfig = pgTable(
  "hub_config",
  {
    id: serial("id").primaryKey(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    branch: text("branch").notNull(),
    sha: text("sha").notNull(),
    version: text("version").notNull(),
    object: text("object").notNull(),
    lastCheckedAt: timestamp("last_checked_at").notNull().defaultNow(),
  },
  (table) => ({
    idxHubConfigOwnerRepoBranch: uniqueIndex(
      "idx_hub_config_owner_repo_branch"
    ).on(table.owner, table.repo, table.branch),
  })
);

export const hubProject = pgTable(
  "hub_project",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // GitHub's numeric repo id. Only used to get/push changes from/to GitHub;
    // project identity is `id` everywhere else (one repo can back several
    // projects). Null for uploads (legacy upload rows still hold a synthetic
    // id until the follow-up cleanup).
    repoId: bigint("repo_id", { mode: "number" }),
    // Where the project's files live: 'github' = App-installed repo (client
    // imports and, after ensureHosted, every upload in the agency org);
    // 'upload' = zip/folder workspace on content-pilot not yet linked to its
    // org repo (in-flight imports only).
    source: text("source").notNull().default("github"),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    private: boolean("private").notNull().default(false),
    defaultBranch: text("default_branch").notNull(),
    githubUpdatedAt: timestamp("github_updated_at").notNull(),
    syncedAt: timestamp("synced_at").notNull().defaultNow(),
    // Per-project settings, with defaults for new projects.
    basePath: text("base_path").notNull().default(""),
    // ── useSend per-project team (workspace) ──
    // Legacy: the removed Newsletter app created these, keyed by projectId
    // (Team.externalId). Only the team id is stored: every call uses the
    // instance admin key + X-Team-Id, scoped to this team.
    usesendTeamId: integer("usesend_team_id"),
    // Google Analytics, always on the agency GA account (GOOGLE_ANALYTICS_*
    // env): gaPropertyId is the numeric GA4 property id the project's
    // Analytics tab reports on (auto-created at project creation, or one an
    // admin linked), gaMeasurementId the "G-…" tag of its web stream (null
    // until the project has a website URL to create the stream for).
    gaPropertyId: text("ga_property_id"),
    gaMeasurementId: text("ga_measurement_id"),
    // Google Search Console, same agency account: the verified property
    // ("https://acme.com/", or "sc-domain:acme.com" when an admin picked one)
    // the Analytics Search tab reads.
    gscSiteUrl: text("gsc_site_url"),
    // The client's live website URL, e.g. "https://acme.com" (Vercel for
    // agency-hosted projects, the client's own host otherwise). Shown across the
    // hub (thumbnail preview, PageSpeed, suggested sending domain), used as the
    // canvas/SEO base URL and auto-allowed for the embed scripts. Set at import
    // or in Settings > Domain.
    websiteUrl: text("website_url"),
    // Display name set in project Settings. Wins over the website host and
    // the repo slug everywhere a site is named (projectDisplayName).
    name: text("name"),
    // URL name, unique like the id: the display name lowercased with dashes
    // (lib/project-slug.ts). The public rewards page lives at /<slug>. A
    // rename moves the old one to hub_project_slug_history, which redirects.
    slug: text("slug").notNull(),
    // Hostnames the project's embed scripts (lead form / booking / contact) may
    // run on. One list per project, managed from both the website Domain card and
    // the agency settings card. Bare hostnames, www-insensitive; empty/unset =
    // nothing allowed in prod.
    origins: jsonb("origins").$type<string[]>(),
    // Where this project's embed-form submissions (lead / booking / contact) are
    // emailed. Owner-set in the Emails tab; empty = fall back to the project
    // owner's account email.
    notifyEmail: text("notify_email"),
    // Per-client GitHub. The Better Auth user.id who imported the project — owns
    // it (access filtering + full-access role) and whose stored GitHub OAuth
    // token backstops reads/commits when there's no interactive caller. Set at
    // import.
    githubConnectedUserId: text("github_connected_user_id"),
    // Agency-hosted projects (every drag-drop / zip / server-side upload):
    // GitHub repo id of the project's private repo in GITHUB_BACKUP_ORG and
    // the Vercel project linked to it. Publish pushes to the repo, Vercel
    // deploys on push. Both set by ensureHosted; null for client-owned GitHub
    // imports (the client's host deploys those).
    backupRepoId: bigint("backup_repo_id", { mode: "number" }),
    vercelProjectId: text("vercel_project_id"),
    // The project's Wix app: the Wix app instance installed on the client's
    // Wix site (the credential for client-credentials tokens), that site's id,
    // and the Better Auth user.id who installed it from the hub.
    wixInstanceId: text("wix_instance_id"),
    wixSiteId: text("wix_site_id"),
    wixConnectedUserId: text("wix_connected_user_id"),
    // The business logo (Settings › Logo): an R2 key in the public bucket,
    // logos/<projectId>/<content-hash>.webp. One object per project;
    // replacing it deletes the previous key.
    logoKey: text("logo_key"),
    // Business details, the one copy every app reads: edited in project
    // Settings (Business info), auto-filled (empties only) by the create
    // wizard's place pick. Maps + write-review URLs derive from the place id;
    // Local Rank centers on the place, Loyalty passes link to the review URL.
    phone: text("phone"),
    address: text("address"),
    // Multiline, as typed (one line per day works best).
    hours: text("hours"),
    googlePlaceId: text("google_place_id"),
    // The Business Profile review link, normalized https://g.page/r/<code>/review.
    googleReviewUrl: text("google_review_url"),
    // More of the master business details (Ranking › Compare listings checks
    // every listing site against these, 2026-12-13).
    businessCategory: text("business_category"),
    shortBio: text("short_bio"),
    description: text("description"),
    serviceArea: text("service_area"),
    // Hidden row: an upload reserved but not yet finalized (legacy: old
    // delete tombstones). Every project listing filters hidden=false.
    hidden: boolean("hidden").notNull().default(false),
  },
  (table) => ({
    // Upload names must stay unique (owner='uploads'); GitHub repos may be
    // imported more than once.
    uqHubProjectOwnerRepoCi: uniqueIndex("uq_hub_project_owner_repo_ci")
      .on(sql`lower(${table.owner})`, sql`lower(${table.repo})`)
      .where(sql`${table.source} = 'upload'`),
    // A Wix site (app instance) belongs to exactly one hub project.
    uqHubProjectWixInstance: uniqueIndex("uq_hub_project_wix_instance")
      .on(table.wixInstanceId)
      .where(sql`${table.wixInstanceId} is not null`),
    uqHubProjectSlug: uniqueIndex("uq_hub_project_slug").on(table.slug),
  })
);

// Slugs a project used before a rename. They stay reserved for that project
// and /<old-slug> redirects to the current one.
export const hubProjectSlugHistory = pgTable(
  "hub_project_slug_history",
  {
    slug: text("slug").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => hubProject.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    idxHubProjectSlugHistoryProject: index("idx_hub_project_slug_history_project").on(table.projectId),
  })
);

// One row per GitHub App installation ("Ali Samadi App"). Repo→installation
// coverage is never stored here — it's resolved live against GitHub (and
// cached in memory), so this table only carries linking + lifecycle state.
export const githubInstallation = pgTable(
  "github_installation",
  {
    id: serial("id").primaryKey(),
    // GitHub's installation id — what tokens are minted against.
    installationId: integer("installation_id").notNull(),
    // The GitHub account (user or org) the app is installed on. accountId is
    // the stable key (logins change on rename).
    accountLogin: text("account_login").notNull(),
    accountId: integer("account_id").notNull(),
    // Plain text (not pgEnum): drizzle-kit mishandles adding enum-typed columns
    // to existing tables (see role on hubCollaborator). "User" | "Organization".
    accountType: text("account_type").notNull(),
    // GitHub user who clicked install (webhook sender) — used to validate an
    // org installation claim when the account itself can't match a hub user.
    senderGithubId: integer("sender_github_id"),
    senderLogin: text("sender_login"),
    // Hub user who claimed this installation via the setup callback — plays the
    // same role as hubProject.githubConnectedUserId for projects.
    linkedUserId: text("linked_user_id").references(() => user.id),
    // "all" | "selected" — which repos the installation covers.
    repositorySelection: text("repository_selection").notNull().default("selected"),
    // Lifecycle tombstones (mirror hubProject.hidden — rows are never deleted).
    suspendedAt: timestamp("suspended_at"),
    removedAt: timestamp("removed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqGithubInstallationInstallationId: uniqueIndex(
      "uq_github_installation_installation_id"
    ).on(table.installationId),
    idxGithubInstallationLinkedUserId: index(
      "idx_github_installation_linked_user_id"
    ).on(table.linkedUserId),
    idxGithubInstallationAccountId: index(
      "idx_github_installation_account_id"
    ).on(table.accountId),
  })
);

export const hubCacheFileMeta = pgTable(
  "hub_cache_file_meta",
  {
    id: serial("id").primaryKey(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    branch: text("branch").notNull(),
    path: text("path").notNull().default(""),
    context: text("context").notNull().default("branch"),
    commitSha: text("commit_sha"),
    commitTimestamp: timestamp("commit_timestamp"),
    status: text("status").notNull().default("ok"),
    error: text("error"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    lastCheckedAt: timestamp("last_checked_at").notNull().defaultNow(),
  },
  (table) => ({
    idxHubCacheFileMetaOwnerRepoBranchPathContext: uniqueIndex(
      "idx_hub_cache_file_meta_owner_repo_branch_path_context"
    ).on(table.owner, table.repo, table.branch, table.path, table.context),
  })
);

// ─── Legacy reviews feed (FROZEN 2026-12-09) ────────────────────
// Google reviews moved to Javably (javably.com). Nothing writes these two
// tables anymore: no Apify scrape, no Business Profile sync. They only serve
// the reviews saved before the move to the client sites that still embed
// apps/api/public/reviews.js (/api/agency/reviews/[projectId],
// lib/legacy-reviews-feed.ts). Drop both once every site uses Javably's widget.
// hub_reviews_source: the listing a project's reviews came from (one row per
// project per provider), with the rating and total Google showed last.
export const REVIEW_PROVIDERS = ["google"] as const;
export type ReviewProvider = (typeof REVIEW_PROVIDERS)[number];

export const hubReviewsSource = pgTable(
  "hub_reviews_source",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    provider: text("provider").$type<ReviewProvider>().notNull(),
    // Normalized listing URL the scraper starts from.
    url: text("url").notNull(),
    // Provider's id for the listing (Google place id), filled by the first scrape.
    externalId: text("external_id"),
    // Legacy: the business name comes from hub_project.name (Settings) since
    // migration 0070. Nothing reads or writes this.
    businessName: text("business_name"),
    rating: real("rating"),
    totalReviews: integer("total_reviews"),
    firstSyncedAt: timestamp("first_synced_at"),
    lastSyncedAt: timestamp("last_synced_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProjectProvider: uniqueIndex("uq_hub_reviews_source_project_provider").on(
      table.projectId,
      table.provider
    ),
  })
);

// Every review saved before the move, any rating: scraped by Apify (source
// "apify") or read from the Business Profile API (source "gbp"). Only the
// legacy reviews.js feed reads it now.
export const REVIEW_SOURCES = ["apify", "gbp"] as const;
export type ReviewSource = (typeof REVIEW_SOURCES)[number];

export const hubReview = pgTable(
  "hub_review",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    provider: text("provider").$type<ReviewProvider>().notNull(),
    reviewId: text("review_id").notNull(),
    authorName: text("author_name").notNull(),
    authorPhotoUrl: text("author_photo_url"),
    rating: smallint("rating").notNull(),
    // Null for rating-only reviews.
    text: text("text"),
    publishedAt: timestamp("published_at").notNull(),
    ownerReply: text("owner_reply"),
    ownerReplyAt: timestamp("owner_reply_at"),
    reviewUrl: text("review_url"),
    source: text("source").$type<ReviewSource>().notNull().default("apify"),
    // GBP review resource name (accounts/…/locations/…/reviews/…), null for Apify rows.
    reviewName: text("review_name"),
    updatedOnGoogle: timestamp("updated_on_google"),
    // Gone from Google on the last full sync: kept, never shown on the site.
    deletedOnGoogle: boolean("deleted_on_google").notNull().default(false),
    // Website feed override: true = always show, false = never, null = the
    // rule (5 stars with text; the auto-show setting is always on now).
    showOnSite: boolean("show_on_site"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProjectReview: uniqueIndex("uq_hub_review_project_provider_review").on(
      table.projectId,
      table.provider,
      table.reviewId
    ),
    idxProjectPublished: index("hub_review_project_published_idx").on(
      table.projectId,
      table.publishedAt
    ),
  })
);

// ─── Local Rank app ─────────────────────────────────────────────
// Geo-grid Google Maps rank tracking (Local Falcon style). One config per
// project: the grid is centered on the Google listing from Settings. Every
// "Scan now" is one keyword searched from every grid point through DataForSEO
// (Google Maps SERP, live); the business's rank at each point is the circle on
// the map. Manual only, no cron: each scan is a paid call per point.
export const LOCAL_RANK_SCAN_STATUSES = ["queued", "running", "done", "failed"] as const;
export type LocalRankScanStatus = (typeof LOCAL_RANK_SCAN_STATUSES)[number];

/** One of the top results at a grid point (competitor view). */
export type LocalRankTopResult = {
  rank: number;
  title: string;
  placeId: string | null;
  cid: string | null;
  rating: number | null;
  votes: number | null;
};

export const hubLocalRankConfig = pgTable(
  "hub_local_rank_config",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // hub_project.google_place_id at setup; a different listing re-centers.
    placeId: text("place_id").notNull(),
    centerLat: real("center_lat").notNull(),
    centerLng: real("center_lng").notNull(),
    // Odd N x N grid; radius = miles from the center to the grid's edge.
    gridSize: smallint("grid_size").notNull().default(7),
    radiusMiles: real("radius_miles").notNull().default(5),
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProject: uniqueIndex("uq_hub_local_rank_config_project").on(table.projectId),
  })
);

// One scan = one keyword over the whole grid. Grid settings are copied onto
// the scan so history stays true after the config changes. Aggregates are
// null until the scan is done; cost = sum of DataForSEO task costs (USD).
export const hubLocalRankScan = pgTable(
  "hub_local_rank_scan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    keyword: text("keyword").notNull(),
    status: text("status").$type<LocalRankScanStatus>().notNull().default("queued"),
    placeId: text("place_id").notNull(),
    centerLat: real("center_lat").notNull(),
    centerLng: real("center_lng").notNull(),
    gridSize: smallint("grid_size").notNull(),
    radiusMiles: real("radius_miles").notNull(),
    pointCount: smallint("point_count").notNull(),
    // Over points where the business was found.
    avgRank: real("avg_rank"),
    // Share (0-100) of all points where the rank is <= 3 / <= 10.
    top3Pct: real("top3_pct"),
    top10Pct: real("top10_pct"),
    bestRank: smallint("best_rank"),
    worstRank: smallint("worst_rank"),
    foundCount: smallint("found_count"),
    cost: real("cost"),
    error: text("error"),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProjectCreated: index("hub_local_rank_scan_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
  })
);

// One row per grid cell. rank null + fetched = the business wasn't in the
// results at that point. topResults = the first 5 results there.
export const hubLocalRankPoint = pgTable(
  "hub_local_rank_point",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scanId: uuid("scan_id").notNull(),
    row: smallint("row").notNull(),
    col: smallint("col").notNull(),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    rank: smallint("rank"),
    fetched: boolean("fetched").notNull().default(false),
    error: text("error"),
    topResults: jsonb("top_results").$type<LocalRankTopResult[]>(),
  },
  (table) => ({
    uqScanCell: uniqueIndex("uq_hub_local_rank_point_scan_cell").on(table.scanId, table.row, table.col),
  })
);

// ─── Ranking (Local SEO checklist, 2026-12-13) ──────────────────
// Steps live in code (packages/trpc/src/lib/ranking/steps.ts, ids are stable
// keys). A row = the agency's tick and/or note on one step. period "" for the
// one-time sections, "YYYY-MM" for the Every month section: a new month is a
// new period, so last month's rows stay as history. Google steps are computed
// from hub_gbp_connection.snapshot; their rows only ever hold a note.
export const hubRankingStep = pgTable(
  "hub_ranking_step",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    stepId: text("step_id").notNull(),
    period: text("period").notNull().default(""),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at"),
    doneBy: text("done_by"),
    note: text("note"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProjectStepPeriod: uniqueIndex("uq_hub_ranking_step").on(table.projectId, table.stepId, table.period),
  })
);

export type RankingListingStatus = "live" | "submitted" | "not_started";
/** Values the agency pasted from a listing site, same keys as the master. */
export type RankingListingValues = Partial<
  Record<"name" | "phone" | "website" | "category" | "shortBio" | "description" | "hours" | "serviceArea" | "logo", string>
>;

// A listing site the business is on (or should be): Clutch, Yelp, BBB, ...
// site = a key from lib/ranking/sites.ts, or "other" with its own name.
export const hubRankingListing = pgTable(
  "hub_ranking_listing",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    site: text("site").notNull(),
    name: text("name").notNull(),
    status: text("status").$type<RankingListingStatus>().notNull().default("not_started"),
    url: text("url"),
    note: text("note"),
    values: jsonb("values").$type<RankingListingValues>().notNull().default({}),
    pastedAt: timestamp("pasted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProject: index("idx_hub_ranking_listing_project").on(table.projectId),
  })
);

/** What the last Google Business Profile sync read. null = that call failed or isn't known. */
export type GbpSnapshot = {
  /** "YYYY-MM" the month counts below belong to (UTC). */
  month: string;
  title: string | null;
  phone: string | null;
  websiteUri: string | null;
  description: string | null;
  primaryCategory: string | null;
  /** Storefront address shown on Google. */
  hasStorefront: boolean | null;
  serviceArea: string[] | null;
  servicesTotal: number | null;
  servicesWithDescription: number | null;
  hasRegularHours: boolean | null;
  hoursText: string | null;
  verified: boolean | null;
  mediaTotal: number | null;
  mediaThisMonth: number | null;
  postsThisMonth: number | null;
  reviews: {
    total: number;
    rating: number | null;
    waiting: number;
    waitingOver2Days: number;
    waitingThisMonth: number;
  } | null;
  /** Views, calls, website clicks: this month so far vs the same days last month. */
  performance: {
    views: number;
    calls: number;
    clicks: number;
    prevViews: number;
    prevCalls: number;
    prevClicks: number;
  } | null;
  /** Calls that failed in the last sync, e.g. ["media"]. */
  errors: string[];
};

// The project's Google Business Profile link (business.manage, linked with
// linkSocial by whoever connected). accountId = the Better Auth account row
// (account.account_id, Google's sub) holding the token; location =
// "locations/123", gbpAccount = "accounts/456" (v4 calls need both).
export const hubGbpConnection = pgTable("hub_gbp_connection", {
  projectId: uuid("project_id").primaryKey(),
  userId: text("user_id").notNull(),
  accountId: text("account_id").notNull(),
  gbpAccount: text("gbp_account").notNull(),
  location: text("location").notNull(),
  title: text("title"),
  snapshot: jsonb("snapshot").$type<GbpSnapshot>(),
  syncedAt: timestamp("synced_at"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── Client updates ─────────────────────────────────────────────
// An admin-written page inside a project: notes, lists, tables, "which one
// is right?" comparisons and questions. The client reads it in the hub and
// answers the questions. Answers live in their own column, keyed by question
// id, so editing the blocks never wipes what was answered.
export type ClientUpdateBlock =
  // Read-only content. Text supports **bold** and [links](https://...).
  | { type: "note"; text: string; tone?: "info" | "warning" }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "table"; columns: string[]; rows: string[][] }
  // Questions (answered by the client).
  | { type: "text" | "textarea"; id: string; label: string; hint?: string; placeholder?: string }
  | { type: "choice"; id: string; label: string; hint?: string; options: string[]; other?: boolean }
  | { type: "checklist"; id: string; label: string; hint?: string; options: string[] }
  | { type: "grid"; id: string; label: string; hint?: string; rows: string[]; columns: string[] }
  // Same fact in different places (website vs Instagram vs Google): the
  // client picks the right one or writes the correct value.
  | {
      type: "compare";
      id: string;
      label: string;
      hint?: string;
      sources: { name: string; value: string }[];
    };

export type ClientUpdateSection = {
  id: string;
  title: string;
  why?: string;
  urgent?: boolean;
  blocks: ClientUpdateBlock[];
};

/** text/textarea/choice/compare = string, checklist = picked options, grid = row -> column -> value. */
export type ClientUpdateAnswer = string | string[] | Record<string, Record<string, string>>;

export const hubClientUpdate = pgTable(
  "hub_client_update",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    title: text("title").notNull(),
    intro: text("intro").notNull().default(""),
    sections: jsonb("sections").$type<ClientUpdateSection[]>().notNull().default([]),
    answers: jsonb("answers").$type<Record<string, ClientUpdateAnswer>>().notNull().default({}),
    answeredBy: text("answered_by"),
    answeredAt: timestamp("answered_at"),
    // Admin marked it done (some questions may stay unanswered): no longer
    // counts as open. Null = done only when every question is answered.
    completedAt: timestamp("completed_at"),
    completedBy: text("completed_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProjectCreated: index("hub_client_update_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
  })
);

// ─── Analytics notes ────────────────────────────────────────────
// Manual "what changed on the site" markers drawn on the Analytics charts
// next to the production deploys. `date` is a site-local day (YYYY-MM-DD),
// the same day strings Google Analytics reports in.
export const hubAnalyticsNote = pgTable(
  "hub_analytics_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    date: text("date").notNull(),
    title: text("title").notNull(),
    detail: text("detail").notNull().default(""),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProjectDate: index("hub_analytics_note_project_date_idx").on(table.projectId, table.date),
  })
);

// ─── Uber Eats app ──────────────────────────────────────────────
// One Uber Eats store per project. The owner connects it through Uber's
// OAuth (eats.pos_provisioning), the hub activates the integration on the
// store, and from then on the agency app's own client-credentials token reads
// the store, its online status and its orders. Orders arrive by webhook
// (apps/api /api/webhook/uber-eats) and are reconciled hourly by the cron.

export type UberOrderState = "CREATED" | "ACCEPTED" | "DENIED" | "FINISHED" | "CANCELED" | "UNKNOWN";
export type UberOrderType = "PICK_UP" | "DINE_IN" | "DELIVERY_BY_UBER" | "DELIVERY_BY_RESTAURANT" | "UNKNOWN";
export type UberOnlineStatus = "ONLINE" | "PAUSED";
export type UberOrderItem = { title: string; quantity: number };
export type UberPendingStore = {
  storeId: string;
  name: string;
  address: string | null;
};

export const hubUberStore = pgTable(
  "hub_uber_store",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // Uber's store id (uuid). A store belongs to one project.
    storeId: text("store_id").notNull(),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    // IANA, from Uber; KPIs are computed in it.
    timezone: text("timezone"),
    webUrl: text("web_url"),
    // Uber's listing status: active | pending_review | deleted | rejected.
    listingStatus: text("listing_status"),
    // From GET /status: null until read.
    onlineStatus: text("online_status").$type<UberOnlineStatus>(),
    pausedUntil: timestamp("paused_until"),
    offlineReason: text("offline_reason"),
    // Integration flag as Uber reports it (store.provisioned / deprovisioned).
    integrationEnabled: boolean("integration_enabled").notNull().default(true),
    provisionedAt: timestamp("provisioned_at"),
    deprovisionedAt: timestamp("deprovisioned_at"),
    connectedUserId: text("connected_user_id"),
    // Owner-entered Uber commission in basis points (3000 = 30%). Uber's
    // order feed doesn't carry the commission, so payouts are estimates.
    commissionBps: integer("commission_bps"),
    // The hub is the store's nominated order manager on Uber: orders can be
    // accepted / denied here, and auto-cancel after 11.5 min if nobody does.
    isOrderManager: boolean("is_order_manager").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProject: uniqueIndex("uq_hub_uber_store_project").on(table.projectId),
    uqStore: uniqueIndex("uq_hub_uber_store_store").on(table.storeId),
  })
);

// Every order Uber told us about, upserted by id. Kept lean on purpose: the
// eater's first name, what was ordered and the totals. No phone, no address,
// no raw payload. Never deleted by a sync; disconnect removes them.
export const hubUberOrder = pgTable(
  "hub_uber_order",
  {
    // Uber's order uuid.
    id: text("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    storeId: text("store_id").notNull(),
    // Last 5 characters of the id, what the restaurant sees on the tablet.
    displayId: text("display_id").notNull(),
    state: text("state").$type<UberOrderState>().notNull(),
    type: text("type").$type<UberOrderType>().notNull(),
    placedAt: timestamp("placed_at").notNull(),
    readyAt: timestamp("ready_at"),
    eaterFirstName: text("eater_first_name"),
    items: jsonb("items").$type<UberOrderItem[]>().notNull().default([]),
    itemCount: integer("item_count").notNull().default(0),
    subtotalCents: integer("subtotal_cents"),
    taxCents: integer("tax_cents"),
    totalCents: integer("total_cents"),
    currency: text("currency"),
    // The restaurant's side of the money, as far as Uber reports it per
    // order (null when Uber omits the field).
    merchantPromoCents: integer("merchant_promo_cents"),
    merchantFeeCents: integer("merchant_fee_cents"),
    tipCents: integer("tip_cents"),
    uberFeeCents: integer("uber_fee_cents"),
    taxMerchantCents: integer("tax_merchant_cents"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProjectPlaced: index("hub_uber_order_project_placed_idx").on(table.projectId, table.placedAt),
  })
);

// The merchant's short-lived token between Uber's OAuth callback and the
// owner picking which store to connect (only needed when they have more than
// one). Encrypted at rest, deleted on activate, disconnect or expiry.
export const hubUberProvision = pgTable("hub_uber_provision", {
  projectId: uuid("project_id").primaryKey(),
  userId: text("user_id").notNull(),
  tokenEnc: text("token_enc").notNull(),
  stores: jsonb("stores").$type<UberPendingStore[]>().notNull().default([]),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── DoorDash app ───────────────────────────────────────────────
// One DoorDash store per project, connected through DoorDash's Self-Serve
// Integration Onboarding (SSIO): the owner signs in at identity.doordash.com,
// picks a store, and the hub asks DoorDash to onboard it as a POS integration.
// Phase 1 stops there: no menu, no orders, no activation. DoorDash reports the
// onboarding job's progress by webhook (apps/api /api/webhook/doordash).

export type DoorDashOnboardingStatus =
  | "PENDING"
  | "MENU_REQUESTED"
  | "INTEGRATION_REQUESTED"
  | "MENU_BLOCK"
  | "ACTIVATION_BLOCK"
  | "MENU_QUALIFIED"
  | "INTEGRATION_ACTIVATED"
  | "ABANDONED";
export type DoorDashCandidate = {
  storeId: string;
  name: string;
  address: string | null;
  eligible: boolean;
  businessId: string | null;
  businessName: string | null;
};

export const hubDoorDashStore = pgTable(
  "hub_doordash_store",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // DoorDash's store uuid. A store belongs to one project.
    storeId: text("store_id").notNull(),
    businessId: text("business_id"),
    businessName: text("business_name"),
    name: text("name").notNull(),
    address: text("address"),
    // The current SSIO job. DoorDash may issue a newer id for the same
    // location (restart, retry); older ids move to pastOnboardingIds so a late
    // webhook for one of them is ignored.
    onboardingId: text("onboarding_id"),
    pastOnboardingIds: text("past_onboarding_ids").array().notNull().default(sql`'{}'::text[]`),
    // PENDING = we asked, no webhook yet; the rest are DoorDash's statuses.
    onboardingStatus: text("onboarding_status").$type<DoorDashOnboardingStatus>().notNull().default("PENDING"),
    exclusionCode: text("exclusion_code"),
    statusDetails: text("status_details"),
    menuPreviewUrl: text("menu_preview_url"),
    decisionMakerEmail: text("decision_maker_email"),
    connectedUserId: text("connected_user_id"),
    lastEventAt: timestamp("last_event_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProject: uniqueIndex("uq_hub_doordash_store_project").on(table.projectId),
    uqStore: uniqueIndex("uq_hub_doordash_store_store").on(table.storeId),
  })
);

// The merchant's one-hour token between DoorDash's OAuth callback and the
// owner picking which store to onboard. Encrypted at rest, deleted when the
// pick is made, on disconnect or after 30 minutes.
export const hubDoorDashProvision = pgTable("hub_doordash_provision", {
  projectId: uuid("project_id").primaryKey(),
  userId: text("user_id").notNull(),
  tokenEnc: text("token_enc").notNull(),
  stores: jsonb("stores").$type<DoorDashCandidate[]>().notNull().default([]),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── Grubhub app ────────────────────────────────────────────────
// One Grubhub merchant per project. Grubhub has no partner-usable OAuth, so
// the owner types the merchant ID and the hub verifies it with the agency's
// partner credentials (GET /pos/v1/merchant/{id}). The store stays PENDING
// until Grubhub switches the POS integration on (activation webhook, the
// first real order, or an admin). Orders arrive only by webhook
// (apps/api /api/webhook/grubhub) and are reconciled hourly by the food cron.
// No provision table: there is no merchant token to hold.

export type GrubhubIntegrationStatus = "PENDING" | "LIVE" | "DEACTIVATED";
export type GrubhubPosStatus = "ONLINE" | "OFFLINE";
export type GrubhubOrderStatus =
  | "ANTICIPATED"
  | "RESTAURANT_CONFIRMABLE"
  | "CONFIRMED"
  | "PICKUP_READY"
  | "OUT_FOR_DELIVERY"
  | "FULFILLED"
  | "CANCELLED"
  | "REJECTED"
  | "STALE"
  | "UNKNOWN";
export type GrubhubFulfillment = "PICKUP" | "GRUBHUB_DELIVERY" | "SELF_DELIVERY" | "UNKNOWN";
export type GrubhubScheduling = "ASAP" | "FUTURE" | "UNKNOWN";
export type GrubhubOrderItem = { title: string; quantity: number };

export const hubGrubhubStore = pgTable(
  "hub_grubhub_store",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // Grubhub's merchant id (the "long id" every /pos/v1/merchant call takes). One project per merchant.
    merchantId: text("merchant_id").notNull(),
    merchantUuid: text("merchant_uuid"),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    // IANA. Grubhub's merchant record has none; filled from the first order's restaurant_timezone_id.
    timezone: text("timezone"),
    // account_status.merchant_status and accepting_online_orders as Grubhub reports them.
    accountStatus: text("account_status"),
    acceptingOnlineOrders: boolean("accepting_online_orders"),
    integrationStatus: text("integration_status").$type<GrubhubIntegrationStatus>().notNull().default("PENDING"),
    liveAt: timestamp("live_at"),
    deactivatedAt: timestamp("deactivated_at"),
    // Menu ingestion job id an admin sent to partner/activate (phase 2 fills it for real).
    activationJobId: text("activation_job_id"),
    // Hard pause (PUT pos-status): the last state we set or Grubhub reported; null until known.
    posStatus: text("pos_status").$type<GrubhubPosStatus>(),
    posStatusReason: text("pos_status_reason"),
    posStatusChangedAt: timestamp("pos_status_changed_at"),
    // Soft pause (POST closenow): closed until the store's next opening; reset by opennow or the cron after local midnight.
    closedToday: boolean("closed_today").notNull().default(false),
    closedTodayAt: timestamp("closed_today_at"),
    // The last Merchant Availability webhook, shown as Grubhub said it: ONLINE / OFFLINE, until when, why.
    availability: text("availability"),
    availabilityEndTime: timestamp("availability_end_time"),
    availabilityReason: text("availability_reason"),
    availabilityAt: timestamp("availability_at"),
    connectedUserId: text("connected_user_id"),
    lastSyncedAt: timestamp("last_synced_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProject: uniqueIndex("uq_hub_grubhub_store_project").on(table.projectId),
    uqMerchant: uniqueIndex("uq_hub_grubhub_store_merchant").on(table.merchantId),
  })
);

// Every order Grubhub sent, upserted by uuid. Denormalized columns drive the
// lists and KPIs; `payload` keeps Grubhub's full order so the dialog and the
// receipt need no live call. Our own columns (wait time, reject reason, cancel
// request) are never overwritten by a later webhook.
export const hubGrubhubOrder = pgTable(
  "hub_grubhub_order",
  {
    // Grubhub's order uuid.
    id: text("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    merchantId: text("merchant_id").notNull(),
    // What the customer and Grubhub call the order.
    orderNumber: text("order_number").notNull(),
    status: text("status").$type<GrubhubOrderStatus>().notNull(),
    fulfillment: text("fulfillment").$type<GrubhubFulfillment>().notNull(),
    scheduling: text("scheduling").$type<GrubhubScheduling>().notNull().default("UNKNOWN"),
    isTest: boolean("is_test").notNull().default(false),
    placedAt: timestamp("placed_at").notNull(),
    whenFor: timestamp("when_for"),
    dinerName: text("diner_name"),
    items: jsonb("items").$type<GrubhubOrderItem[]>().notNull().default([]),
    itemCount: integer("item_count").notNull().default(0),
    // charges.* in US cents. merchant_total is what Grubhub pays the restaurant before commission.
    merchantSubtotalCents: integer("merchant_subtotal_cents"),
    taxCents: integer("tax_cents"),
    tipCents: integer("tip_cents"),
    feesCents: integer("fees_cents"),
    merchantTotalCents: integer("merchant_total_cents"),
    grandTotalCents: integer("grand_total_cents"),
    dinerGrandTotalCents: integer("diner_grand_total_cents"),
    confirmedAt: timestamp("confirmed_at"),
    readyAt: timestamp("ready_at"),
    fulfilledAt: timestamp("fulfilled_at"),
    closedAt: timestamp("closed_at"),
    waitTimeMinutes: integer("wait_time_minutes"),
    rejectReasonCode: text("reject_reason_code"),
    rejectMessage: text("reject_message"),
    cancelRequestId: text("cancel_request_id"),
    cancelRequestStatus: text("cancel_request_status"),
    externalOrderId: text("external_order_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    idxProjectPlaced: index("hub_grubhub_order_project_placed_idx").on(table.projectId, table.placedAt),
    idxProjectStatus: index("hub_grubhub_order_project_status_idx").on(table.projectId, table.status),
  })
);

// ─── Shopify app ────────────────────────────────────────────────
// One connected Shopify store per project, through the agency's one public
// Shopify app (authorization code grant, expiring offline tokens). Orders and
// products are read live from Shopify's Admin GraphQL API, never copied here,
// so this row is the only Shopify data the hub keeps.

export const hubShopifyStore = pgTable(
  "hub_shopify_store",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // "<handle>.myshopify.com", lowercased. One project per shop.
    shopDomain: text("shop_domain").notNull(),
    name: text("name").notNull(),
    currency: text("currency"),
    // IANA, from the shop.
    timezone: text("timezone"),
    planName: text("plan_name"),
    // Scopes the merchant actually granted (comma-separated).
    scope: text("scope"),
    // Encrypted with sealAccountToken. The access token lives an hour, the
    // refresh token 90 days and rotates on every refresh. accessTokenEnc null
    // = Shopify refused the refresh: the owner has to reconnect.
    accessTokenEnc: text("access_token_enc"),
    accessExpiresAt: timestamp("access_expires_at"),
    refreshTokenEnc: text("refresh_token_enc"),
    refreshExpiresAt: timestamp("refresh_expires_at"),
    connectedUserId: text("connected_user_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uqProject: uniqueIndex("uq_hub_shopify_store_project").on(table.projectId),
    uqShop: uniqueIndex("uq_hub_shopify_store_shop").on(table.shopDomain),
  })
);

// ─── Notifications ──────────────────────────────────────────────
// The hub's bell. One row per recipient: a project notification fans out to
// everyone with access to the project (owner + collaborators) at write time,
// an account notification to that one user. Written only through notify()
// (packages/trpc/src/lib/notifications), which also pushes it live over the
// api's /api/notifications/stream. projectId null = about the account.
export const hubNotification = pgTable(
  "hub_notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => hubProject.id, { onDelete: "cascade" }),
    // NotificationType (lead.new, chat.handoff, test, ...): picks the icon.
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    imageUrl: text("image_url"),
    // Hub path opened on click ("/inbox?c=..."), inside the project when set.
    href: text("href"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    // Same key twice for one user = one row (webhook retries, re-runs).
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    idxUserCreated: index("hub_notification_user_created_idx").on(table.userId, table.createdAt),
    idxUserUnread: index("hub_notification_user_unread_idx")
      .on(table.userId)
      .where(sql`${table.readAt} is null`),
    uqUserDedupe: uniqueIndex("uq_hub_notification_user_dedupe").on(table.userId, table.dedupeKey),
  })
);
