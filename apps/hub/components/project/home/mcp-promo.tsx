"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";

import { useProjectId } from "@/hooks/use-repo";

import { ArrowRight, X } from "@/components/icon";
import { AiMark, aiClientKind, ChatGptMark, ClaudeMark } from "@/components/mcp/ai-marks";

const DISMISS_KEY = "hub:mcp-promo-dismissed";

/**
 * Home promo for the MCP servers (new 2026-11-29): edit the website from
 * Claude or ChatGPT. Once an AI app can edit this project it turns into a
 * status line linking to Connected apps. Dismissal is a per-browser convenience.
 */
export function McpPromo() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { data: connections } = useQuery(
    trpc.mcp.connections.queryOptions({ projectId }, { enabled: !!projectId })
  );
  // One mark and name per app, even with several connections of the same one.
  const apps = [...new Map((connections ?? []).map((c) => [aiClientKind(c.clientName), c.clientName])).entries()];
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
      {apps.length ? (
        <>
          <div className="flex shrink-0 items-center -space-x-1.5">
            {apps.map(([kind]) => (
              <AiMark key={kind} kind={kind} className="ring-card size-8 rounded-lg ring-2" />
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-ink text-sm font-medium">
              Connected to {apps.map(([, name]) => name).join(" and ")}
            </p>
            <p className="text-dim text-[13px]">
              Ask for changes there and review them in a live preview before
              anything goes live.
            </p>
          </div>
          <Link
            href="/mcp-servers"
            className="text-coral-text inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
          >
            Manage <ArrowRight className="size-3.5" />
          </Link>
        </>
      ) : (
        <>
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
            Full control from the AI app you already use: add pages, redesign,
            change anything, with a live preview before anything goes live.
          </p>
        </div>
        <Link
          href="/mcp-servers"
          className="text-coral-text inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
        >
          Set up MCP <ArrowRight className="size-3.5" />
        </Link>
        </>
      )}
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
