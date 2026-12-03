"use client";

import { formatDistanceToNowStrict } from "date-fns";
import { GitBranch } from "lucide-react";

import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { Badge } from "@/components/ds/ui/badge";

export type Deployment = RouterOutputs["vercel"]["overview"]["recent"][number];

const STATES: Record<string, { label: string; tone: "success" | "coral" | "info" | "neutral" }> = {
  READY: { label: "Ready", tone: "success" },
  ERROR: { label: "Failed", tone: "coral" },
  CANCELED: { label: "Canceled", tone: "neutral" },
  BUILDING: { label: "Building", tone: "info" },
  INITIALIZING: { label: "Building", tone: "info" },
  QUEUED: { label: "Queued", tone: "info" },
  BLOCKED: { label: "Blocked", tone: "neutral" },
};

export function DeployStatus({ state }: { state: string }) {
  const s = STATES[state] ?? { label: "—", tone: "neutral" as const };
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

export const ago = (ms: number | null | undefined) =>
  ms ? formatDistanceToNowStrict(new Date(ms), { addSuffix: true }) : "—";

/** Build time, "1m 12s"; "—" while it's still building. */
export function duration(d: Pick<Deployment, "buildingAt" | "readyAt" | "createdAt">) {
  if (!d.readyAt) return "—";
  const secs = Math.max(0, Math.round((d.readyAt - (d.buildingAt ?? d.createdAt)) / 1000));
  return secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
}

export function Environment({ d }: { d: Deployment }) {
  return (
    <span className="flex items-center gap-1.5 text-[13px]">
      {d.target === "production" ? "Production" : "Preview"}
      {d.substate === "PROMOTED" && <Badge tone="success">Current</Badge>}
    </span>
  );
}

/** Branch + commit message + short sha. */
export function CommitCell({ d }: { d: Deployment }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-[13px] text-ink">{d.commitMessage?.split("\n")[0] ?? "—"}</span>
      <span className="flex items-center gap-1 text-xs text-dim">
        <GitBranch className="size-3" aria-hidden />
        {d.branch ?? "—"}
        {d.commitSha && <span className="font-mono">· {d.commitSha.slice(0, 7)}</span>}
      </span>
    </div>
  );
}
