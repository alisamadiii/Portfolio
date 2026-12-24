import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

export const source = pgTable("source", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  title: text("title").notNull(),
  description: text("description"),
  isPrivate: boolean("is_private").notNull().default(true),
  imageUrl: text("image_url"),
  darkImageUrl: text("dark_image_url"),
  videoUrl: text("video_url"),
  darkVideoUrl: text("dark_video_url"),
  from: text("from"),

  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const sourceFile = pgTable("source_file", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  index: integer("index").notNull().default(0),

  sourceId: uuid("source_id")
    .notNull()
    .references(() => source.id, { onDelete: "cascade" }),

  filename: text("filename").notNull(),
  path: text("path"), // optional: "src/components/Button.tsx"
  content: text("content").notNull(),

  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Short links on the agency site: alisamadii.com/<slug> → url (+ the link's
// utm_*), managed in the admin app (router `shortLinks`). `clicks` counts
// people only; previews and scanners are logged as bots. `notify` = the
// "Notify me" switch: an open posts to Discord (lib/short-links/discord.ts).
export const shortLink = pgTable("short_link", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  slug: text("slug").notNull().unique(),
  url: text("url").notNull(),
  title: text("title"),
  recipient: text("recipient"),
  notify: boolean("notify").notNull().default(false),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  utmContent: text("utm_content"),
  utmTerm: text("utm_term"),
  clicks: integer("clicks").notNull().default(0),
  lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
  lastNotifiedAt: timestamp("last_notified_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),

  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const shortLinkClick = pgTable(
  "short_link_click",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    linkId: uuid("link_id")
      .notNull()
      .references(() => shortLink.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    referrer: text("referrer"),
    device: text("device"),
    country: text("country"),
    isBot: boolean("is_bot").notNull().default(false),
  },
  (t) => [index("idx_short_link_click_link_at").on(t.linkId, t.at)]
);

// Written by the uptime-monitor Worker (apps/monitor/src/dblog.ts) via raw
// SQL on failing/near-miss runs only — full check snapshot + deep sub-probes
// on the flapping target. 30-day retention enforced by the worker.
export const monitorLog = pgTable(
  "monitor_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    checkId: text("check_id").notNull(),
    name: text("name").notNull(),
    url: text("url"),
    ok: boolean("ok").notNull(),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms"),
    detail: text("detail"),
    probes: jsonb("probes").$type<
      { path: string; status: number | null; latencyMs: number; error?: string }[]
    >(),
  },
  (table) => ({
    idxMonitorLogRunAt: index("monitor_log_run_at_idx").on(table.runAt.desc()),
    idxMonitorLogCheck: index("monitor_log_check_idx").on(
      table.checkId,
      table.runAt.desc()
    ),
  })
);

// Don't change the order of the values
export const projectsTypeValues = [
  "PORTFOLIO",
  "DOCS",
  "MOTION",
  "AGENCY",
  "TEMPLATE",
  "ADMIN",
  "SAASKIT",
  "CMS",
  "LEADS",
] as const;
export type ProjectType = (typeof projectsTypeValues)[number];
