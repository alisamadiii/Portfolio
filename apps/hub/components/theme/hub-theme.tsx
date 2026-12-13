"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ThemeProvider } from "next-themes";

import { Toaster } from "@workspace/ui/components/sonner";

// The hub's light / dark theme. Mounted by the hub's own route trees only
// ((main), (auth), create, onboarding, agency), never by the public loyalty
// pages: those keep their own iOS look and must not get the .dark class.
// The choice (Light / Dark / System) is saved per browser by next-themes.

let mounted = 0;

/** next-themes leaves its class on <html>; drop it when the last hub tree unmounts. */
function ThemeCleanup() {
  useEffect(() => {
    mounted++;
    return () => {
      mounted--;
      if (mounted > 0) return;
      const root = document.documentElement;
      root.classList.remove("light", "dark");
      root.style.colorScheme = "";
    };
  }, []);
  return null;
}

export function HubTheme({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ThemeCleanup />
      {children}
    </ThemeProvider>
  );
}

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

/** The root toaster sits outside HubTheme, so it reads the class instead: light wherever the hub theme is not mounted. */
export function HubToaster() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return <Toaster theme={dark ? "dark" : "light"} />;
}
