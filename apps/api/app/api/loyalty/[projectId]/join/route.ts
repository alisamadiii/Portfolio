import { z } from "zod";

import { capture } from "@workspace/posthog/server";
import { joinLoyalty } from "@workspace/trpc/lib/loyalty/members";
import { applePassUrl, cardUrl, readMemberToken } from "@workspace/trpc/lib/loyalty/token";

import { clientIp, isRateLimited } from "@/lib/agency-public";
import { loyaltyJson, loyaltyOptions, resolveLoyaltySite } from "@/lib/loyalty-public";

// POST: a customer joins. Saves the member under the project, links (or
// creates) their Inbox contact and returns the card link. An email already on
// the card gets "exists": the widget then offers the emailed code instead, so
// nobody can open someone else's card by typing their email. Sends no email.

export const OPTIONS = loyaltyOptions;

const bodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal("")),
  pageUrl: z.string().max(2000).optional().nullable(),
  // ?s= from the owner app's Join QR (hosted page only).
  session: z.string().uuid().optional().nullable(),
  // Honeypot: real visitors never fill it in.
  hp: z.string().max(200).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const site = await resolveLoyaltySite(req, (await params).projectId);
  if (site instanceof Response) return site;
  if (await isRateLimited(`loyalty-join:${site.projectId}:${clientIp(req)}`, 10)) {
    return loyaltyJson(req, { error: "Too many tries. Wait a few minutes." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return loyaltyJson(req, { error: "Check your name and email." }, { status: 400 });
  if (parsed.data.hp) return loyaltyJson(req, { status: "off" });

  const result = await joinLoyalty(site.projectId, {
    ...parsed.data,
    birthday: parsed.data.birthday || null,
    session: site.viaHub ? parsed.data.session : null,
    source: site.viaHub ? "signup_page" : "website_form",
  });
  if (result.status !== "joined") return loyaltyJson(req, { status: result.status });

  capture({
    distinctId: `loyalty:${site.projectId}`,
    anonymous: true,
    event: "loyalty_member_joined",
    properties: { project_id: site.projectId, via: site.viaHub ? "page" : "embed" },
  });
  const memberId = readMemberToken(result.token)!.memberId;
  // token = what the form polls wallet-status with after "Add to Apple Wallet".
  return loyaltyJson(req, {
    status: "joined",
    name: parsed.data.name,
    cardUrl: cardUrl(memberId, site.project.slug),
    passUrl: applePassUrl(memberId),
    token: result.token,
  });
}
