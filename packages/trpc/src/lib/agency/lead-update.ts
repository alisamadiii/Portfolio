import "server-only";

import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, type AgencyAdsActions, type AgencyLeadStatus } from "@workspace/drizzle/schema";

import { isGoogleAdsConfigured, uploadConversion } from "../google-ads";
import { addEvent } from "../inbox/contacts";
import { reportLeadStage } from "./conversion-uploads";

// One place that changes a contact's stage / value / details: the Inbox
// (stage select, board drag, phone chips, Mark as won / spam). Writes the
// first-entry timestamps, the timeline events and reports to Google Ads when
// the project has an ads account wired.

export type LeadRow = typeof agencyLead.$inferSelect;

export type AdsClient = {
  projectId: string;
  googleAdsCustomerId: string | null;
  googleAdsActions: AgencyAdsActions | null;
  googleAdsConversionAction?: string | null;
};

export type LeadUpdateInput = {
  status?: AgencyLeadStatus;
  valueCents?: number | null;
  lostReason?: string | null;
  name?: string;
  email?: string;
  phone?: string;
  tags?: string[];
};

export const STAGE_LABELS: Record<AgencyLeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Booked",
  won: "Won",
  lost: "Lost",
  spam: "Spam",
};

export async function applyLeadUpdate(
  client: AdsClient | null,
  current: LeadRow,
  input: LeadUpdateInput,
  actor: { id: string; name: string | null } | null
): Promise<LeadRow> {
  const status = input.status ?? current.status;
  const becameWon = status === "won" && current.status !== "won";
  const leftWon = status !== "won" && current.status === "won";
  // Every won lead needs a value (0 is fine) so it gets reported to Google.
  if (becameWon && (input.valueCents ?? current.valueCents) == null) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A job value is required to mark a contact won. Enter 0 if there was no revenue." });
  }
  const now = new Date();
  const [lead] = await db
    .update(agencyLead)
    .set({
      status,
      ...(input.valueCents !== undefined && { valueCents: input.valueCents }),
      ...(becameWon && { wonAt: now }),
      ...(leftWon && { wonAt: null }),
      // First time entering a status; set once, never cleared on revert.
      ...(status === "contacted" && !current.contactedAt && { contactedAt: now }),
      ...((status === "qualified" || status === "won") && !current.qualifiedAt && { qualifiedAt: now }),
      ...(status === "lost" && !current.lostAt && { lostAt: now }),
      ...(input.lostReason !== undefined && { lostReason: input.lostReason }),
      ...(input.name !== undefined && { name: input.name || null }),
      ...(input.email !== undefined && { email: input.email || null }),
      ...(input.phone !== undefined && { phone: input.phone || null }),
      ...(input.tags !== undefined && { tags: input.tags }),
      // Leaving New counts as the team having acted on the lead.
      ...(status !== "new" && current.status === "new" && !current.repliedAt && { repliedAt: now }),
      ...(status === "spam" && { spamReason: current.spamReason ?? "Marked by you" }),
      ...(status !== "spam" && current.status === "spam" && { spamReason: null }),
    })
    .where(eq(agencyLead.id, current.id))
    .returning();

  if (status !== current.status) {
    const type = status === "spam" ? "spam" : current.status === "spam" ? "not_spam" : "stage";
    await addEvent({ projectId: current.projectId, leadId: current.id, type, data: { from: current.status, to: status }, actor });
  }
  if (input.valueCents !== undefined && input.valueCents !== current.valueCents && status !== current.status) {
    // The stage event already carries the new value below; nothing else to log.
  } else if (input.valueCents !== undefined && input.valueCents !== current.valueCents) {
    await addEvent({ projectId: current.projectId, leadId: current.id, type: "value", data: { valueCents: input.valueCents }, actor });
  }
  if (client) {
    await Promise.all([reportWonLead(client, lead!), reportLeadStage(client, lead!, "qualified")]);
  }
  return lead!;
}

/**
 * Upload a won lead as a closed-deal conversion and record the outcome on the
 * row. Never throws: a failed upload is kept on the lead (conversionError).
 */
export async function reportWonLead(client: AdsClient, lead: LeadRow) {
  // valueCents == null (old rows): skipped until a value is entered; 0 uploads.
  if (lead.status !== "won" || lead.valueCents == null || lead.conversionUploadedAt) return;
  if (!client.googleAdsCustomerId || !client.googleAdsConversionAction) return;
  if (!isGoogleAdsConfigured()) return;
  try {
    const { requestId } = await uploadConversion({
      customerId: client.googleAdsCustomerId,
      conversionAction: client.googleAdsConversionAction,
      valueCents: lead.valueCents,
      currency: lead.currency,
      convertedAt: lead.wonAt ?? new Date(),
      transactionId: `lead-${lead.id}-won`,
      gclid: lead.gclid,
      gbraid: lead.gbraid,
      wbraid: lead.wbraid,
      email: lead.email,
      phone: lead.phone,
    });
    await db
      .update(agencyLead)
      .set({
        conversionUploadedAt: new Date(),
        conversionError: null,
        // The async verify pass confirms the records with this request id.
        adsUploads: sql`coalesce(${agencyLead.adsUploads}, '{}'::jsonb) || ${JSON.stringify({
          won: { at: new Date().toISOString(), ...(requestId && { requestId }) },
        })}::jsonb`,
      })
      .where(eq(agencyLead.id, lead.id));
  } catch (error) {
    await db
      .update(agencyLead)
      .set({ conversionError: error instanceof Error ? error.message : String(error) })
      .where(eq(agencyLead.id, lead.id));
  }
}
