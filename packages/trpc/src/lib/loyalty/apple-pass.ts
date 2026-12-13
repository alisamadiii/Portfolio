import "server-only";

import { PKPass } from "passkit-generator";
import sharp from "sharp";

import type { LoyaltyDesign } from "@workspace/drizzle/schema";

import { publicObjectUrl } from "../r2";
import type { LoyaltyLimits } from "./plans";
import { STAMP_ICON_SVG, defaultNearbyText, onAccent, rewardInSentence, stampsPerRow } from "./shared";
import type { LoyaltyProject } from "./settings";
import { API_URL, cardUrl } from "./token";

// Apple Wallet storeCard (.pkpass) for one member, signed with the agency's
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

/** The stamp grid under the header: filled stamps in the accent, empty ones as rings. @2x size. */
export function stripSvg(design: Pick<LoyaltyDesign, "stampsRequired" | "stampIcon" | "cardColor" | "accent">, stamps: number) {
  const W = 750;
  const H = 246;
  const n = design.stampsRequired;
  const perRow = stampsPerRow(n);
  const rows = Math.ceil(n / perRow);
  const gap = 18;
  const size = Math.min(84, Math.floor((W - 60 - gap * (perRow - 1)) / perRow), Math.floor((H - 40 - gap * (rows - 1)) / rows));
  const fg = onAccent(design.cardColor);
  const onStamp = onAccent(design.accent);
  const startY = (H - (rows * size + (rows - 1) * gap)) / 2;
  // Rows start at the same left edge (6 = 4 + 2), the grid is centered.
  const startX = (W - (perRow * size + (perRow - 1) * gap)) / 2;
  let out = "";
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow);
    const x = startX + (i % perRow) * (size + gap);
    const y = startY + row * (size + gap);
    const r = size / 2;
    if (i < stamps) {
      out += `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${design.accent}"/>`;
      const s = size * 0.56;
      out += `<svg x="${x + (size - s) / 2}" y="${y + (size - s) / 2}" width="${s}" height="${s}" viewBox="0 0 24 24" color="${onStamp}" style="color:${onStamp}">${STAMP_ICON_SVG[design.stampIcon].replaceAll("currentColor", onStamp)}</svg>`;
    } else {
      out += `<circle cx="${x + r}" cy="${y + r}" r="${r - 2}" fill="none" stroke="${fg}" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="6 6"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${design.cardColor}"/>${out}</svg>`;
}

const png = (svg: string, width?: number) => {
  const img = sharp(Buffer.from(svg));
  return (width ? img.resize({ width }) : img).png().toBuffer();
};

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
  `<svg xmlns="http://www.w3.org/2000/svg" width="87" height="87"><rect width="87" height="87" rx="18" fill="${color}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="44" fill="${onAccent(color)}">${letter}</text></svg>`;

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
  const fg = onAccent(design.cardColor);
  const stamps = Math.min(member.stamps, design.stampsRequired);
  const full = member.stamps >= design.stampsRequired;

  const src = await logoSource(design.logoKey ?? project.logoKey);
  const logo = src ? await logoPng(src) : null;
  const strip2x = await png(stripSvg(design, stamps));
  const strip1x = await sharp(strip2x).resize({ width: 375 }).png().toBuffer();
  const icon3x = (src && (await logoIcon(src))) || (await png(iconSvg(letter, design.accent)));

  const buffers: Record<string, Buffer> = {
    "icon.png": await sharp(icon3x).resize({ width: 29 }).png().toBuffer(),
    "icon@2x.png": await sharp(icon3x).resize({ width: 58 }).png().toBuffer(),
    "icon@3x.png": icon3x,
    "strip.png": strip1x,
    "strip@2x.png": strip2x,
  };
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
    backgroundColor: hexToRgb(design.cardColor),
    foregroundColor: hexToRgb(fg),
    labelColor: hexToRgb(fg),
    ...(logo ? {} : { logoText: cardName }),
    sharingProhibited: true,
  });
  pass.type = "storeCard";

  pass.headerFields.push({
    key: "stamps",
    label: "STAMPS",
    value: `${stamps}/${design.stampsRequired}`,
    changeMessage: "You have %@ stamps",
  });
  pass.secondaryFields.push(
    {
      key: "reward",
      label: full ? "REWARD READY" : "REWARD",
      value: design.rewardText,
      changeMessage: full ? "Your reward is ready: %@" : undefined,
    },
    { key: "member", label: "MEMBER", value: member.name.trim().split(/\s+/)[0] || member.name, textAlignment: "PKTextAlignmentRight" }
  );
  // changeMessage "%@" = Wallet shows the new text itself as the notification.
  // Always on the pass (even before the first message), so the first message
  // is a change Wallet notifies about rather than a brand-new field.
  pass.backFields.push({ key: "latest", label: `News from ${businessName}`, value: latestMessage?.trim() || "Nothing new yet.", changeMessage: "%@" });
  pass.backFields.push(
    {
      key: "how",
      label: "How it works",
      value: `Show this card when you visit ${businessName}. Every visit earns a stamp. Collect ${design.stampsRequired} and get ${rewardInSentence(design.rewardText)}.`,
    },
    { key: "redeemed", label: "Rewards used", value: String(member.rewardsRedeemed) },
    { key: "card", label: "Your card online", value: cardUrl(member.id, project.slug), attributedValue: `<a href="${cardUrl(member.id, project.slug)}">Open my card</a>` }
  );
  if (reviewUrl) {
    pass.backFields.push({
      key: "review",
      label: "Enjoying your visits?",
      value: reviewUrl,
      attributedValue: `<a href="${reviewUrl}">Leave us a Google review</a>`,
    });
  }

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
