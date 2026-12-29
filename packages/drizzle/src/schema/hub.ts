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
    // The business logo (Settings › Logo): an R2 key in the public bucket,
    // logos/<projectId>/<content-hash>.webp. One object per project;
    // replacing it deletes the previous key.
    logoKey: text("logo_key"),
    // Business details, the one copy every app reads: edited in project
    // Settings (General), auto-filled (empties only) by the create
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
    // Timed full access an admin gives for a demo (admin › Projects): until
    // this moment the project gets every website feature (website:managed),
    // whatever it pays. Checked at read time in getEntitlement, so it ends on
    // its own; null = off. fullAccessBy = the admin's user id.
    fullAccessUntil: timestamp("full_access_until", { withTimezone: true }),
    fullAccessBy: text("full_access_by"),
    // The project's customer in Mercury invoicing (Billing › Client plan),
    // created on its first invoice. Mercury can't look customers up by email.
    mercuryCustomerId: text("mercury_customer_id"),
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

// ─── Home alerts state ──────────────────────────────────────────
// Home's alerts are computed at read time from their sources (sitewatch,
// billing, inbox, updates, setup steps), so they resolve themselves. This
// table only keeps what a person chose: a warning snoozed for a day or an
// announcement dismissed for good. alertId = "<kind>:<subject>" (lib/home).
export const hubAlertState = pgTable(
  "hub_alert_state",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => hubProject.id, { onDelete: "cascade" }),
    alertId: text("alert_id").notNull(),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uqUserProjectAlert: uniqueIndex("uq_hub_alert_state_user_project_alert").on(
      table.userId,
      table.projectId,
      table.alertId
    ),
  })
);
