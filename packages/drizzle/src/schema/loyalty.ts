import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Loyalty app: a stamp card per project that customers save to Apple / Google
// Wallet. One settings row per project (card + sign-up form design, published
// columns + `draft`), members, their stamp history, Apple device
// registrations and the email log-in codes. Billing is its own Stripe
// subscription (subscription.metadata.loyaltyProjectId, lib/loyalty/plans.ts).
// Enums are text columns typed with $type (drizzle-kit mishandles pgEnum).

export const LOYALTY_THEMES = ["light", "dark", "auto"] as const;
export type LoyaltyTheme = (typeof LOYALTY_THEMES)[number];
export const LOYALTY_STAMP_ICONS = ["check", "star", "heart", "coffee", "scissors", "wrench", "paw"] as const;
export type LoyaltyStampIcon = (typeof LOYALTY_STAMP_ICONS)[number];
/** How the Wallet card looks: solid color, the cover photo behind the stamps, a big number, or full-card artwork (iOS 27+). */
export const LOYALTY_CARD_STYLES = ["clean", "photo", "bold", "poster"] as const;
export type LoyaltyCardStyle = (typeof LOYALTY_CARD_STYLES)[number];
export const LOYALTY_EVENT_TYPES = ["join", "stamp", "redeem", "undo", "wallet_added", "wallet_removed"] as const;
export type LoyaltyEventType = (typeof LOYALTY_EVENT_TYPES)[number];
/** Where a stamp/redeem/undo came from: the staff scanner, the hub Members tab, or the server itself. */
export const LOYALTY_EVENT_SOURCES = ["scanner", "hub", "system"] as const;
export type LoyaltyEventSource = (typeof LOYALTY_EVENT_SOURCES)[number];
/** Known only from Apple's pass web service (device registered / unregistered). */
export const LOYALTY_WALLET_STATUSES = ["not_added", "added", "removed"] as const;
export type LoyaltyWalletStatus = (typeof LOYALTY_WALLET_STATUSES)[number];
export const LOYALTY_MEMBER_SOURCES = ["signup_page", "website_form", "hub"] as const;
export type LoyaltyMemberSource = (typeof LOYALTY_MEMBER_SOURCES)[number];

/** A pin for the lock-screen suggestion. `address` comes from the Design tab's address search. */
export type LoyaltyLocation = { lat: number; lng: number; label: string; address?: string };

/** Everything the Card and Sign-up form tabs edit; published on the row, unpublished in `draft`. */
export type LoyaltyDesign = {
  // Card
  cardName: string;
  stampsRequired: number;
  rewardText: string;
  stampIcon: LoyaltyStampIcon;
  cardColor: string;
  cardStyle: LoyaltyCardStyle;
  /** The cropped cover photo (Photo style, and what older iPhones show for Poster). */
  coverKey: string | null;
  /** The cropped tall artwork (Poster style). */
  posterKey: string | null;
  locations: LoyaltyLocation[];
  nearbyText: string;
  // Sign-up form
  accent: string;
  theme: LoyaltyTheme;
  logoKey: string | null;
  heading: string;
  subheading: string;
  buttonLabel: string;
  showPhone: boolean;
  showBirthday: boolean;
};

export const hubLoyaltySettings = pgTable(
  "hub_loyalty_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    cardName: text("card_name").notNull().default(""),
    stampsRequired: integer("stamps_required").notNull().default(10),
    rewardText: text("reward_text").notNull().default("A free coffee"),
    stampIcon: text("stamp_icon").$type<LoyaltyStampIcon>().notNull().default("star"),
    cardColor: text("card_color").notNull().default("#221F1C"),
    cardStyle: text("card_style").$type<LoyaltyCardStyle>().notNull().default("clean"),
    coverKey: text("cover_key"),
    posterKey: text("poster_key"),
    locations: jsonb("locations").$type<LoyaltyLocation[]>().notNull().default([]),
    nearbyText: text("nearby_text").notNull().default(""),
    accent: text("accent").notNull().default("#FC8464"),
    theme: text("theme").$type<LoyaltyTheme>().notNull().default("auto"),
    logoKey: text("logo_key"),
    heading: text("heading").notNull().default(""),
    subheading: text("subheading").notNull().default(""),
    buttonLabel: text("button_label").notNull().default("Get my card"),
    showPhone: boolean("show_phone").notNull().default(false),
    showBirthday: boolean("show_birthday").notNull().default(false),
    // Extra hosts the embed may run on (besides hub_project.origins + website).
    allowedDomains: jsonb("allowed_domains").$type<string[]>().notNull().default([]),
    draft: jsonb("draft").$type<Partial<LoyaltyDesign>>(),
    publishedAt: timestamp("published_at"),
    // Bumped by "Reset scanner link": older staff links stop working.
    scannerVersion: integer("scanner_version").notNull().default(1),
    // The newest Wallet message (Messages tab); shown on the pass back, change = lock-screen notification.
    latestMessage: text("latest_message"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProject: uniqueIndex("uq_hub_loyalty_settings_project").on(t.projectId),
  })
);

export const hubLoyaltyMember = pgTable(
  "hub_loyalty_member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    // agency_lead.id (the Inbox contact), no FK.
    leadId: integer("lead_id"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    birthday: date("birthday"),
    stamps: integer("stamps").notNull().default(0),
    rewardsEarned: integer("rewards_earned").notNull().default(0),
    rewardsRedeemed: integer("rewards_redeemed").notNull().default(0),
    // Random, printed in the card's QR; the scanner looks members up by it.
    serial: text("serial").notNull(),
    // Apple pass web service auth (ApplePass <token>).
    appleAuthToken: text("apple_auth_token").notNull(),
    walletStatus: text("wallet_status").$type<LoyaltyWalletStatus>().notNull().default("not_added"),
    source: text("source").$type<LoyaltyMemberSource>().notNull().default("signup_page"),
    // The owner app's Join QR adds ?s=<uuid> to the link; the sign-up carries it
    // here so that screen knows its own customer finished.
    joinSession: text("join_session"),
    lastStampAt: timestamp("last_stamp_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uqProjectEmail: uniqueIndex("uq_hub_loyalty_member_project_email").on(t.projectId, sql`lower(${t.email})`),
    uqSerial: uniqueIndex("uq_hub_loyalty_member_serial").on(t.serial),
    idxProject: index("hub_loyalty_member_project_idx").on(t.projectId, t.createdAt),
    idxJoinSession: index("hub_loyalty_member_join_session_idx").on(t.projectId, t.joinSession),
  })
);

export const hubLoyaltyEvent = pgTable(
  "hub_loyalty_event",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    memberId: uuid("member_id").notNull(),
    type: text("type").$type<LoyaltyEventType>().notNull(),
    // An undo points at the stamp/redeem it reverted.
    undoneId: integer("undone_id"),
    source: text("source").$type<LoyaltyEventSource>().notNull().default("system"),
    // Hub user who acted (source "hub"); null for the scanner and the server.
    actorUserId: text("actor_user_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxMember: index("hub_loyalty_event_member_idx").on(t.memberId, t.createdAt),
    idxProject: index("hub_loyalty_event_project_idx").on(t.projectId, t.createdAt),
  })
);

/** Apple Wallet devices that added a pass (the pass web service registers them). */
export const hubLoyaltyDevice = pgTable(
  "hub_loyalty_device",
  {
    id: serial("id").primaryKey(),
    deviceId: text("device_id").notNull(),
    pushToken: text("push_token").notNull(),
    serial: text("serial").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uqDeviceSerial: uniqueIndex("uq_hub_loyalty_device_serial").on(t.deviceId, t.serial),
    idxSerial: index("hub_loyalty_device_serial_idx").on(t.serial),
  })
);

/** Wallet messages sent from the Messages tab (Pro and up, one per day). */
export const hubLoyaltyMessage = pgTable(
  "hub_loyalty_message",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    body: text("body").notNull(),
    sentBy: text("sent_by"),
    // Cards in Wallet when it was sent.
    recipients: integer("recipients").notNull().default(0),
    sentAt: timestamp("sent_at").notNull().defaultNow(),
  },
  (t) => ({
    idxProject: index("hub_loyalty_message_project_idx").on(t.projectId, t.sentAt),
  })
);

/** 6-digit "get my card back" codes, stored hashed. */
export const hubLoyaltyCode = pgTable(
  "hub_loyalty_code",
  {
    id: serial("id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    idxLookup: index("hub_loyalty_code_lookup_idx").on(t.projectId, t.email, t.createdAt),
  })
);
