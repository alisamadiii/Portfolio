import "server-only";

import { createElement } from "react";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, hubProject } from "@workspace/drizzle/schema";
import { email } from "@workspace/email";
import AgencyLeadEmail from "@workspace/email/emails/agency-lead";
import { urls } from "@workspace/ui/lib/company";

import { projectNotifyEmail } from "../project-owner";
import { publicObjectUrl } from "../r2";
import { CHANNEL_LABELS, classifyLead } from "./lead-channel";
import { hostOf } from "./origins";

// The one "new lead" email for the project owner, whatever created the lead
// (AI chat today; the website form route can switch to it). Never throws:
// the lead is already saved, a failed email must not fail the caller.
// CHAT_EMAIL_DRY_RUN=1 (local testing) logs instead of sending.

type LeadRow = typeof agencyLead.$inferSelect;

export type LeadEmailExtras = { conversationUrl?: string | null };

/** The rows of the email, in order; empty fields are skipped. */
export const leadEmailLines = (
  lead: Pick<LeadRow, "name" | "email" | "phone" | "message" | "fields" | "source" | "channel">,
  extras: LeadEmailExtras = {}
): [string, string][] => {
  const channel = lead.channel ?? classifyLead({ source: lead.source });
  const source = lead.source === "chat" ? `${CHANNEL_LABELS[channel]} via AI chat` : CHANNEL_LABELS[channel];
  const lines: [string, string][] = [];
  if (lead.name) lines.push(["Name", lead.name]);
  if (lead.email) lines.push(["Email", lead.email]);
  if (lead.phone) lines.push(["Phone", lead.phone]);
  if (lead.message) lines.push(["Message", lead.message]);
  for (const [k, v] of Object.entries(lead.fields ?? {})) if (v) lines.push([k, v]);
  lines.push(["Source", source]);
  if (extras.conversationUrl) lines.push(["Conversation", extras.conversationUrl]);
  return lines;
};

export const leadEmailSubject = (lead: Pick<LeadRow, "name" | "email" | "phone">, siteName: string) =>
  `New lead from ${lead.name?.trim() || lead.email?.trim() || lead.phone?.trim() || siteName}`;

export const emailDryRun = () => process.env.CHAT_EMAIL_DRY_RUN === "1";

export async function notifyNewLead(
  leadId: number,
  opts: { conversationId?: string | null } = {}
): Promise<"sent" | "skipped" | "failed"> {
  try {
    const lead = await db.query.agencyLead.findFirst({ where: eq(agencyLead.id, leadId) });
    if (!lead) return "skipped";
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, lead.projectId),
      columns: { name: true, websiteUrl: true, logoKey: true },
    });
    const to = await projectNotifyEmail(lead.projectId);
    const siteName = project?.name?.trim() || hostOf(project?.websiteUrl) || "your site";
    const conversationUrl = opts.conversationId ? `${urls.cms}/p/${lead.projectId}/ai-chat?tab=conversations&c=${opts.conversationId}` : null;
    const lines = leadEmailLines(lead, { conversationUrl });
    const subject = leadEmailSubject(lead, siteName);
    if (emailDryRun()) {
      console.info(`[lead-notify] dry run: would email ${to ?? "(no address)"}: "${subject}" (${lines.length} lines)`);
      return "skipped";
    }
    if (!to) return "skipped";
    const result = await email.send({
      from: "New Lead <noreply@alisamadii.com>",
      to,
      replyTo: lead.email?.trim() || undefined,
      subject,
      react: createElement(AgencyLeadEmail, {
        siteName,
        lines,
        leadUrl: `${urls.cms}/p/${lead.projectId}/leads/${lead.id}`,
        logoUrl: publicObjectUrl(project?.logoKey),
      }),
    });
    return "error" in result && result.error ? "failed" : "sent";
  } catch (error) {
    console.error("[lead-notify] failed", error);
    return "failed";
  }
}
