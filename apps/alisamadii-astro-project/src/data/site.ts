import data from "_site.json";

export const site = data.variables;
export const seo = data.seo;
export type PageKey = keyof typeof data.seo.pages;
export type NavKey = (typeof data.variables.nav)[number]["key"] | "";

type NavLink = { href: string; label: string; current: boolean };

/** Header links with the active item marked. Home-page anchors stay bare on the home page. */
export const navLinks = (active: NavKey, page: string): NavLink[] =>
  site.nav.map((item) => ({
    href: page === "home" && item.href.startsWith("/#") ? item.href.slice(1) : item.href,
    label: item.label,
    current: item.key === active,
  }));
