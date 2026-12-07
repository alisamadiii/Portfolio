import { after, NextResponse } from "next/server";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/pool";
import { agencyLead, type AgencyLeadUtm } from "@workspace/drizzle/schema";
import { sendEmail } from "@workspace/email/usesend";
import {
  FORM_HOURLY_LIMIT,
  MAX_BODY_BYTES,
  MAX_FIELDS,
  isEmail,
  stripUrl,
  tooFast,
} from "@workspace/trpc/lib/agency/lead-capture";
import { CHANNEL_LABELS, classifyLead } from "@workspace/trpc/lib/agency/lead-channel";
import { reportLeadStage } from "@workspace/trpc/lib/agency/conversion-uploads";
import { classifyFormSpam } from "@workspace/trpc/lib/inbox/ai";
import { addEvent, matchContact } from "@workspace/trpc/lib/inbox/contacts";
import { notify } from "@workspace/trpc/lib/notifications/notify";
import { notificationTemplates } from "@workspace/trpc/lib/notifications/templates";
import { capture } from "@workspace/posthog/server";
import { urls } from "@workspace/ui/lib/company";

import {
  attributionSchema,
  clientIp,
  corsHeaders,
  findClientByProjectId,
  hostOf,
  isAllowedOrigin,
  isRateLimited,
  leadEmail,
  parseProjectIdParam,
} from "@/lib/agency-public";
import { visitorIdOk } from "@/lib/widget-public";

// ─── Agency lead capture ────────────────────────────────────────
// Public endpoint behind the capture script (public/leads.js) on agency clients'
// websites. Saves the submission as an agency_lead, with the ad click IDs
// and UTMs the script kept in its cookie, and emails the client.
//
// leads.js posts JSON as text/plain, a "simple" CORS request with no preflight.
// The Origin header is still checked against the client's own domains.

export async function OPTIONS(req: Request) {
  return new Response(null, {
    status: 200,
    headers: corsHeaders(req.headers.get("origin")),
  });
}

// ─── Payload ────────────────────────────────────────────────────

const short = z.string().max(500).optional();

const bodySchema = attributionSchema.extend({
  fields: z
    .record(z.string().max(100), z.string().max(5000))
    .refine((fields) => Object.keys(fields).length <= MAX_FIELDS, "Too many fields"),
  formName: short,
  /** leads.js visitor id (localStorage, shared with the chat widget), analytics only. */
  vid: z.string().max(64).optional(),
});

// Common field names, matched case-insensitively against the form's inputs.
const NAME_KEYS = ["name", "full_name", "fullname", "your-name", "your_name"];
const EMAIL_KEYS = ["email", "e-mail", "email_address", "your-email", "your_email"];
const PHONE_KEYS = ["phone", "tel", "telephone", "phone_number", "mobile", "your-phone"];
const MESSAGE_KEYS = ["message", "comments", "comment", "details", "description", "your-message"];

function splitFields(fields: Record<string, string>) {
  const rest: Record<string, string> = {};
  const picked: { name?: string; email?: string; phone?: string; message?: string } = {};

  for (const [key, raw] of Object.entries(fields)) {
    const value = raw.trim();
    if (!value) continue;
    const k = key.toLowerCase();
    if (!picked.name && NAME_KEYS.includes(k)) picked.name = value;
    else if (!picked.email && EMAIL_KEYS.includes(k) && isEmail(value)) picked.email = value;
    else if (!picked.phone && PHONE_KEYS.includes(k)) picked.phone = value;
    else if (!picked.message && MESSAGE_KEYS.includes(k)) picked.message = value;
    else rest[key] = value;
  }

  // "first_name" + "last_name" forms.
  if (!picked.name) {
    const first = Object.entries(rest).find(([k]) => /^first[_-]?name$/i.test(k));
    const last = Object.entries(rest).find(([k]) => /^last[_-]?name$/i.test(k));
    if (first || last) {
      picked.name = [first?.[1], last?.[1]].filter(Boolean).join(" ");
      if (first) delete rest[first[0]];
      if (last) delete rest[last[0]];
    }
  }

  return { ...picked, rest };
}

const looksLikeSpam = (text: string) =>
  (text.match(/https?:\/\//g) ?? []).length > 3;

// ─── Handler ────────────────────────────────────────────────────

export async function POST(
  req: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId: projectIdParam } = await params;
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);

  const projectId = parseProjectIdParam(projectIdParam);
  if (projectId === null) {
    return NextResponse.json({ error: "Unknown form" }, { status: 404, headers });
  }

  const client = await findClientByProjectId(projectId);
  if (!client) {
    return NextResponse.json({ error: "Unknown form" }, { status: 404, headers });
  }
  if (!isAllowedOrigin(origin, client)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers });
  }

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Submission too large" }, { status: 413, headers });
  }

  if (await isRateLimited(`form:${projectId}:${clientIp(req)}`)) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a few minutes." },
      { status: 429, headers }
    );
  }

  // text/plain body (no preflight), parsed as JSON. Length is checked again
  // since content-length can be missing (chunked).
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Submission too large" }, { status: 413, headers });
  }
  const parsed = bodySchema.safeParse(
    (() => {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })()
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400, headers });
  }
  const data = parsed.data;
  const { name, email, phone, message, rest } = splitFields(data.fields);

  if (!name && !email && !phone && !message && !Object.keys(rest).length) {
    return NextResponse.json({ error: "Empty submission" }, { status: 400, headers });
  }

  // A burst on one form (bots rotating IPs) is saved without emailing anyone.
  const [recent] = await db
    .select({ n: count() })
    .from(agencyLead)
    .where(
      and(
        eq(agencyLead.projectId, client.projectId),
        gte(agencyLead.createdAt, new Date(Date.now() - 60 * 60 * 1000))
      )
    );

  // Spam is kept (status "spam") so a false positive can still be recovered.
  const isSpam =
    Boolean(data.hp) ||
    tooFast(data.t) ||
    (recent?.n ?? 0) >= FORM_HOURLY_LIMIT ||
    looksLikeSpam(`${message ?? ""} ${Object.values(rest).join(" ")}`);
  const referrer = stripUrl(data.referrer);
  const utm: AgencyLeadUtm | null =
    data.utm && Object.values(data.utm).some(Boolean) ? data.utm : null;
  const channel = classifyLead({
    source: "form",
    gclid: data.gclid,
    gbraid: data.gbraid,
    wbraid: data.wbraid,
    utm,
    referrer,
    siteHost: hostOf(origin) ?? hostOf(client.websiteUrl),
  });
  const clickAt = data.clickAt ? new Date(data.clickAt) : null;
  const firstTouch =
    data.firstTouch && Object.values(data.firstTouch).some(Boolean)
      ? {
          referrer: stripUrl(data.firstTouch.referrer) ?? undefined,
          landing: stripUrl(data.firstTouch.landing) ?? undefined,
          at: data.firstTouch.at,
        }
      : null;

  const siteName =
    client.name?.trim() || hostOf(client.websiteUrl) || client.repo || client.origins?.[0] || "your site";
  const emailOwner = async (leadId: number) => {
    const lines: [string, string][] = [
      ...(name ? [["Name", name] as [string, string]] : []),
      ...(email ? [["Email", email] as [string, string]] : []),
      ...(phone ? [["Phone", phone] as [string, string]] : []),
      ...(message ? [["Message", message] as [string, string]] : []),
      ...Object.entries(rest),
      ["Source", CHANNEL_LABELS[channel]],
    ];
    try {
      await sendEmail({
        from: "New Lead <noreply@alisamadii.com>",
        to: client.notifyEmail ?? client.ownerEmail,
        ...(email ? { replyTo: email } : {}),
        subject: `New lead from ${name ?? email ?? phone ?? siteName}`,
        ...(await leadEmail(lines, `${urls.cms}/p/${client.projectId}/inbox?c=lead-${leadId}`, siteName, {
          logoKey: client.logoKey,
        })),
      });
    } catch (error) {
      // The lead is saved; a failed notification must not fail the visitor's submit.
      console.error("Agency lead notification failed", error);
    }
  };

  // The hub bell, for everyone on the project. A repeat form from a known
  // contact notifies again (no dedupe key); a new lead once.
  const notifyMembers = (leadId: number, repeat: boolean) => {
    const params = { who: name ?? email ?? phone ?? "A visitor", message: message ?? null, channel: CHANNEL_LABELS[channel], site: siteName, leadId };
    return notify({ projectId: client.projectId }, notificationTemplates[repeat ? "lead.repeat" : "lead.form"].build(params));
  };

  // One person = one contact: a known phone / email joins that contact's
  // timeline instead of making a second row.
  const existing = isSpam ? null : await matchContact(client.projectId, { phone, email });
  if (existing) {
    await db
      .update(agencyLead)
      .set({
        name: sql`coalesce(${agencyLead.name}, ${name ?? null})`,
        email: sql`coalesce(${agencyLead.email}, ${email ?? null})`,
        phone: sql`coalesce(${agencyLead.phone}, ${phone ?? null})`,
      })
      .where(eq(agencyLead.id, existing.id));
    await addEvent({
      projectId: client.projectId,
      leadId: existing.id,
      type: "form",
      data: {
        formName: data.formName || null,
        page: stripUrl(data.pageUrl),
        fields: Object.keys(rest).length ? rest : null,
        name: name ?? null,
        email: email ?? null,
        phone: phone ?? null,
        message: message ?? null,
        channel,
      },
    });
    after(() => Promise.all([emailOwner(existing.id), notifyMembers(existing.id, true)]));
    return NextResponse.json({ ok: true }, { headers });
  }

  const [lead] = await db
    .insert(agencyLead)
    .values({
      projectId: client.projectId,
      source: "form",
      status: isSpam ? "spam" : "new",
      spamReason: isSpam ? "Blocked by the form checks" : null,
      name: name ?? null,
      email: email ?? null,
      phone: phone ?? null,
      message: message ?? null,
      fields: Object.keys(rest).length ? rest : null,
      formName: data.formName || null,
      pageUrl: stripUrl(data.pageUrl),
      referrer,
      utm,
      gclid: data.gclid || null,
      gbraid: data.gbraid || null,
      wbraid: data.wbraid || null,
      landingPage: stripUrl(data.landingPage),
      firstTouch,
      clickAt: clickAt && !Number.isNaN(clickAt.getTime()) ? clickAt : null,
      // No click id to verify, but utm_id names the campaign directly (the
      // Campaign URL Builder convention), so the campaign filter catches it.
      adClick:
        !data.gclid && !data.gbraid && !data.wbraid && /^\d+$/.test(utm?.id ?? "")
          ? { campaignId: utm!.id, campaignName: utm?.campaign }
          : null,
      channel,
      lastActivityAt: new Date(),
    })
    .returning();

  // After responding: a sales pitch to the business is parked as spam (no
  // email, no Google Ads report); a real lead is reported and emailed.
  if (!isSpam) {
    after(async () => {
      const verdict = await classifyFormSpam({ name, email, phone, message, formName: data.formName, fields: rest });
      if (verdict.spam) {
        await db.update(agencyLead).set({ status: "spam", spamReason: verdict.reason }).where(eq(agencyLead.id, lead!.id));
        return;
      }
      await Promise.all([reportLeadStage(client, lead!, "lead"), emailOwner(lead!.id), notifyMembers(lead!.id, false)]);
    });
  }

  return NextResponse.json({ ok: true }, { headers });
}
