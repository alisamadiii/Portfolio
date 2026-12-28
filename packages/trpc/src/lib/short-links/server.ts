import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";

import { db } from "@workspace/drizzle/index";
import { shortLink, shortLinkClick } from "@workspace/drizzle/schema";

import {
  deviceOf,
  isBotRequest,
  isConfirmableTarget,
  shortLinkUrl,
  withOpenParam,
  withUtm,
  type Device,
} from "./shared";

// Server half of the short links: the public resolver (api
// /api/links/resolve/<slug>, called by the agency site's [slug].astro), the
// open confirm (api /api/links/open) and the Discord ping for links with
// "Notify me" on.
//
// A redirect is never an open: link previews (iMessage, WhatsApp, mail
// scanners) follow it too, some with a browser user agent. Every hit is logged
// as is_bot = true; the target page's script (agency site Layout, ?sl=<click id>)
// runs only when a browser shows it and confirms the open, which counts it and
// notifies.

/** One Discord message per link per 30 min, so a client clicking around doesn't spam the channel. */
const NOTIFY_EVERY_MS = 30 * 60 * 1000;

/** The target page confirms within seconds; an older click id is ignored. */
const CONFIRM_WITHIN_MS = 10 * 60 * 1000;

export type ShortLinkRequest = {
  ua: string | null;
  method: string;
  referrer: string | null;
  country: string | null;
};

type Link = typeof shortLink.$inferSelect;

/** The target url (with utm_*, and ?sl=<click id> when its page can confirm the open) for a live slug, or null. Logs the hit as unconfirmed; it never counts or notifies. */
export async function resolveShortLink(slug: string, req: ShortLinkRequest): Promise<string | null> {
  const [link] = await db
    .select()
    .from(shortLink)
    .where(and(eq(shortLink.slug, slug), isNull(shortLink.archivedAt)))
    .limit(1);
  if (!link) return null;

  const country = req.country && /^[A-Z]{2}$/.test(req.country) && req.country !== "XX" ? req.country : null;

  const [click] = await db
    .insert(shortLinkClick)
    .values({
      linkId: link.id,
      referrer: req.referrer?.slice(0, 500) || null,
      device: deviceOf(req.ua),
      country,
      isBot: true,
    })
    .returning({ id: shortLinkClick.id });

  const target = withUtm(link.url, link);
  if (isBotRequest(req.ua, req.method) || !isConfirmableTarget(target)) return target;
  return withOpenParam(target, click!.id);
}

/** The target page ran in a browser: mark the hit human (once), count it, ping Discord. Never throws. */
export async function confirmShortLinkOpen(clickId: string): Promise<void> {
  const [click] = await db
    .update(shortLinkClick)
    .set({ isBot: false })
    .where(
      and(
        eq(shortLinkClick.id, clickId),
        eq(shortLinkClick.isBot, true),
        gt(shortLinkClick.at, new Date(Date.now() - CONFIRM_WITHIN_MS))
      )
    )
    .returning({ linkId: shortLinkClick.linkId, device: shortLinkClick.device, country: shortLinkClick.country });
  if (!click) return;

  const [link] = await db
    .update(shortLink)
    .set({ clicks: sql`${shortLink.clicks} + 1`, lastOpenedAt: new Date() })
    .where(eq(shortLink.id, click.linkId))
    .returning();
  if (link?.notify) {
    await notifyOpen(link, { opens: link.clicks, device: (click.device as Device | null) ?? null, country: click.country });
  }
}

/** Claims the 30-min slot atomically, then posts to Discord. Never throws. */
async function notifyOpen(link: Link, open: { opens: number; device: Device | null; country: string | null }) {
  const webhook = process.env.SHORT_LINK_DISCORD_WEBHOOK;
  if (!webhook) return;
  try {
    const since = new Date(Date.now() - NOTIFY_EVERY_MS);
    const [claimed] = await db
      .update(shortLink)
      .set({ lastNotifiedAt: new Date() })
      .where(and(eq(shortLink.id, link.id), or(isNull(shortLink.lastNotifiedAt), lt(shortLink.lastNotifiedAt, since))))
      .returning({ id: shortLink.id });
    if (!claimed) return;

    const who = link.recipient?.trim() || link.title?.trim() || link.slug;
    let host = link.url;
    try {
      host = new URL(link.url).host;
    } catch {}
    const where = [open.device, open.country].filter(Boolean).join(" · ");

    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Short links",
        embeds: [
          {
            title: `${who} opened your link`,
            url: link.url,
            color: 0xfc8464,
            description: `${shortLinkUrl(link.slug).replace("https://", "")} → ${host}`,
            fields: [
              { name: "Opens", value: String(open.opens), inline: true },
              ...(where ? [{ name: "Device", value: where, inline: true }] : []),
              ...(link.title && link.title !== who ? [{ name: "Link", value: link.title, inline: true }] : []),
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error(`[short-links] discord ${res.status}`);
  } catch (err) {
    console.error("[short-links] discord failed", err);
  }
}
