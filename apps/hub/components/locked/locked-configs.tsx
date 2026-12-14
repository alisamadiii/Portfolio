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
  seo: {
    headline: "See where you show up on Google Maps, block by block",
    benefits: [
      "A map around your business colored by your rank",
      "Track the searches your customers use",
      "Spot the neighborhoods where competitors win",
    ],
    preview: <RankMapSample />,
    alsoIn: "Ranking, the step-by-step Local SEO checklist",
  },
  ranking: {
    headline: "Every step that moves you up on Google, tracked for you",
    benefits: [
      "29 Local SEO steps, done and checked by our team",
      "13 of them checked straight from your Google profile",
      "Your listings compared to your details, site by site",
    ],
    preview: <ChecklistSample />,
    alsoIn: "Local Rank, the map of where you show up",
  },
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

const RANKS = [
  3, 2, 4, 6, 9, 12, 16, 2, 1, 1, 3, 5, 8, 14, 3, 1, 1, 2, 4, 7, 11, 4, 2, 1, 1, 3, 6, 10, 6, 3, 2, 2, 4, 8, 13, 9, 5, 4, 3, 6, 11, 18,
  14, 9, 7, 6, 9, 15, 20,
];

/** 7 × 7 grid of rank dots popping in one by one. Dots are brand-neutral status colors. */
function RankMapSample() {
  return (
    <Frame>
      <div className="flex gap-3">
        {["Average rank 4.2", "Top 3 in 41%", "Found in 49 of 49"].map((k) => (
          <div key={k} className="flex-1 rounded-card border border-line bg-surface px-4 py-3 text-sm font-semibold">
            {k}
          </div>
        ))}
      </div>
      <div className="hub-light relative flex-1 overflow-hidden rounded-card border border-line bg-[repeating-linear-gradient(0deg,var(--color-divider)_0_1px,transparent_1px_48px),repeating-linear-gradient(90deg,var(--color-divider)_0_1px,transparent_1px_48px)] bg-canvas">
        <div className="absolute inset-0 grid grid-cols-7 place-items-center p-10">
          {RANKS.map((r, i) => (
            <span
              key={i}
              style={{ animationDelay: `${i * 40}ms` }}
              className={cn(
                "flex size-9 items-center justify-center rounded-full text-xs font-bold text-white shadow-md animate-in zoom-in-50 fade-in fill-mode-both duration-500 motion-reduce:animate-none",
                r <= 3 ? "bg-success" : r <= 10 ? "bg-warning" : "bg-danger"
              )}
            >
              {r}
            </span>
          ))}
        </div>
      </div>
    </Frame>
  );
}

function ChecklistSample() {
  const rows = ["Profile verified", "Main category set", "At least 10 real photos", "Find old or duplicate listings", "Reply to every review within 2 days", "A page for each city you serve"];
  return (
    <Frame>
      <div className="rounded-[12px] border border-coral-line bg-next-row px-5 py-4">
        <span className="text-[11px] font-bold tracking-[0.08em] text-coral-text uppercase">Next up · Listings</span>
        <p className="text-lg font-semibold">Find old or duplicate listings</p>
      </div>
      <div className="flex-1 rounded-card border border-line bg-surface">
        {rows.map((r, i) => (
          <div key={r} className="flex h-[52px] items-center gap-4 border-b border-divider px-5 text-sm">
            <span className={cn("flex size-5 items-center justify-center rounded-[5px]", i < 2 ? "bg-coral text-on-coral" : "border-[1.5px] border-ring-idle")}>
              {i < 2 && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className="flex-1">{r}</span>
            <span className={i < 2 ? "text-faint" : "text-coral-text"}>{i < 2 ? "Done Dec 4" : "To do"}</span>
          </div>
        ))}
      </div>
    </Frame>
  );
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
