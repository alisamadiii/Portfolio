"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";

import { useProjectId } from "@/hooks/use-repo";

import { ArrowRight } from "@/components/icon";
import { ChatGptMark, ClaudeMark } from "@/components/mcp/ai-marks";

/**
 * Canvas chat nudge: bigger changes go better from Claude or ChatGPT through
 * the MCP server. Always shown until an AI app can edit this project; hidden
 * while loading or when the connection list can't be read.
 */
export function McpBadge() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { data: connections } = useQuery(
    trpc.mcp.connections.queryOptions({ projectId }, { enabled: !!projectId })
  );

  if (!connections || connections.length > 0) return null;

  return (
    <Link
      href="/mcp-servers"
      className="group border-line bg-card hover:border-line-strong mb-2 flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors"
    >
      <span className="flex shrink-0 items-center -space-x-1">
        <ClaudeMark className="ring-card size-6 rounded-md ring-2" />
        <ChatGptMark className="ring-card size-6 rounded-md ring-2" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-ink text-[12px] leading-4 font-medium">
          Smarter edits with Claude or ChatGPT
        </span>
        <span className="text-dim text-[11px] leading-4">
          For new sections or page redesigns, connect your own AI app. Same live
          preview, nothing goes live until you say so.
        </span>
      </span>
      <span className="text-coral-text inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium group-hover:underline">
        Connect <ArrowRight className="size-3" />
      </span>
    </Link>
  );
}
