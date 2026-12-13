import s from "./ios.module.css";

// The theme of a public Loyalty page (sign-up, card, scanner). No "use client":
// server pages use it too, to paint the page before any script runs.

export type IosTheme = "light" | "dark" | "auto";

/** The class for the page's <main>: sets the --ios-* tokens and the document background. */
export const iosTheme = (theme: IosTheme) => (theme === "dark" ? s.dark : theme === "light" ? s.light : s.auto);

const BAR = { light: "#F2F2F7", dark: "#000000" };

/** `themeColor` for a page's viewport: the browser bar in the page's own color. */
export const iosThemeColor = (theme: IosTheme) =>
  theme === "auto"
    ? [
        { media: "(prefers-color-scheme: light)", color: BAR.light },
        { media: "(prefers-color-scheme: dark)", color: BAR.dark },
      ]
    : BAR[theme];
