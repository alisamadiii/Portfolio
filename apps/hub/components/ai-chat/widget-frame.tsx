"use client";

import { useEffect, useRef } from "react";

import type { WidgetConfig } from "@workspace/trpc/lib/ai-chat/types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

/**
 * The real chat-widget.js inside a sandboxed iframe on a fake page. Two modes:
 * - preview: no network, config pushed by postMessage on every change (Design tab)
 * - token: a hub sandbox session against the api (Test chat, Test your assistant)
 */
export function WidgetFrame({
  mode,
  config,
  token,
  className,
  businessName,
}: {
  mode: "preview" | "token";
  config?: WidgetConfig | null;
  token?: string | null;
  className?: string;
  businessName?: string | null;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);

  useEffect(() => {
    if (mode !== "preview") return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data?.type === "agencychat:ready") {
        ready.current = true;
        ref.current?.contentWindow?.postMessage({ type: "agencychat:config", config }, "*");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (mode !== "preview" || !ready.current) return;
    ref.current?.contentWindow?.postMessage({ type: "agencychat:config", config }, "*");
  }, [mode, config]);

  if (mode === "token" && !token) return <div className={className} />;
  const attrs = mode === "preview" ? 'data-preview="1"' : `data-token="${token}" data-open="true"`;
  const name = businessName ?? "Your website";
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif;background:#F5F5F7;color:#1D1D1F}.nav{height:48px;display:flex;align-items:center;padding:0 20px;background:#fff;border-bottom:1px solid rgba(0,0,0,.06);font-weight:600;font-size:14px}.hero{padding:28px 20px}.l{height:12px;border-radius:6px;background:#E5E7EB;margin-bottom:10px}.b{height:120px;border-radius:14px;background:#E2E8F0;margin-top:16px}</style></head>
<body><div class="nav">${escapeHtml(name)}</div><div class="hero"><div class="l" style="width:40%"></div><div class="l" style="width:70%"></div><div class="l" style="width:55%"></div><div class="b"></div></div>
<script src="${API_URL}/chat-widget.js" ${attrs} async></script></body></html>`;
  return (
    <iframe
      ref={ref}
      title="Chat preview"
      sandbox="allow-scripts allow-popups allow-forms"
      srcDoc={srcDoc}
      className={className}
    />
  );
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
