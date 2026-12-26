import type { ComponentType, SVGProps } from "react";

import { B402, Bless, Crosspost } from "@/components/icons/clients";

export type Tile = {
  name: string;
  /** External URL. Omitted → non-clickable tile. */
  href?: string;
  /** Dims the tile and shows a small status dot. */
  status?: "building" | "planned";
  /** Raster icon (full-bleed, e.g. an iOS app icon in /public). */
  img?: string;
  /** Vector logo glyph, centered on `bg`. */
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** Tile background when the icon is a glyph or monogram. */
  bg?: string;
  /** Monogram/glyph color (defaults to the theme foreground). */
  fg?: string;
  /** Monogram text override (e.g. "HCO"); defaults to the name's initial. */
  label?: string;
  /** Icon already has its own shape (macOS app icon): no tile frame. */
  plain?: boolean;
};

// Native apps — built, in progress, or planned. All under the Barnameh studio.
export const apps: Tile[] = [
  // Story — private family photo & video journal. In App Store review (Nov 2026).
  {
    name: "Story",
    href: "https://www.trybarnameh.com/story",
    status: "building",
    img: "/apps/story.png",
  },
  // Dirplay — folder-based music & video player. Live on the App Store.
  {
    name: "Dirplay",
    href: "https://www.trybarnameh.com/dirplay",
    img: "/apps/dirplay.png",
  },
];

// Apps I use every day. Icons extracted from each app's own macOS .icns.
export const tools: Tile[] = [
  {
    name: "Claude",
    href: "https://claude.ai/",
    img: "/tools/claude.png",
    plain: true,
  },
  {
    name: "VS Code",
    href: "https://code.visualstudio.com/",
    img: "/tools/vscode.png",
    plain: true,
  },
  {
    name: "Ghostty",
    href: "https://ghostty.org/",
    img: "/tools/ghostty.png",
    plain: true,
  },
  {
    name: "Dia",
    href: "https://www.diabrowser.com/",
    img: "/tools/dia.png",
    plain: true,
  },
  {
    name: "Chrome",
    href: "https://www.google.com/chrome/",
    img: "/tools/chrome.png",
    plain: true,
  },
  {
    name: "Wispr Flow",
    href: "https://wisprflow.ai/",
    img: "/tools/wispr-flow.png",
    plain: true,
  },
  // Web app, no macOS icon: higgsfield.ai's own icon, framed like the others.
  {
    name: "Higgsfield",
    href: "https://higgsfield.ai/",
    img: "/tools/higgsfield.png",
  },
];

// Companies I've built for. Logo SVGs live in components/icons/clients.tsx.
// Nonprofit websites built through the agency.
export const nonprofits: Tile[] = [
  {
    name: "Hazara Community of Oregon",
    href: "https://www.hazaraoregon.org/",
    label: "HCO",
    bg: "#D6212C", // news red
    fg: "#fff",
  },
  {
    name: "EmpowerHer Initiative",
    href: "https://www.empowerher-initiative.org/",
    label: "EH",
    bg: "#1D4ED8", // news blue
    fg: "#fff",
  },
];

export const clients: Tile[] = [
  { name: "Crosspost", href: "https://www.crosspost.app/", Icon: Crosspost },
  { name: "Bless", href: "https://bless.network/", Icon: Bless },
  { name: "B402", href: "https://www.b402.ai/", Icon: B402 },
];
