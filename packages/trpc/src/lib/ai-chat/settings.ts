import "server-only";

import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatSettings, hubProject, type ChatDesign } from "@workspace/drizzle/schema";

import { publicObjectUrl } from "../r2";
import { DEFAULT_DESIGN, DESIGN_KEYS, assistantDisplayName, defaultWelcome } from "./shared";
import type { WidgetConfig } from "./types";

export type ChatSettingsRow = typeof hubChatSettings.$inferSelect;

/** `site_` + 12 lowercase base32 chars. */
export const newSiteKey = () => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  const bytes = randomBytes(12);
  let out = "site_";
  for (let i = 0; i < 12; i++) out += alphabet[bytes[i]! % 32];
  return out;
};

/** The project's settings row, created with defaults on first use. */
export async function ensureChatSettings(projectId: string): Promise<ChatSettingsRow> {
  const existing = await db.query.hubChatSettings.findFirst({ where: eq(hubChatSettings.projectId, projectId) });
  if (existing) return existing;
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { name: true },
  });
  const [row] = await db
    .insert(hubChatSettings)
    .values({
      projectId,
      siteKey: newSiteKey(),
      welcome: defaultWelcome(project?.name ?? null),
      suggestions: DEFAULT_DESIGN.suggestions,
    })
    .onConflictDoNothing({ target: hubChatSettings.projectId })
    .returning();
  if (row) return row;
  return (await db.query.hubChatSettings.findFirst({ where: eq(hubChatSettings.projectId, projectId) }))!;
}

export const chatSettingsBySiteKey = (siteKey: string) =>
  db.query.hubChatSettings.findFirst({ where: eq(hubChatSettings.siteKey, siteKey) });

/** The published design (the columns). */
export const publishedDesign = (row: ChatSettingsRow): ChatDesign => ({
  accent: row.accent,
  theme: row.theme,
  position: row.position,
  launcherStyle: row.launcherStyle,
  launcherLabel: row.launcherLabel,
  assistantName: row.assistantName,
  logoKey: row.logoKey,
  welcome: row.welcome,
  suggestions: row.suggestions,
  autoOpenAfterSec: row.autoOpenAfterSec,
  askContactFirst: row.askContactFirst,
  sound: row.sound,
  poweredBy: row.poweredBy,
});

/** Published design with the unpublished edits on top (Design tab + Test chat). */
export const draftDesign = (row: ChatSettingsRow): ChatDesign => ({
  ...publishedDesign(row),
  ...(row.draft ?? {}),
});

export const hasPendingDraft = (row: ChatSettingsRow) => {
  if (!row.draft) return false;
  const live = publishedDesign(row);
  return DESIGN_KEYS.some((k) => k in row.draft! && JSON.stringify(row.draft![k]) !== JSON.stringify(live[k]));
};

/** What the widget may know. Never tokens, never other projects. */
export const widgetConfig = (
  row: ChatSettingsRow,
  design: ChatDesign,
  businessName: string | null,
  /** hub_project.logoKey: the header avatar when the Design tab has no logo of its own. */
  projectLogoKey: string | null = null
): WidgetConfig => {
  const name = assistantDisplayName(design, businessName);
  return {
    enabled: row.enabled,
    name,
    initial: (name.trim()[0] ?? "A").toUpperCase(),
    logoUrl: publicObjectUrl(design.logoKey ?? projectLogoKey),
    status: "Usually replies instantly",
    accent: design.accent,
    theme: design.theme,
    position: design.position,
    launcherStyle: design.launcherStyle,
    launcherLabel: design.launcherLabel,
    welcome: design.welcome || defaultWelcome(businessName),
    suggestions: design.suggestions.slice(0, 4),
    bookingUrl: row.bookingUrl,
    behavior: {
      autoOpenAfterSec: design.autoOpenAfterSec,
      askContactFirst: design.askContactFirst,
      sound: design.sound,
      poweredBy: design.poweredBy,
    },
  };
};

/** Copy the draft onto the published columns. */
export async function publishChatDesign(projectId: string) {
  const row = await ensureChatSettings(projectId);
  const design = draftDesign(row);
  const now = new Date();
  await db
    .update(hubChatSettings)
    .set({ ...design, draft: null, publishedAt: now, updatedAt: now })
    .where(eq(hubChatSettings.id, row.id));
  return design;
}
