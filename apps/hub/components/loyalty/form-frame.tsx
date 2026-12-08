"use client";

import { useEffect, useRef } from "react";

import type { LoyaltyFormConfig } from "@workspace/trpc/lib/loyalty/shared";

import { API_URL } from "./shared";

/**
 * The real loyalty-widget.js inside a sandboxed iframe on a fake page, in
 * preview mode: no network, the hub posts the draft config on every change.
 */
export function FormFrame({
  config,
  businessName,
  className,
  page,
}: {
  config: LoyaltyFormConfig | null;
  businessName: string | null;
  className?: string;
  /** The hosted sign-up page look (full screen, no fake website around it). */
  page?: boolean;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const latest = useRef(config);
  latest.current = config;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data?.type === "ahloyalty:ready") {
        ready.current = true;
        ref.current?.contentWindow?.postMessage({ type: "ahloyalty:config", config: latest.current }, "*");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!ready.current || !config) return;
    ref.current?.contentWindow?.postMessage({ type: "ahloyalty:config", config }, "*");
  }, [config]);

  const name = escapeHtml(businessName ?? "Your website");
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif;background:#F5F3F0;color:#221F1C}.nav{height:48px;display:flex;align-items:center;padding:0 20px;background:#fff;border-bottom:1px solid rgba(0,0,0,.06);font-weight:600;font-size:14px}.wrap{padding:24px 16px}</style></head>
<body>${page ? `<div data-ah-loyalty></div>` : `<div class="nav">${name}</div><div class="wrap"><div data-ah-loyalty></div></div>`}
<script src="${API_URL}/loyalty-widget.js" data-preview="1"${page ? ` data-mode="page"` : ""} async></script></body></html>`;
  return <iframe ref={ref} title="Sign-up form preview" sandbox="allow-scripts allow-forms" srcDoc={srcDoc} className={className} />;
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
