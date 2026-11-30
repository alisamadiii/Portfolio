"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { ArrowRight, X } from "@/components/icon";
import { ChatGptMark, ClaudeMark } from "@/components/mcp/ai-marks";

const DISMISS_KEY = "hub:mcp-promo-dismissed";

/**
 * Home promo for the MCP servers (new 2026-11-29): edit the website from
 * Claude or ChatGPT. Dismissal is a per-browser convenience.
 */
export function McpPromo() {
  // Hidden until mounted so a dismissed banner never flashes in.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(localStorage.getItem(DISMISS_KEY) !== "1");
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage blocked: it just comes back next visit.
    }
  };

  return (
    <div className="rounded-card border-line bg-card relative flex flex-wrap items-center gap-x-4 gap-y-3 border py-3.5 pr-12 pl-4">
      <div className="flex shrink-0 items-center -space-x-1.5">
        <ClaudeMark className="ring-card size-8 rounded-lg ring-2" />
        <ChatGptMark className="ring-card size-8 rounded-lg ring-2" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-ink flex flex-wrap items-center gap-2 text-sm font-medium">
          <span className="bg-coral-soft text-coral-deep inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold tracking-wide uppercase">
            New
          </span>
          Edit your website from Claude or ChatGPT
        </p>
        <p className="text-dim text-[13px]">
          Connect our MCP server and ask for changes in the AI app you already
          use, with a live preview before anything goes live.
        </p>
      </div>
      <Link
        href="/mcp-servers"
        className="text-coral-text inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
      >
        Set up MCP <ArrowRight className="size-3.5" />
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="text-ink-3 hover:bg-subtle hover:text-ink absolute top-3 right-3 rounded p-1"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
