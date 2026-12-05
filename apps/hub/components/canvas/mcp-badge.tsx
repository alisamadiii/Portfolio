"use client";

import Link from "next/link";

import { ArrowRight } from "@/components/icon";
import { ChatGptMark, ClaudeMark, GeminiMark } from "@/components/mcp/ai-marks";

/**
 * Canvas chat nudge, always shown: this chat edits what's already on the
 * site, while Claude, ChatGPT or Gemini through the MCP server get full control (new
 * pages, redesigns, anything).
 */
export function McpBadge() {
  return (
    <Link
      href="/mcp-servers"
      className="group border-line bg-card hover:border-line-strong mb-2 flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors"
    >
      <span className="flex shrink-0 items-center -space-x-1">
        <ClaudeMark className="ring-card size-6 rounded-md ring-2" />
        <ChatGptMark className="ring-card size-6 rounded-md ring-2" />
        <GeminiMark className="ring-card size-6 rounded-md ring-2" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-ink flex items-center gap-1.5 text-[12px] leading-4 font-medium">
          Full control with Claude, ChatGPT or Gemini
          <span className="bg-coral-soft text-coral-deep rounded px-1 text-[10px] leading-4 font-medium">
            Recommended
          </span>
        </span>
        <span className="text-dim text-[11px] leading-4">
          Add pages, redesign, change anything. This chat only edits what&apos;s
          already on your site.
        </span>
      </span>
      <span className="text-coral-text inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium group-hover:underline">
        Connect <ArrowRight className="size-3" />
      </span>
    </Link>
  );
}
