import "server-only";

import { createElement } from "react";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  agencyLead,
  hubLoyaltyCode,
  hubLoyaltyDevice,
  hubLoyaltyEvent,
  hubLoyaltyMember,
  type LoyaltyDesign,
  type LoyaltyEventSource,
  type LoyaltyMemberSource,
} from "@workspace/drizzle/schema";
import { email as emailService } from "@workspace/email";
import LoyaltyCodeEmail from "@workspace/email/emails/loyalty-code";

import { addEvent, createContact, matchContact, normalizeEmail } from "../inbox/contacts";
import { reviewTargetUrl } from "../project-business-shared";
import { publicObjectUrl } from "../r2";
import { pushPassUpdates } from "./apple-push";
import { isGoogleWalletConfigured, updateGoogleObject } from "./google-wallet";
import { ADMIN_LOYALTY_LIMITS, type LoyaltyLimits } from "./plans";
import type { LoyaltyEntitlement } from "./settings";
import {
  ensureLoyaltySettings,
  loyaltyEntitlement,
  loyaltyProject,
  loyaltySlug,
  memberCount,
  publishedDesign,
  type LoyaltyProject,
} from "./settings";
import { addStamp, canUndo, redeem, undo } from "./stamps";
import { memberToken } from "./token";

// Members: joining (and linking the Inbox contact), getting a card back with
// an emailed code, and the scanner's stamp / redeem / undo. After every change
// the member's Apple passes get a push and the Google object is updated.

export type MemberRow = typeof hubLoyaltyMember.$inferSelect;

// No 0/O/1/I: staff may type it when the camera can't read the QR.
const SERIAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newSerial = () => Array.from({ length: 10 }, () => SERIAL_ALPHABET[randomInt(SERIAL_ALPHABET.length)]).join("");

export const reviewUrlFor = (project: LoyaltyProject) => reviewTargetUrl(project);

/** Whether the public form / scanner works right now: the switch is on (free tier or a plan; the member cap is checked on join). */
export async function loyaltyOpen(projectId: string) {
  const [settings, entitlement] = await Promise.all([ensureLoyaltySettings(projectId), loyaltyEntitlement(projectId)]);
  return { settings, entitlement, open: settings.enabled };
}

export const memberLimitReached = async (projectId: string, limits: LoyaltyLimits) =>
  limits.members != null && (await memberCount(projectId)) >= limits.members;

// ─── Join ───────────────────────────────────────────────────────

export type JoinInput = {
  name: string;
  email: string;
  phone?: string | null;
  birthday?: string | null;
  pageUrl?: string | null;
  source?: LoyaltyMemberSource;
  /** The ?s= of the owner app's Join QR: lets that phone see this customer finish. */
  session?: string | null;
};
export type JoinResult =
  | { status: "joined"; token: string }
  | { status: "exists" }
  | { status: "full" }
  | { status: "off" };

export async function joinLoyalty(projectId: string, input: JoinInput): Promise<JoinResult> {
  const { settings, entitlement, open } = await loyaltyOpen(projectId);
  if (!open) return { status: "off" };
  const email = normalizeEmail(input.email);
  if (!email) return { status: "off" };

  const existing = await db.query.hubLoyaltyMember.findFirst({
    where: and(eq(hubLoyaltyMember.projectId, projectId), sql`lower(${hubLoyaltyMember.email}) = ${email}`),
    columns: { id: true },
  });
  if (existing) {
    // The owner's Join QR screen also gets an answer for a returning customer.
    if (input.session) await db.update(hubLoyaltyMember).set({ joinSession: input.session }).where(eq(hubLoyaltyMember.id, existing.id));
    return { status: "exists" };
  }
  if (await memberLimitReached(projectId, entitlement.limits)) return { status: "full" };

  const design = publishedDesign(settings);
  const [member] = await db
    .insert(hubLoyaltyMember)
    .values({
      projectId,
      name: input.name.trim(),
      email,
      phone: design.showPhone ? input.phone?.trim() || null : null,
      birthday: design.showBirthday ? input.birthday || null : null,
      serial: newSerial(),
      appleAuthToken: randomBytes(24).toString("base64url"),
      source: input.source ?? "signup_page",
      joinSession: input.session ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!member) return { status: "exists" };

  await db.insert(hubLoyaltyEvent).values({ projectId, memberId: member.id, type: "join" });
  await linkContact(member, input.pageUrl ?? null).catch((e) => console.error("[loyalty] contact link failed", e));
  return { status: "joined", token: memberToken(member.id) };
}

/** One person = one contact: match by phone then email, else a new contact; either way a "Joined loyalty" event. */
async function linkContact(member: MemberRow, pageUrl: string | null) {
  const match = await matchContact(member.projectId, { phone: member.phone, email: member.email });
  let leadId: number;
  if (match) {
    leadId = match.id;
    const fill: Partial<typeof agencyLead.$inferInsert> = {};
    if (!match.name) fill.name = member.name;
    if (!match.phone && member.phone) fill.phone = member.phone;
    if (!match.email) fill.email = member.email;
    if (Object.keys(fill).length) await db.update(agencyLead).set(fill).where(eq(agencyLead.id, match.id));
  } else {
    const lead = await createContact({
      projectId: member.projectId,
      source: "form",
      name: member.name,
      phone: member.phone,
      email: member.email,
      pageUrl,
      formName: "Loyalty card",
    });
    leadId = lead.id;
  }
  await db.update(hubLoyaltyMember).set({ leadId }).where(eq(hubLoyaltyMember.id, member.id));
  await addEvent({ projectId: member.projectId, leadId, type: "loyalty_joined", data: { name: member.name, email: member.email, phone: member.phone } });
}

// ─── Get my card back (emailed code) ────────────────────────────

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const CODES_PER_WINDOW = 3;

const hashCode = (projectId: string, email: string, code: string) =>
  createHash("sha256").update(`${projectId}:${email}:${code}`).digest("hex");

/**
 * Email a 6-digit code to a member. Same answer whether or not the email is a
 * member (no member lookup by guessing), and nothing is sent to non-members.
 * The only email the Loyalty app sends, and only on the customer's request.
 */
export async function sendLoginCode(projectId: string, rawEmail: string): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!email) return;
  const member = await db.query.hubLoyaltyMember.findFirst({
    where: and(eq(hubLoyaltyMember.projectId, projectId), sql`lower(${hubLoyaltyMember.email}) = ${email}`),
    columns: { id: true },
  });
  if (!member) return;

  const recent = await db
    .select({ id: hubLoyaltyCode.id })
    .from(hubLoyaltyCode)
    .where(and(eq(hubLoyaltyCode.projectId, projectId), eq(hubLoyaltyCode.email, email), gt(hubLoyaltyCode.createdAt, new Date(Date.now() - CODE_TTL_MS))));
  if (recent.length >= CODES_PER_WINDOW) return;

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(hubLoyaltyCode).values({
    projectId,
    email,
    codeHash: hashCode(projectId, email, code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });

  const project = await loyaltyProject(projectId);
  const settings = await ensureLoyaltySettings(projectId);
  const businessName = project?.name?.trim() || "Our shop";
  await emailService.send({
    from: `${businessName.replace(/[<>"]/g, "")} <noreply@alisamadii.com>`,
    to: email,
    subject: `${code} is your ${businessName} card code`,
    react: createElement(LoyaltyCodeEmail, {
      code,
      businessName,
      logoUrl: publicObjectUrl(settings.logoKey ?? project?.logoKey ?? null),
    }),
  });
}

/** The member's card token for a right code, else null. Five wrong tries burn the code. */
export async function verifyLoginCode(projectId: string, rawEmail: string, code: string): Promise<string | null> {
  const email = normalizeEmail(rawEmail);
  if (!email || !/^\d{6}$/.test(code)) return null;
  const [row] = await db
    .select()
    .from(hubLoyaltyCode)
    .where(and(eq(hubLoyaltyCode.projectId, projectId), eq(hubLoyaltyCode.email, email), isNull(hubLoyaltyCode.usedAt), gt(hubLoyaltyCode.expiresAt, new Date())))
    .orderBy(desc(hubLoyaltyCode.createdAt))
    .limit(1);
  if (!row || row.attempts >= CODE_MAX_ATTEMPTS) return null;
  const expected = Buffer.from(row.codeHash, "hex");
  const given = Buffer.from(hashCode(projectId, email, code), "hex");
  if (!timingSafeEqual(expected, given)) {
    await db.update(hubLoyaltyCode).set({ attempts: sql`${hubLoyaltyCode.attempts} + 1` }).where(eq(hubLoyaltyCode.id, row.id));
    return null;
  }
  await db.update(hubLoyaltyCode).set({ usedAt: new Date() }).where(eq(hubLoyaltyCode.id, row.id));
  const member = await db.query.hubLoyaltyMember.findFirst({
    where: and(eq(hubLoyaltyMember.projectId, projectId), sql`lower(${hubLoyaltyMember.email}) = ${email}`),
    columns: { id: true },
  });
  return member ? memberToken(member.id) : null;
}

// ─── Scanner ────────────────────────────────────────────────────

export type ScanView = {
  id: string;
  name: string;
  stamps: number;
  required: number;
  rewardText: string;
  rewardsRedeemed: number;
  full: boolean;
  lastVisitAt: string | null;
  /** The last stamp/redeem that can still be undone. */
  undoable: { id: number; type: "stamp" | "redeem" } | null;
};

/** Who changed a card: the scanner (anyone with the link) or a hub user. */
export type Actor = { source: LoyaltyEventSource; actorUserId?: string | null };

const CARD_EVENTS = ["stamp", "redeem", "undo"] as const;

/** The member's last stamp/redeem, if it's still undoable and was made by the same actor. Wallet events don't count. */
const lastUndoable = async (memberId: string, actor?: Actor) => {
  const [last] = await db
    .select()
    .from(hubLoyaltyEvent)
    .where(and(eq(hubLoyaltyEvent.memberId, memberId), inArray(hubLoyaltyEvent.type, [...CARD_EVENTS])))
    .orderBy(desc(hubLoyaltyEvent.id))
    .limit(1);
  if (!last || (last.type !== "stamp" && last.type !== "redeem") || !canUndo(last.createdAt)) return null;
  if (actor && (last.source !== actor.source || (actor.source === "hub" && last.actorUserId !== (actor.actorUserId ?? null)))) return null;
  return { id: last.id, type: last.type };
};

export async function scanView(member: MemberRow, design: LoyaltyDesign, actor?: Actor): Promise<ScanView> {
  return {
    id: member.id,
    name: member.name,
    stamps: member.stamps,
    required: design.stampsRequired,
    rewardText: design.rewardText,
    rewardsRedeemed: member.rewardsRedeemed,
    full: member.stamps >= design.stampsRequired,
    lastVisitAt: member.lastStampAt?.toISOString() ?? null,
    undoable: await lastUndoable(member.id, actor),
  };
}

export const memberBySerial = (projectId: string, serial: string) =>
  db.query.hubLoyaltyMember.findFirst({
    where: and(eq(hubLoyaltyMember.projectId, projectId), eq(hubLoyaltyMember.serial, serial.trim().toUpperCase())),
  });

export const memberById = (projectId: string, memberId: string) =>
  db.query.hubLoyaltyMember.findFirst({ where: and(eq(hubLoyaltyMember.projectId, projectId), eq(hubLoyaltyMember.id, memberId)) });

type Change = { ok: true; member: MemberRow } | { ok: false; message: string };

/** Write the new card state only if nobody changed it in between (two phones scanning at once). */
async function writeState(member: MemberRow, next: Pick<MemberRow, "stamps" | "rewardsEarned" | "rewardsRedeemed">, extra: Partial<MemberRow> = {}) {
  const [row] = await db
    .update(hubLoyaltyMember)
    .set({ ...next, ...extra, updatedAt: new Date() })
    .where(and(eq(hubLoyaltyMember.id, member.id), eq(hubLoyaltyMember.stamps, member.stamps), eq(hubLoyaltyMember.rewardsRedeemed, member.rewardsRedeemed)))
    .returning();
  return row ?? null;
}

const eventActor = (actor: Actor) => ({ source: actor.source, actorUserId: actor.actorUserId ?? null });

export async function stampMember(member: MemberRow, design: LoyaltyDesign, actor: Actor): Promise<Change> {
  const now = new Date();
  const r = addStamp(member, design.stampsRequired, member.lastStampAt, now);
  if (!r.ok) return { ok: false, message: r.reason === "full" ? "The card is full. Give the reward first." : "Already stamped a moment ago." };
  const row = await writeState(member, r.next, { lastStampAt: now });
  if (!row) return { ok: false, message: "The card just changed. Scan again." };
  await db.insert(hubLoyaltyEvent).values({ projectId: member.projectId, memberId: member.id, type: "stamp", ...eventActor(actor) });
  queueSync(row.id, member.projectId);
  return { ok: true, member: row };
}

export async function redeemMember(member: MemberRow, design: LoyaltyDesign, actor: Actor): Promise<Change> {
  const r = redeem(member, design.stampsRequired);
  if (!r.ok) return { ok: false, message: "The card isn't full yet." };
  const row = await writeState(member, r.next);
  if (!row) return { ok: false, message: "The card just changed. Scan again." };
  await db.insert(hubLoyaltyEvent).values({ projectId: member.projectId, memberId: member.id, type: "redeem", ...eventActor(actor) });
  queueSync(row.id, member.projectId);
  return { ok: true, member: row };
}

export async function undoLast(member: MemberRow, design: LoyaltyDesign, actor: Actor): Promise<Change> {
  const last = await lastUndoable(member.id, actor);
  if (!last) return { ok: false, message: "Nothing to undo." };
  // Undoing a stamp puts "last visit" back to the stamp before it.
  const extra = last.type === "stamp" ? { lastStampAt: await previousStampAt(member.id, last.id) } : {};
  const row = await writeState(member, undo(member, last.type, design.stampsRequired), extra);
  if (!row) return { ok: false, message: "The card just changed. Scan again." };
  await db.insert(hubLoyaltyEvent).values({ projectId: member.projectId, memberId: member.id, type: "undo", undoneId: last.id, ...eventActor(actor) });
  queueSync(row.id, member.projectId);
  return { ok: true, member: row };
}

/** The newest stamp before `beforeId` that wasn't itself undone. */
async function previousStampAt(memberId: string, beforeId: number) {
  const rows = await db
    .select({ id: hubLoyaltyEvent.id, type: hubLoyaltyEvent.type, undoneId: hubLoyaltyEvent.undoneId, at: hubLoyaltyEvent.createdAt })
    .from(hubLoyaltyEvent)
    .where(and(eq(hubLoyaltyEvent.memberId, memberId), inArray(hubLoyaltyEvent.type, [...CARD_EVENTS])))
    .orderBy(desc(hubLoyaltyEvent.id))
    .limit(200);
  const undone = new Set(rows.filter((r) => r.type === "undo" && r.undoneId).map((r) => r.undoneId));
  return rows.find((r) => r.type === "stamp" && r.id < beforeId && !undone.has(r.id))?.at ?? null;
}

// ─── Hub: one member ────────────────────────────────────────────

export type MemberActivity = { id: number; type: string; source: LoyaltyEventSource; at: Date; undone: boolean };

/** The member's last 20 events, newest first; undo rows are folded into the event they reverted. */
export async function memberActivity(memberId: string): Promise<MemberActivity[]> {
  const rows = await db
    .select()
    .from(hubLoyaltyEvent)
    .where(eq(hubLoyaltyEvent.memberId, memberId))
    .orderBy(desc(hubLoyaltyEvent.id))
    .limit(40);
  const undone = new Set(rows.filter((r) => r.type === "undo" && r.undoneId).map((r) => r.undoneId!));
  return rows
    .filter((r) => r.type !== "undo")
    .slice(0, 20)
    .map((r) => ({ id: r.id, type: r.type, source: r.source, at: r.createdAt, undone: undone.has(r.id) }));
}

export async function updateMember(member: MemberRow, patch: { name?: string; phone?: string | null }) {
  const [row] = await db
    .update(hubLoyaltyMember)
    .set({ ...(patch.name !== undefined && { name: patch.name.trim() }), ...(patch.phone !== undefined && { phone: patch.phone?.trim() || null }), updatedAt: new Date() })
    .where(eq(hubLoyaltyMember.id, member.id))
    .returning();
  if (row) queueSync(row.id, row.projectId);
  return row;
}

/** Removes the member, their history and Apple registrations. The Inbox contact stays. */
export async function deleteMember(member: MemberRow) {
  await db.delete(hubLoyaltyDevice).where(eq(hubLoyaltyDevice.serial, member.serial));
  await db.delete(hubLoyaltyEvent).where(eq(hubLoyaltyEvent.memberId, member.id));
  await db.delete(hubLoyaltyMember).where(eq(hubLoyaltyMember.id, member.id));
}

/** Publishing a smaller card: stamps above the new size are capped (capStamps). */
export const capProjectStamps = (projectId: string, required: number) =>
  db
    .update(hubLoyaltyMember)
    .set({ stamps: required })
    .where(and(eq(hubLoyaltyMember.projectId, projectId), gt(hubLoyaltyMember.stamps, required)));

// ─── Wallet signal (Apple pass web service) ─────────────────────

/** A device registered the pass: the card is in Wallet. Logs `wallet_added` only when the status changes. */
export async function markWalletAdded(serial: string) {
  const [row] = await db
    .update(hubLoyaltyMember)
    .set({ walletStatus: "added" })
    .where(and(eq(hubLoyaltyMember.serial, serial), ne(hubLoyaltyMember.walletStatus, "added")))
    .returning({ id: hubLoyaltyMember.id, projectId: hubLoyaltyMember.projectId });
  if (row) await db.insert(hubLoyaltyEvent).values({ projectId: row.projectId, memberId: row.id, type: "wallet_added", source: "system" });
  return row ?? null;
}

/** A device unregistered: when no device has the pass anymore, it was removed from Wallet. */
export async function markWalletRemovedIfGone(serial: string) {
  const [left] = await db.select({ id: hubLoyaltyDevice.id }).from(hubLoyaltyDevice).where(eq(hubLoyaltyDevice.serial, serial)).limit(1);
  if (left) return null;
  const [row] = await db
    .update(hubLoyaltyMember)
    .set({ walletStatus: "removed" })
    .where(and(eq(hubLoyaltyMember.serial, serial), eq(hubLoyaltyMember.walletStatus, "added")))
    .returning({ id: hubLoyaltyMember.id, projectId: hubLoyaltyMember.projectId });
  if (row) await db.insert(hubLoyaltyEvent).values({ projectId: row.projectId, memberId: row.id, type: "wallet_removed", source: "system" });
  return row ?? null;
}

// ─── Wallet sync ────────────────────────────────────────────────

/** Fire and forget: a slow Apple or Google never holds up the counter. */
const queueSync = (memberId: string, projectId: string) => {
  void syncMember(memberId, projectId).catch((e) => console.error("[loyalty] wallet sync failed", e));
};

/** Push the member's Apple devices and update the Google object. */
export async function syncMember(memberId: string, projectId: string) {
  const member = await memberById(projectId, memberId);
  if (!member) return;
  const settings = await ensureLoyaltySettings(projectId);
  const devices = await db.select({ pushToken: hubLoyaltyDevice.pushToken }).from(hubLoyaltyDevice).where(eq(hubLoyaltyDevice.serial, member.serial));
  const [gone] = await Promise.all([
    pushPassUpdates(devices.map((d) => d.pushToken)),
    isGoogleWalletConfigured()
      ? loyaltySlug(projectId).then((slug) => updateGoogleObject(member, publishedDesign(settings), { id: projectId, slug }))
      : undefined,
  ]);
  if (gone.length) {
    await db.delete(hubLoyaltyDevice).where(inArray(hubLoyaltyDevice.pushToken, gone));
    await markWalletRemovedIfGone(member.serial);
  }
}

/** After Publish or a Wallet message: every Apple pass of the project refreshes. */
export async function pushProjectPasses(projectId: string) {
  const rows = await db
    .select({ pushToken: hubLoyaltyDevice.pushToken, serial: hubLoyaltyDevice.serial })
    .from(hubLoyaltyDevice)
    .innerJoin(hubLoyaltyMember, eq(hubLoyaltyMember.serial, hubLoyaltyDevice.serial))
    .where(eq(hubLoyaltyMember.projectId, projectId));
  const gone = await pushPassUpdates(rows.map((r) => r.pushToken));
  if (gone.length) {
    await db.delete(hubLoyaltyDevice).where(inArray(hubLoyaltyDevice.pushToken, gone));
    const serials = new Set(rows.filter((r) => gone.includes(r.pushToken)).map((r) => r.serial));
    for (const serial of serials) await markWalletRemovedIfGone(serial);
  }
}

/** Limits for the hub: the plan's; an admin without a plan gets the top tier's, everyone else the free tier's. */
export const effectiveLimits = (entitlement: LoyaltyEntitlement, isAdmin: boolean): LoyaltyLimits =>
  entitlement.paid || !isAdmin ? entitlement.limits : ADMIN_LOYALTY_LIMITS;
