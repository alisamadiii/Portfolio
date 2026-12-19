import "server-only";

import { LRUCache } from "lru-cache";
import opentype from "opentype.js";
import { PKPass, PassType } from "passkit-generator";
import sharp from "sharp";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";

import { publicObjectUrl } from "../r2";
import type { LoyaltyLimits } from "./plans";
import { cardImage } from "./card-images";
import { INTER_600_WOFF, INTER_700_WOFF } from "./inter-font";
import {
  COVER_SIZE,
  GIFT_ICON_SVG,
  PHOTO_PASS_COLOR,
  STAMP_ICON_SVG,
  boldTint,
  defaultNearbyText,
  onAccent,
  passColors,
  rewardInSentence,
  stampsLeftText,
  stampsPerRow,
} from "./shared";
import type { LoyaltyProject } from "./settings";
import { API_URL, cardUrl } from "./token";

// Apple Wallet pass (.pkpass) for one member, signed with the agency's
// Pass Type ID certificate. No app: the customer opens the file in Safari and
// Wallet adds it. Wallet calls our pass web service (webServiceURL) to
// register the device and to fetch the newest pass after each push.
// Envs hold base64 of the PEM files (one line), like GITHUB_APP_PRIVATE_KEY.

const fromB64 = (name: string) => {
  const v = process.env[name];
  return v ? Buffer.from(v, "base64").toString("utf8") : null;
};

export const isAppleWalletConfigured = () =>
  Boolean(
    process.env.APPLE_PASS_TYPE_ID &&
      process.env.APPLE_TEAM_ID &&
      process.env.APPLE_PASS_CERT &&
      process.env.APPLE_PASS_KEY &&
      process.env.APPLE_WWDR_CERT
  );

export const applePassTypeId = () => process.env.APPLE_PASS_TYPE_ID ?? "";

export const appleCertificates = () => ({
  wwdr: fromB64("APPLE_WWDR_CERT")!,
  signerCert: fromB64("APPLE_PASS_CERT")!,
  signerKey: fromB64("APPLE_PASS_KEY")!,
  signerKeyPassphrase: process.env.APPLE_PASS_KEY_PASSPHRASE || undefined,
});

export type PassMember = {
  id: string;
  name: string;
  stamps: number;
  rewardsRedeemed: number;
  serial: string;
  appleAuthToken: string;
};

const hexToRgb = (hex: string) => {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

// ─── Strip image (the band under the header), 1125×432 = 375×144 pt @3x ───

type StripDesign = Pick<LoyaltyDesign, "cardStyle" | "stampsRequired" | "stampIcon" | "cardColor" | "accent" | "rewardText">;

const W = COVER_SIZE.width;
const H = COVER_SIZE.height;
const svgDoc = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
const glyph = (inner: string, x: number, y: number, s: number, color: string, opacity = 1) =>
  `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 24 24" opacity="${opacity}">${inner.replaceAll("currentColor", color)}</svg>`;

/** The stamp circles: filled in the stamp color, empty as dashed rings, a gift in the last one while it is empty. */
function stampsSvg(design: StripDesign, stamps: number, ring: string, align: "center" | "left") {
  const n = design.stampsRequired;
  const perRow = stampsPerRow(n);
  const rows = Math.ceil(n / perRow);
  const gap = 27;
  const size = Math.min(126, Math.floor((W - 96 - gap * (perRow - 1)) / perRow), Math.floor((H - 60 - gap * (rows - 1)) / rows));
  const onStamp = onAccent(design.accent);
  const startY = (H - (rows * size + (rows - 1) * gap)) / 2;
  // Rows start at the same left edge (6 = 4 + 2).
  const startX = align === "left" ? 48 : (W - (perRow * size + (perRow - 1) * gap)) / 2;
  let out = "";
  for (let i = 0; i < n; i++) {
    const x = startX + (i % perRow) * (size + gap);
    const y = startY + Math.floor(i / perRow) * (size + gap);
    const r = size / 2;
    if (i < stamps) {
      const s = size * 0.56;
      out += `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${design.accent}"/>` + glyph(STAMP_ICON_SVG[design.stampIcon], x + (size - s) / 2, y + (size - s) / 2, s, onStamp);
    } else {
      out += `<circle cx="${x + r}" cy="${y + r}" r="${r - 3}" fill="none" stroke="${ring}" stroke-opacity="${align === "left" ? 0.75 : 0.4}" stroke-width="4.5" stroke-dasharray="9 9"/>`;
      if (i === n - 1) {
        const s = size * 0.5;
        out += glyph(GIFT_ICON_SVG, x + (size - s) / 2, y + (size - s) / 2, s, ring, 0.8);
      }
    }
  }
  return out;
}

/** Clean: the stamps on the card color. Photo: the darkening gradient + stamps, laid over the cover (transparent without `solid`). */
export function stripSvg(design: StripDesign, stamps: number, solid = true) {
  if (design.cardStyle === "photo" || design.cardStyle === "poster") {
    const shade = `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.62"/><stop offset="1" stop-color="#000" stop-opacity="0.15"/></linearGradient></defs>`;
    return svgDoc(`${shade}${solid ? `<rect width="100%" height="100%" fill="${PHOTO_PASS_COLOR}"/>` : `<rect width="100%" height="100%" fill="url(#g)"/>`}${stampsSvg(design, stamps, "#FFFFFF", "left")}`);
  }
  return svgDoc(`<rect width="100%" height="100%" fill="${design.cardColor}"/>${stampsSvg(design, stamps, onAccent(design.cardColor), "center")}`);
}

// Text is drawn as outlines from the bundled Inter (inter-font.ts), so no image
// depends on the fonts installed on the server.
const fonts = new Map<600 | 700, opentype.Font>();
const inter = (weight: 600 | 700) => {
  let font = fonts.get(weight);
  if (!font) {
    const file = Buffer.from(weight === 700 ? INTER_700_WOFF : INTER_600_WOFF, "base64");
    font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    fonts.set(weight, font);
  }
  return font;
};

/** One line of text as an SVG path: `x` is the left edge (or the center), `y` the baseline; shrunk to fit `maxWidth`. Empty when the font lacks a letter. */
export function textPath(text: string, o: { x: number; y: number; size: number; weight: 600 | 700; color: string; maxWidth?: number; center?: boolean }) {
  const font = inter(o.weight);
  if ([...text].some((ch) => ch !== " " && font.charToGlyphIndex(ch) === 0)) return "";
  const wide = font.getAdvanceWidth(text, o.size);
  const size = o.maxWidth && wide > o.maxWidth ? (o.size * o.maxWidth) / wide : o.size;
  const x = o.center ? o.x - font.getAdvanceWidth(text, size) / 2 : o.x;
  return `<path d="${font.getPath(text, x, o.y, size).toPathData(1)}" fill="${o.color}"/>`;
}

const BOLD = { pad: 48, barY: 264, barH: 24, chip: 108 } as const;

/** Bold: gradient, big "5 / 8", gift chip, progress bar in the stamp color, "3 more for a free coffee". */
export function boldStripSvg(design: StripDesign, stamps: number) {
  const fg = onAccent(design.cardColor);
  const full = stamps >= design.stampsRequired;
  const shown = Math.min(stamps, design.stampsRequired);
  const barW = W - BOLD.pad * 2;
  const fill = Math.round((barW * shown) / design.stampsRequired);
  const chipX = W - BOLD.pad - BOLD.chip;
  const chipY = 66;
  const g = BOLD.chip * 0.5;
  return svgDoc(
    `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="${design.cardColor}"/><stop offset="1" stop-color="${boldTint(design.cardColor)}"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/>` +
      textPath(`${shown} / ${design.stampsRequired}`, { x: BOLD.pad, y: BOLD.barY - 38, size: 156, weight: 700, color: fg, maxWidth: W - BOLD.pad * 3 - BOLD.chip }) +
      `<circle cx="${chipX + BOLD.chip / 2}" cy="${chipY + BOLD.chip / 2}" r="${BOLD.chip / 2}" fill="${full ? design.accent : fg}" fill-opacity="${full ? 1 : 0.14}"/>` +
      glyph(GIFT_ICON_SVG, chipX + (BOLD.chip - g) / 2, chipY + (BOLD.chip - g) / 2, g, full ? onAccent(design.accent) : fg) +
      `<rect x="${BOLD.pad}" y="${BOLD.barY}" width="${barW}" height="${BOLD.barH}" rx="${BOLD.barH / 2}" fill="${fg}" fill-opacity="0.2"/>` +
      (fill > 0 ? `<rect x="${BOLD.pad}" y="${BOLD.barY}" width="${Math.max(fill, BOLD.barH)}" height="${BOLD.barH}" rx="${BOLD.barH / 2}" fill="${design.accent}"/>` : "") +
      textPath(stampsLeftText(stamps, design.stampsRequired, design.rewardText), { x: BOLD.pad, y: BOLD.barY + BOLD.barH + 66, size: 42, weight: 600, color: fg, maxWidth: barW })
  );
}

type Strip = { x1: Buffer; x2: Buffer; x3: Buffer };
const strips = new LRUCache<string, Strip>({ max: 300 });

/** The strip in the three Wallet sizes. Most members share one (only the stamp count differs), so it is cached. */
export async function renderStrip(design: StripDesign & Pick<LoyaltyDesign, "coverKey"> & Partial<Pick<LoyaltyDesign, "posterKey">>, stamps: number): Promise<Strip> {
  const style = design.cardStyle === "poster" ? "photo" : design.cardStyle;
  // Poster without a cover: the storeCard that older iPhones (and any fallback)
  // show still gets the shop's photo, a wide crop of the poster artwork.
  const photoKey = design.coverKey ?? (design.cardStyle === "poster" ? (design.posterKey ?? null) : null);
  const key = [style, stamps, design.stampsRequired, design.cardColor, design.accent, design.stampIcon, style === "photo" ? photoKey : "", style === "bold" ? design.rewardText : ""].join("|");
  const hit = strips.get(key);
  if (hit) return hit;
  let x3: Buffer;
  if (style === "bold") x3 = await sharp(Buffer.from(boldStripSvg(design, stamps))).png().toBuffer();
  else if (style === "photo") {
    const cover = await cardImage(photoKey);
    x3 = cover
      ? await sharp(cover).resize({ ...COVER_SIZE, fit: "cover" }).composite([{ input: Buffer.from(stripSvg(design, stamps, false)) }]).png({ palette: true, quality: 85 }).toBuffer()
      : await sharp(Buffer.from(stripSvg(design, stamps))).png().toBuffer();
  } else x3 = await sharp(Buffer.from(stripSvg(design, stamps))).png().toBuffer();
  const down = (width: number) => sharp(x3).resize({ width }).png(style === "photo" ? { palette: true, quality: 85 } : {}).toBuffer();
  const out = { x1: await down(375), x2: await down(750), x3 };
  strips.set(key, out);
  return out;
}

// Poster artwork: Apple's docs name no image slot for posterGeneric, so the pass
// carries both full-card slots (pass-builder: artwork 358×448 pt, background
// 345×505 pt), cropped from the one stored file. Static per business: cached.
type Poster = { artwork: Buffer; background: Buffer };
const posters = new LRUCache<string, Poster>({ max: 40 });

async function posterImages(posterKey: string | null): Promise<Poster | null> {
  if (!posterKey) return null;
  const hit = posters.get(posterKey);
  if (hit) return hit;
  const src = await cardImage(posterKey);
  if (!src) return null;
  const crop = (width: number, height: number) => sharp(src).resize({ width, height, fit: "cover" }).png({ palette: true, quality: 80 }).toBuffer();
  const out = { artwork: await crop(716, 896), background: await crop(690, 1010) };
  posters.set(posterKey, out);
  return out;
}

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();

/** The business logo file, or null. */
async function logoSource(logoKey: string | null): Promise<Buffer | null> {
  const url = publicObjectUrl(logoKey);
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The logo fitted into the pass logo slot (max 320×100 @2x). */
const logoPng = (src: Buffer) =>
  sharp(src).resize({ width: 320, height: 100, fit: "inside", withoutEnlargement: true }).png().toBuffer().catch(() => null);

/** The notification / lock-screen icon from the logo: square, on white (transparent logos stay readable). */
const logoIcon = (src: Buffer) =>
  sharp(src).resize({ width: 87, height: 87, fit: "contain", background: "#FFFFFF" }).flatten({ background: "#FFFFFF" }).png().toBuffer().catch(() => null);

/** No logo: the first letter on the stamp color (Wallet requires icon.png; it shows in notifications). */
const iconSvg = (letter: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="87" height="87"><rect width="87" height="87" rx="18" fill="${color}"/>${textPath(letter, { x: 43.5, y: 59, size: 44, weight: 700, color: onAccent(color), center: true })}</svg>`;

/**
 * The back of the card, filled from the business details (Settings); empty ones are skipped.
 * "latest": changeMessage "%@" = Wallet shows the new text itself as the
 * notification. Always on the pass (even before the first message), so the
 * first message is a change Wallet notifies about, not a brand-new field.
 */
export function passBackFields(input: {
  businessName: string;
  design: Pick<LoyaltyDesign, "stampsRequired" | "rewardText">;
  member: Pick<PassMember, "id" | "rewardsRedeemed">;
  project: Pick<LoyaltyProject, "slug" | "address" | "hours" | "websiteUrl">;
  reviewUrl: string | null;
  latestMessage?: string | null;
}) {
  const { businessName, design, member, project, reviewUrl, latestMessage } = input;
  const link = (url: string, text: string) => `<a href="${url}">${text}</a>`;
  const online = cardUrl(member.id, project.slug);
  const site = project.websiteUrl?.trim();
  const website = site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`) : null;
  return [
    { key: "latest", label: `News from ${businessName}`, value: latestMessage?.trim() || "Nothing new yet.", changeMessage: "%@" },
    project.address?.trim() ? { key: "address", label: "Address", value: project.address.trim() } : null,
    project.hours?.trim() ? { key: "hours", label: "Hours", value: project.hours.trim() } : null,
    reviewUrl ? { key: "review", label: "Enjoying your visits?", value: reviewUrl, attributedValue: link(reviewUrl, "Leave us a Google review") } : null,
    website ? { key: "website", label: "Website", value: website, attributedValue: link(website, website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")) } : null,
    {
      key: "how",
      label: "How it works",
      value: `Show this card when you visit ${businessName}. Every visit earns a stamp. Collect ${design.stampsRequired} and get ${rewardInSentence(design.rewardText)}.`,
    },
    { key: "card", label: "Your card online", value: online, attributedValue: link(online, "Open my card") },
    { key: "redeemed", label: "Rewards used", value: String(member.rewardsRedeemed) },
  ].filter((f) => f !== null);
}

export async function buildApplePass(input: {
  member: PassMember;
  design: LoyaltyDesign;
  project: LoyaltyProject;
  limits: LoyaltyLimits | null;
  reviewUrl: string | null;
  /** The newest Wallet message (Messages tab). A new value shows as a lock-screen notification. */
  latestMessage?: string | null;
}): Promise<Buffer> {
  const { member, design, project, limits, reviewUrl, latestMessage } = input;
  const businessName = project.name?.trim() || "Loyalty card";
  const cardName = design.cardName.trim() || businessName;
  const letter = (businessName[0] ?? "L").toUpperCase();
  const { bg, fg } = passColors(design);
  const stamps = Math.min(member.stamps, design.stampsRequired);
  const full = member.stamps >= design.stampsRequired;

  const src = await logoSource(design.logoKey ?? project.logoKey);
  const logo = src ? await logoPng(src) : null;
  const strip = await renderStrip(design, stamps);
  const poster = design.cardStyle === "poster" ? await posterImages(design.posterKey) : null;
  // A published Poster design always has artwork, so a miss here is storage
  // trouble: the pass still ships (as the storeCard), but loudly.
  if (design.cardStyle === "poster" && !poster) console.error("[loyalty] poster artwork missing, pass falls back to the store card", { projectId: project.id, posterKey: design.posterKey });
  const icon3x = (src && (await logoIcon(src))) || (await png(iconSvg(letter, design.accent)));

  const buffers: Record<string, Buffer> = {
    "icon.png": await sharp(icon3x).resize({ width: 29 }).png().toBuffer(),
    "icon@2x.png": await sharp(icon3x).resize({ width: 58 }).png().toBuffer(),
    "icon@3x.png": icon3x,
    "strip.png": strip.x1,
    "strip@2x.png": strip.x2,
    "strip@3x.png": strip.x3,
  };
  if (poster) {
    buffers["artwork@2x.png"] = poster.artwork;
    buffers["background@2x.png"] = poster.background;
  }
  if (logo) {
    buffers["logo@2x.png"] = logo;
    buffers["logo.png"] = await sharp(logo).resize({ width: Math.max(1, Math.round((await sharp(logo).metadata()).width! / 2)) }).png().toBuffer();
  }

  const pass = new PKPass(buffers, appleCertificates(), {
    formatVersion: 1,
    passTypeIdentifier: applePassTypeId(),
    teamIdentifier: process.env.APPLE_TEAM_ID!,
    organizationName: businessName,
    description: `${cardName} loyalty card`,
    serialNumber: member.serial,
    // Wallet only talks to HTTPS web services; a local http build gets a static pass (no live updates).
    ...(API_URL.startsWith("https://") ? { authenticationToken: member.appleAuthToken, webServiceURL: `${API_URL}/api/wallet/apple` } : {}),
    backgroundColor: hexToRgb(bg),
    foregroundColor: hexToRgb(fg),
    labelColor: hexToRgb(fg),
    ...(logo ? {} : { logoText: cardName }),
    sharingProhibited: true,
  });
  const count = { key: "stamps", label: "STAMPS", changeMessage: "You have %@ stamps" };
  const reward = {
    key: "reward",
    label: full ? "REWARD READY" : "REWARD",
    value: design.rewardText,
    changeMessage: full ? "Your reward is ready: %@" : undefined,
  };
  const firstName = member.name.trim().split(/\s+/)[0] || member.name;
  const back = passBackFields({ businessName, design, member, project, reviewUrl, latestMessage });

  // Poster (iOS 27+): the artwork fills the card, no stamp circles. The same
  // pass also carries the storeCard below, which older iPhones show.
  if (poster) {
    const art = new PassType("posterGeneric");
    art.headerFields.push({ ...count, value: `${stamps} / ${design.stampsRequired}` });
    art.primaryFields.push({ key: "member", label: "MEMBER", value: firstName }, reward);
    art.footerFields.push({ key: "left", value: stampsLeftText(member.stamps, design.stampsRequired, design.rewardText) });
    art.backFields.push(...back);
    pass.types.push(art);
  }
  const card = new PassType("storeCard");
  card.headerFields.push({ ...count, value: `${stamps}/${design.stampsRequired}` });
  card.secondaryFields.push(reward, { key: "member", label: "MEMBER", value: firstName, textAlignment: "PKTextAlignmentRight" });
  card.backFields.push(...back);
  pass.types.push(card);

  pass.setBarcodes({ message: member.serial, format: "PKBarcodeFormatQR", messageEncoding: "iso-8859-1", altText: member.serial });

  // Lock-screen suggestion near the shop: only on plans with geo, and only
  // where the client put a pin. The phone does the matching, we track nothing.
  if (limits?.geo && design.locations.length) {
    const text = design.nearbyText.trim() || defaultNearbyText(project.name);
    pass.setLocations(
      ...design.locations.slice(0, Math.min(limits.locations, 10)).map((l) => ({ latitude: l.lat, longitude: l.lng, relevantText: text }))
    );
  }

  return pass.getAsBuffer();
}
