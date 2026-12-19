import { BookOpen, Code2, Palette, SlidersHorizontal, Sparkles, type LucideIcon } from "lucide-react";

// The AI chat settings pages under /inbox/setup/<section>. Plain module (no
// "use client"): the server page needs the ids as a value, and the overview
// rows, the sub-page titles and the Setup nav all read the same list.

export const SETUP_SECTION_LIST = [
  { id: "knowledge", label: "Knowledge", description: "Business details, website pages, products, Q&A", icon: BookOpen },
  { id: "skills", label: "Skills", description: "Booking link, products, leads, hand off to you", icon: Sparkles },
  { id: "design", label: "Design", description: "Color, launcher, welcome message", icon: Palette },
  { id: "install", label: "Install", description: "The website code", icon: Code2 },
] as const satisfies readonly { id: string; label: string; description: string; icon: LucideIcon }[];

export const SETUP_SECTIONS = SETUP_SECTION_LIST.map((s) => s.id) as readonly SetupSectionId[];
export type SetupSectionId = (typeof SETUP_SECTION_LIST)[number]["id"];

export const SETUP_OVERVIEW = { id: "overview", label: "Overview", path: "inbox/setup", icon: SlidersHorizontal } as const;

/** Nav entries for the Setup sub-pages: Overview first, then every section. */
export const SETUP_NAV = [
  SETUP_OVERVIEW,
  ...SETUP_SECTION_LIST.map((s) => ({ id: s.id, label: s.label, path: `inbox/setup/${s.id}`, icon: s.icon })),
] as const;

/**
 * Which Setup nav entry a pathname belongs to. Overview only on the exact
 * path; a section also on anything under it (`?skill=`, `#forms` and deeper
 * paths keep the section highlighted).
 */
export const setupNavActive = (pathname: string): (typeof SETUP_NAV)[number]["id"] => {
  const path = pathname.split(/[?#]/)[0]!.replace(/\/$/, "");
  const section = SETUP_SECTION_LIST.find((s) => path === `/inbox/setup/${s.id}` || path.startsWith(`/inbox/setup/${s.id}/`));
  return section?.id ?? "overview";
};
