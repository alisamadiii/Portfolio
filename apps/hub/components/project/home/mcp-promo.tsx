"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";

import { useProjectId } from "@/hooks/use-repo";

import { ArrowRight } from "@/components/icon";
import {
  aiClientKind,
  AiMark,
  ChatGptMark,
  ClaudeMark,
  GeminiMark,
} from "@/components/mcp/ai-marks";

/**
 * Home card for the MCP servers (new 2026-11-29): edit the website from
 * Claude, ChatGPT or Gemini. Once an AI app can edit this project it turns into a
 * "Connected" status card linking to MCP Servers. Always shown.
 */
export function McpPromo() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { data: connections } = useQuery(
    trpc.mcp.connections.queryOptions({ projectId }, { enabled: !!projectId })
  );
  // One mark and name per app, even with several connections of the same one.
  const apps = [
    ...new Map(
      (connections ?? []).map((c) => [aiClientKind(c.clientName), c.clientName])
    ).entries(),
  ];
  const connected = apps.length > 0;

  return (
    <section className="bg-night relative isolate overflow-hidden rounded-3xl text-white">
      {/* Soft coral glow behind the marks. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-16 -z-10 size-72 rounded-full opacity-35 blur-3xl"
        style={{ background: "var(--color-coral)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, white 1px, transparent 0)",
          backgroundSize: "18px 18px",
        }}
      />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-6 py-5">
        <div className="flex shrink-0 items-center -space-x-2.5">
          {connected ? (
            apps.map(([kind]) => (
              <AiMark
                key={kind}
                kind={kind}
                className="ring-night size-12 rounded-xl ring-[3px]"
              />
            ))
          ) : (
            <>
              <ClaudeMark className="ring-night size-12 rounded-xl ring-[3px]" />
              <ChatGptMark className="ring-night size-12 rounded-xl ring-[3px]" />
              <GeminiMark className="ring-night size-12 rounded-xl ring-[3px]" />
            </>
          )}
        </div>

        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          {connected ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white/70">
              <span className="relative flex size-2">
                <span className="bg-success absolute inline-flex size-full animate-ping rounded-full opacity-60" />
                <span className="bg-success relative inline-flex size-2 rounded-full" />
              </span>
              Connected
            </span>
          ) : (
            <span className="text-coral text-[13px] font-medium">
              New in Client Hub
            </span>
          )}
          <p className="text-base font-semibold tracking-[-0.01em]">
            {connected
              ? `Edit your website from ${apps.map(([, name]) => name).join(" and ")}`
              : "Edit your website from Claude, ChatGPT or Gemini"}
          </p>
          <p className="text-sm text-white/65">
            {connected
              ? "Ask for changes there and review them in a live preview before anything goes live."
              : "Full control from the AI app you already use: add pages, redesign, change anything, with a live preview first."}
          </p>
        </div>

        <Link
          href="/mcp-servers"
          className="bg-coral text-on-coral rounded-control inline-flex h-9 shrink-0 items-center gap-1.5 px-4 text-sm font-semibold transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          {connected ? "Manage" : "Set up MCP"}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}
