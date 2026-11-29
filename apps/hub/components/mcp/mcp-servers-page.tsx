"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { cn } from "@workspace/ui/lib/utils";

import { DocumentTitle } from "@/components/document-title";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { Copy, ExternalLink } from "@/components/icon";
import { ChatGptMark, ClaudeMark } from "@/components/mcp/ai-marks";

/**
 * MCP Servers: how to connect an AI app to the Content Pilot MCP server so
 * it can edit the user's websites with a live preview and publish. One
 * server URL for every client; the steps differ per app.
 */
const PILOT_URL = (process.env.NEXT_PUBLIC_CONTENT_PILOT_URL ?? "").replace(/\/+$/, "");
const MCP_URL = `${PILOT_URL}/api/mcp`;

type Client = "claude" | "chatgpt";

const copy = (text: string, what = "Copied.") =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(what),
    () => toast.error("Could not copy. Select the text and copy it manually.")
  );

const STEPS: Record<Client, { title: string; body: ReactNode }[]> = {
  claude: [
    {
      title: "Open the connectors settings",
      body: (
        <>
          In Claude (web or desktop) go to <b>Settings → Connectors</b> and click{" "}
          <b>Add custom connector</b>.
        </>
      ),
    },
    {
      title: "Paste the server URL",
      body: (
        <>
          Name it <b>Content Pilot</b>, paste the URL above, leave the OAuth client fields
          empty and click <b>Add</b>.
        </>
      ),
    },
    {
      title: "Sign in and choose your websites",
      body: (
        <>
          Claude opens the Client Hub sign-in. Tick the websites Claude may edit (untick the
          ones that should stay private) and click <b>Allow</b>.
        </>
      ),
    },
    {
      title: "Enable it in a chat",
      body: (
        <>
          In a new chat, open the tools menu (the <b>+</b> button) and make sure{" "}
          <b>Content Pilot</b> is on. The first time Claude shows the preview panel, click{" "}
          <b>Allow</b>.
        </>
      ),
    },
  ],
  chatgpt: [
    {
      title: "Open the apps page",
      body: (
        <>
          Go to <b>chatgpt.com/plugins</b> (Settings → Apps), click the <b>+</b> button and choose{" "}
          <b>Add custom MCP server</b>. This needs a paid ChatGPT plan.
        </>
      ),
    },
    {
      title: "Paste the server URL",
      body: (
        <>
          Name it <b>Content Pilot</b>, paste the URL above under <b>Connection</b>, pick{" "}
          <b>OAuth</b> for authentication, accept the warning and click <b>Create</b>.
        </>
      ),
    },
    {
      title: "Sign in and choose your websites",
      body: (
        <>
          ChatGPT opens the Client Hub sign-in. Tick the websites ChatGPT may edit and click{" "}
          <b>Allow</b>.
        </>
      ),
    },
    {
      title: "Use it in a chat",
      body: (
        <>
          Start a new chat and type <b>@Content Pilot</b>, or just ask about your website. If
          ChatGPT says the actions are unavailable, open the app's page and click <b>Refresh</b>.
        </>
      ),
    },
  ],
};

const PROMPTS = [
  "Which websites can you edit?",
  "Open the live preview for my site.",
  "Change the hero headline to “Same-day plumbing in Jacksonville”.",
  "Make the “Error 404” text bigger and center everything on that page.",
  "What have you changed so far?",
  "Undo the last change.",
  "Publish it.",
];

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 px-6 py-4">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-coral-soft text-[13px] font-semibold text-coral-deep">
        {n}
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-sm leading-relaxed text-dim">{children}</p>
      </div>
    </li>
  );
}

export function McpServersPage() {
  const [client, setClient] = useState<Client>("claude");

  return (
    <>
      <DocumentTitle title="MCP Servers" />
      <PageHeader
        title="MCP Servers"
        description="Connect Claude or ChatGPT to your websites. The AI edits them while you watch a live preview; nothing goes live until you say publish."
      />

      <Card>
        <CardHeader title="Your server URL" divided />
        <div className="flex flex-col gap-3 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-control border border-line-strong bg-subtle px-3 py-2 font-mono text-[13px] text-ink">
              {MCP_URL}
            </code>
            <Button
              variant="outline"
              size="sm"
              icon={<Copy className="size-3.5" />}
              onClick={() => copy(MCP_URL, "Server URL copied.")}
            >
              Copy
            </Button>
          </div>
          <p className="text-[13px] text-dim">
            Same URL for every AI app. Sign-in is through your Client Hub account; no API keys to
            paste. Only websites on a plan with AI chat appear, and only the ones you tick.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Set up"
          divided
          action={
            <SegmentedTabs
              label="AI app"
              value={client}
              onChange={(id) => setClient(id as Client)}
              items={[
                { id: "claude", label: "Claude" },
                { id: "chatgpt", label: "ChatGPT" },
              ]}
            />
          }
        />
        <div className="flex items-center gap-3 border-b border-divider px-6 py-4">
          {client === "claude" ? <ClaudeMark className="size-9" /> : <ChatGptMark className="size-9" />}
          <div className="flex flex-col">
            <p className="text-sm font-medium text-ink">{client === "claude" ? "Claude" : "ChatGPT"}</p>
            <p className="text-[13px] text-dim">
              {client === "claude"
                ? "claude.ai, the desktop app and mobile. Free and paid plans."
                : "chatgpt.com and the desktop app. Custom servers need a paid plan."}
            </p>
          </div>
          <a
            href={client === "claude" ? "https://claude.ai/customize/connectors" : "https://chatgpt.com/plugins"}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-coral-text hover:underline"
            )}
          >
            Open settings <ExternalLink className="size-3.5" />
          </a>
        </div>
        <ol className="divide-y divide-divider">
          {STEPS[client].map((step, i) => (
            <Step key={step.title} n={i + 1} title={step.title}>
              {step.body}
            </Step>
          ))}
        </ol>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Things to say" divided />
          <ul className="divide-y divide-divider">
            {PROMPTS.map((prompt) => (
              <li key={prompt} className="flex items-center gap-3 px-6 py-3">
                <span className="flex-1 text-sm text-ink">“{prompt}”</span>
                <button
                  type="button"
                  aria-label="Copy prompt"
                  onClick={() => copy(prompt, "Prompt copied.")}
                  className="text-ink-3 hover:text-ink"
                >
                  <Copy className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card soft>
          <CardHeader title="Good to know" />
          <ul className="flex flex-col gap-3 px-6 pb-6 text-sm leading-relaxed text-dim">
            <li>
              <b className="font-medium text-ink">Live preview, then publish.</b> Every change lands
              on a preview copy first. The AI must ask you before publishing; publishing does exactly
              what the Publish button here does.
            </li>
            <li>
              <b className="font-medium text-ink">Same guardrails as the hub chat.</b> It can change
              content, images, styling and sections. It cannot redesign whole pages, create or delete
              pages, or touch secrets and config.
            </li>
            <li>
              <b className="font-medium text-ink">You stay in control.</b> Untick a website when
              connecting to keep it away from the AI. Revoke access anytime from the AI app's
              connector settings.
            </li>
            <li>
              <b className="font-medium text-ink">The preview inside the chat.</b> ChatGPT shows the
              live site in the chat. Claude shows it for some workspaces; otherwise the panel gives
              you a link to open the preview beside the chat.
            </li>
            <li>
              <b className="font-medium text-ink">Everything is logged.</b> Edits made by the AI
              appear in the website's hub chat as “Edited from Claude” or “Edited from ChatGPT”.
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
