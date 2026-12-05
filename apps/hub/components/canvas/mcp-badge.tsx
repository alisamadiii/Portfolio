"use client";

import Link from "next/link";

import { ArrowRight } from "@/components/icon";
import { ChatGptMark, ClaudeMark, GeminiMark } from "@/components/mcp/ai-marks";

/**
 * Canvas chat nudge, always shown. The chat and the MCP connector have the
 * same control of the site (2026-12-05); the nudge points at the stronger
 * models clients already pay for.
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
          Also works with Claude, ChatGPT or Gemini
          <span className="bg-coral-soft text-coral-deep rounded px-1 text-[10px] leading-4 font-medium">
            Recommended
          </span>
        </span>
        <span className="text-dim text-[11px] leading-4">
          Use the AI you already have on this site. Same live preview, same
          control.
        </span>
      </span>
      <span className="text-coral-text inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium group-hover:underline">
        Connect <ArrowRight className="size-3" />
      </span>
    </Link>
  );
}
