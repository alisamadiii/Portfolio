"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

import { DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@workspace/ui/components/dropdown-menu";

import { Card } from "@/components/ds/ui/card";
import { SegmentedTabs } from "@/components/ds/ui/tabs";

// Light / Dark / System, saved per browser (next-themes), not on the account.

const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

/** The saved choice. "system" until the browser has read it, so the server and first render agree. */
function useThemeChoice() {
  const { theme, setTheme } = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return { value: ready && theme ? theme : "system", setTheme };
}

/** Theme rows for the account menu; the menu stays open so the change is visible. */
export function ThemeMenuItems() {
  const { value, setTheme } = useThemeChoice();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={value} onValueChange={(v) => setTheme(String(v))}>
        {THEMES.map((t) => (
          <DropdownMenuRadioItem key={t.id} value={t.id} closeOnClick={false}>
            {t.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** The Appearance card on /account. */
export function AppearanceSettings() {
  const { value, setTheme } = useThemeChoice();
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="flex min-w-[200px] flex-1 flex-col gap-1">
        <span className="text-sm font-medium text-ink">Theme</span>
        <span className="text-[13px] text-dim">System follows your device. Saved on this browser only.</span>
      </div>
      <SegmentedTabs label="Theme" items={THEMES} value={value} onChange={setTheme} />
    </Card>
  );
}
