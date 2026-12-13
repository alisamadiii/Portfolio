import type { LoyaltyDesign } from "@workspace/drizzle/schema";

// Pure helpers shared by the server, the hub tabs and the public pages. No
// server imports.

export const DEFAULT_LOYALTY_DESIGN: LoyaltyDesign = {
  cardName: "",
  stampsRequired: 8,
  rewardText: "A free coffee",
  stampIcon: "check",
  cardColor: "#221F1C",
  cardStyle: "clean",
  coverKey: null,
  posterKey: null,
  locations: [],
  nearbyText: "",
  accent: "#FC8464",
  theme: "auto",
  logoKey: null,
  heading: "",
  subheading: "",
  buttonLabel: "Get my card",
  showPhone: false,
  showBirthday: false,
};

export const LOYALTY_DESIGN_KEYS = Object.keys(DEFAULT_LOYALTY_DESIGN) as (keyof LoyaltyDesign)[];

export const MIN_STAMPS = 3;
export const MAX_STAMPS = 20;
/** The Design tab's "Stamps to fill" choices. */
export const STAMP_CHOICES = [6, 8, 10, 12] as const;

/** Card images after the server crop. Cover = the strip at 3x; poster = the full card at 3x. */
export const COVER_SIZE = { width: 1125, height: 432 } as const;
export const POSTER_SIZE = { width: 1035, height: 1515 } as const;
/** Narrower photos look soft in Wallet: refused. */
export const CARD_IMAGE_MIN_WIDTH = 750;
export const CARD_IMAGE_MAX_BYTES = 10_000_000;

/** Stamps per row on every card (pass, hub, web): 4 up to 8 (6 = 4+2), 5 for 10, 6 for 12. */
export const stampsPerRow = (n: number) => (n <= 4 ? n : n <= 8 ? 4 : Math.ceil(n / 2));

/** A lock-screen message is short: Wallet cuts long ones. */
export const MESSAGE_MAX = 120;
export const NEARBY_MAX = 80;

/** The heading on the form when the client left it empty. */
export const defaultHeading = (businessName: string | null) =>
  businessName ? `Join the ${businessName} rewards` : "Join our rewards";

/** The reward mid-sentence: "A free coffee" reads "get a free coffee" (a leading capital before a lowercase letter or space drops). */
export const rewardInSentence = (reward: string) => {
  const r = reward.trim() || "a reward";
  return /^[A-Z](?:[a-z]|\s)/.test(r) ? r[0]!.toLowerCase() + r.slice(1) : r;
};

/** Where the card goes: Apple Wallet only until Google Wallet is set up (GOOGLE_WALLET_*). */
export const walletLine = (googleWallet: boolean) =>
  googleWallet ? "Your card lives in Apple or Google Wallet." : "Add your card to Apple Wallet, or keep it on your phone.";

export const defaultSubheading = (d: Pick<LoyaltyDesign, "stampsRequired" | "rewardText">, googleWallet = false) =>
  `Collect ${d.stampsRequired} stamps and get ${rewardInSentence(d.rewardText)}. ${walletLine(googleWallet)}`;

/** The lock-screen line near the shop when the client left it empty. */
export const defaultNearbyText = (businessName: string | null) =>
  businessName ? `${businessName} is nearby. Show your card for a stamp.` : "We're nearby. Show your card for a stamp.";

/** Ink #221F1C or white on a color, whichever reads better (same rule as the reviews widget). */
export const onAccent = (hex: string): "#221F1C" | "#FFFFFF" => {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  const lum = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((x) => x / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  const l = 0.2126 * lum[0]! + 0.7152 * lum[1]! + 0.0722 * lum[2]!;
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const ink = 0.0137;
  return contrast(l, ink) >= contrast(l, 1) ? "#221F1C" : "#FFFFFF";
};

const rgbOf = (hex: string) => {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};

/** The pass behind a photo (Photo and Poster styles): always dark, text white. */
export const PHOTO_PASS_COLOR = "#141414";

/** Background and text color of the whole card for a style. */
export const passColors = (d: Pick<LoyaltyDesign, "cardStyle" | "cardColor">): { bg: string; fg: "#221F1C" | "#FFFFFF" } =>
  d.cardStyle === "photo" || d.cardStyle === "poster" ? { bg: PHOTO_PASS_COLOR, fg: "#FFFFFF" } : { bg: d.cardColor, fg: onAccent(d.cardColor) };

/** The card color mixed 25% toward white: the far end of the Bold style's gradient. */
export const boldTint = (hex: string) =>
  `#${rgbOf(hex)
    .map((c) => Math.round(c + (255 - c) * 0.25).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();

/** The progress line: "3 more for a free coffee", or the reward itself once the card is full. */
export const stampsLeftText = (stamps: number, required: number, reward: string) => {
  const left = required - stamps;
  return left > 0 ? `${left} more for ${rewardInSentence(reward)}` : `Reward ready: ${rewardInSentence(reward)}`;
};

/** The gift in the last empty circle (the reward is on the card). 24×24, `currentColor`. */
export const GIFT_ICON_SVG =
  '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M3 7h18v3H3zM12 7v13M12 7c-1.2-3-5-3.2-5-1 0 1.2 2.5 1 5 1zm0 0c1.2-3 5-3.2 5-1 0 1.2-2.5 1-5 1z"/></g>';

/**
 * Stamp icons as inner SVG markup in a 24×24 box, drawn in `currentColor`.
 * Used by the pass strip image, the hub previews and the web card; the embed
 * script keeps its own copy (no build).
 */
export const STAMP_ICON_SVG: Record<LoyaltyDesign["stampIcon"], string> = {
  star: '<path fill="currentColor" d="M12 2.5l2.9 5.9 6.6 1-4.8 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.5 9.4l6.6-1z"/>',
  heart: '<path fill="currentColor" d="M12 20.5s-8-4.9-8-10.6C4 7 6.1 5 8.6 5c1.5 0 2.7.8 3.4 1.9C12.7 5.8 13.9 5 15.4 5 17.9 5 20 7 20 9.9c0 5.7-8 10.6-8 10.6z"/>',
  coffee:
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v2M12 3v2"/></g>',
  scissors:
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.2 8.2L20 20M8.2 15.8L20 4"/></g>',
  check: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>',
  wrench:
    '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.5 17.2a1.8 1.8 0 0 0 2.5 2.5l5.8-5.8a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.3-.4-.4-2.3z"/>',
  paw: '<g fill="currentColor"><ellipse cx="12" cy="16.5" rx="5" ry="4"/><circle cx="5.5" cy="10.5" r="2.2"/><circle cx="18.5" cy="10.5" r="2.2"/><circle cx="9" cy="6" r="2.2"/><circle cx="15" cy="6" r="2.2"/></g>',
};

/** Public form config (embed + hosted page). Never member data, never tokens. */
export type LoyaltyFormConfig = {
  enabled: boolean;
  /** The member cap is reached: the form shows "Ask staff". */
  full: boolean;
  businessName: string;
  logoUrl: string | null;
  accent: string;
  theme: LoyaltyDesign["theme"];
  heading: string;
  subheading: string;
  buttonLabel: string;
  showPhone: boolean;
  showBirthday: boolean;
  /** Google Wallet is set up; otherwise the copy says Apple Wallet only. */
  googleWallet: boolean;
  /** "Leave us a Google review" after the card is in Wallet; null without a review link. */
  reviewUrl: string | null;
  card: {
    name: string;
    color: string;
    stampsRequired: number;
    rewardText: string;
    stampIcon: LoyaltyDesign["stampIcon"];
    style: LoyaltyDesign["cardStyle"];
    coverUrl: string | null;
    posterUrl: string | null;
  };
};
