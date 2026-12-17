"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import type { NavItem } from "@/lib/apps";

import type { LockedConfig } from "./locked-feature";

// Copy per locked page (SPEC-locked-pages), kept to what the hub really does:
// no SMS, no texts, scans and checks the way each page runs them. Previews
// are sample data only: nothing here reads the project.

export const LOCKED_CONFIGS: Record<string, LockedConfig> = {
  inbox: {
    headline: "Never miss a customer again",
    benefits: [
      "Form leads and website chats in one place",
      "One contact per person, with who needs a reply",
      "Move each one from New to Won",
    ],
    preview: <InboxSample />,
  },
  "site-monitor": {
    headline: "Know the moment your site goes down",
    benefits: ["Your website checked around the clock", "Problems and slow pages found for you", "A history of every outage"],
    preview: <MonitorSample />,
  },
  analytics: {
    headline: "See how people find and use your website",
    benefits: ["Visitors and sessions every day", "Your most-viewed pages", "What changed on your site, next to the numbers"],
    preview: <AnalyticsSample />,
  },
};

/** Pages without their own copy: the nav item's description as the headline. */
export const genericConfig = (item: NavItem): LockedConfig => ({
  headline: item.description ?? `${item.label} comes with a monthly plan`,
  benefits: ["Set up by our team", "Works with your website from day one", "Cancel anytime"],
  preview: <GenericSample />,
});

// ─── Sample previews ────────────────────────────────────────────

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto flex h-full w-full max-w-[1100px] flex-col gap-4", className)}>{children}</div>;
}

function Bar({ w, className }: { w: string; className?: string }) {
  return <span className={cn("block h-2.5 rounded-full bg-tile", className)} style={{ width: w }} />;
}

function InboxSample() {
  const people = ["Maria Lopez", "James Carter", "Priya Shah", "Tom Becker", "Lena Novak", "Chris Doyle", "Ava Moreno"];
  return (
    <Frame className="flex-row">
      <div className="w-[320px] shrink-0 rounded-card border border-line bg-surface">
        {people.map((p, i) => (
          <div key={p} className="flex items-center gap-3 border-b border-divider px-4 py-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-tile text-xs font-semibold">{p[0]}</span>
            <span className="flex flex-1 flex-col gap-1.5">
              <span className="text-sm font-medium">{p}</span>
              <Bar w={`${60 + ((i * 13) % 35)}%`} />
            </span>
            {i < 2 && <span className="size-2 rounded-full bg-coral" />}
          </div>
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-3 rounded-card border border-line bg-surface p-5">
        <span className="text-base font-semibold">Maria Lopez</span>
        <div className="max-w-[60%] rounded-card bg-subtle p-3 text-sm">Hi! Do you have time for a quote this week?</div>
        <div className="ml-auto max-w-[60%] rounded-card bg-coral-soft p-3 text-sm">Yes, Thursday at 10 works. What&apos;s the address?</div>
        <div className="max-w-[60%] rounded-card bg-subtle p-3 text-sm">12 Oak St. Thank you!</div>
      </div>
    </Frame>
  );
}

function MonitorSample() {
  return (
    <Frame>
      <div className="flex gap-3">
        {["Up · 99.98%", "Avg response 412 ms", "2 problems found"].map((k) => (
          <div key={k} className="flex-1 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold">
            {k}
          </div>
        ))}
      </div>
      <div className="flex gap-[3px] rounded-card border border-line bg-surface p-4">
        {Array.from({ length: 60 }, (_, i) => (
          <span key={i} className={cn("h-8 flex-1 rounded-[2px]", i === 41 ? "bg-danger" : "bg-success")} />
        ))}
      </div>
      <div className="flex-1 rounded-card border border-line bg-surface">
        {["Home page", "Contact form", "Services", "Book now", "About"].map((p) => (
          <div key={p} className="flex h-12 items-center gap-3 border-b border-divider px-5 text-sm">
            <span className="size-2 rounded-full bg-success" />
            <span className="flex-1">{p}</span>
            <Bar w="80px" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

const BARS = [32, 41, 38, 52, 47, 60, 58, 66, 61, 72, 69, 80, 76, 88];

function AnalyticsSample() {
  return (
    <Frame>
      <div className="flex gap-3">
        {["Visitors 1,284", "Sessions 1,902", "Top page /services"].map((k) => (
          <div key={k} className="flex-1 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold">
            {k}
          </div>
        ))}
      </div>
      <div className="flex flex-1 items-end gap-3 rounded-card border border-line bg-surface p-6">
        {BARS.map((h, i) => (
          <span key={i} className="flex-1 rounded-t-[4px] bg-coral/70" style={{ height: `${h}%` }} />
        ))}
      </div>
    </Frame>
  );
}

function GenericSample() {
  return (
    <Frame>
      <Bar w="240px" className="h-6" />
      <div className="grid flex-1 grid-cols-3 gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
            <Bar w="50%" />
            <Bar w="80%" />
            <Bar w="65%" />
          </div>
        ))}
      </div>
    </Frame>
  );
}
