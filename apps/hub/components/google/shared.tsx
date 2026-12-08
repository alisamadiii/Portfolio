"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { useProjectId } from "@/hooks/use-repo";

// The Google page (Grow → Google): reviews, AI replies and settings in one
// place. Spec: client-hub-design/google-handoff/.

export type GoogleData = RouterOutputs["google"]["get"];
export type ReviewItem = RouterOutputs["google"]["list"]["items"][number];
export type ReplyMode = GoogleData["settings"]["mode"];

export const GOOGLE_TABS = [
  { id: "reviews", label: "Reviews", href: "/google" },
  { id: "settings", label: "Settings", href: "/google/settings" },
  { id: "widget", label: "Website widget", href: "/google/widget" },
] as const;

export function useGoogle() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  return useQuery(trpc.google.get.queryOptions({ projectId }, { enabled: !!projectId, retry: false }));
}

export function useInvalidateGoogle() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trpc.google.pathKey() });
}

export const MODE_LABEL: Record<ReplyMode, string> = { off: "Off", suggest: "Suggest", auto: "Auto" };

/** Reviews · Settings as route links: 14px, active = 600 ink + 2px coral underline. */
export function GoogleTabs() {
  const pathname = usePathname() ?? "/google";
  const active = pathname.startsWith("/google/settings")
    ? "settings"
    : pathname.startsWith("/google/widget")
      ? "widget"
      : "reviews";
  return (
    <nav aria-label="Google sections" className="flex items-center gap-5">
      {GOOGLE_TABS.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-10 items-center border-b-2 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              on ? "border-coral font-semibold text-ink" : "border-transparent text-dim hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Stars({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            size === "md" ? "size-3.5" : "size-3",
            n <= rating ? "fill-coral text-coral" : "text-line-strong"
          )}
          aria-hidden
        />
      ))}
    </span>
  );
}

const AVATAR_COLORS = ["bg-avatar-1", "bg-avatar-2", "bg-avatar-3", "bg-avatar-4", "bg-avatar-5", "bg-avatar-6"];

/** The reviewer's Google photo, else their initial on a color picked from the name. */
export function ReviewAvatar({ name, photo, size = 30 }: { name: string; photo?: string | null; size?: 30 | 40 }) {
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
      <img
        src={photo}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full bg-tile object-cover"
        referrerPolicy="no-referrer"
      />
    );
  }
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold text-white",
        size >= 40 ? "text-sm" : "text-xs",
        AVATAR_COLORS[hash % AVATAR_COLORS.length]
      )}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Pin tile used by the business bar, Connect and Settings. */
export function PinTile({ size = 44, children }: { size?: 36 | 44 | 48; children: React.ReactNode }) {
  return (
    <span
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-[10px] bg-coral-soft text-coral-deep"
    >
      {children}
    </span>
  );
}
