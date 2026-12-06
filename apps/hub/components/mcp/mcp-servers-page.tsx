"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";

import { cn } from "@workspace/ui/lib/utils";

import { DocumentTitle } from "@/components/document-title";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { Copy, ExternalLink } from "@/components/icon";
import { ChatGptMark, ClaudeMark, GeminiMark } from "@/components/mcp/ai-marks";
import { ConnectedApps } from "@/components/mcp/connected-apps";

/**
 * MCP Servers: how to connect an AI app to the Content Pilot MCP server so
 * it can edit the user's websites with a live preview and publish. One
 * server URL for every client; the steps differ per app.
 */
const PILOT_URL = (process.env.NEXT_PUBLIC_CONTENT_PILOT_URL ?? "").replace(
  /\/+$/,
  ""
);
const MCP_URL = `${PILOT_URL}/api/mcp`;

type Client = "claude" | "chatgpt" | "gemini";

const copy = (text: string, what = "Copied.") =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(what),
    () => toast.error("Could not copy. Select the text and copy it manually.")
  );

type Step = { title: string; body: ReactNode };

const STEPS: Record<Client, Step[]> = {
  claude: [
    {
      title: "Open the connectors settings",
      body: (
        <>
          In Claude (web or desktop) open <b>Customize → Connectors</b>, click
          the <b>+ Add</b> button and choose <b>Add custom connector</b>.
        </>
      ),
    },
    {
      title: "Paste the server URL",
      body: (
        <>
          Name it <b>Content Pilot</b>, paste the URL above, leave the OAuth
          client fields empty and click <b>Add</b>.
        </>
      ),
    },
    {
      title: "Sign in and choose your websites",
      body: (
        <>
          Claude opens the Client Hub sign-in. Tick the websites Claude may edit
          (untick the ones that should stay private) and click <b>Allow</b>.
        </>
      ),
    },
    {
      title: "Enable it in a chat",
      body: (
        <>
          In a new chat, open the tools menu (the <b>+</b> button) and make sure{" "}
          <b>Content Pilot</b> is on. The first time Claude shows the preview
          panel, click <b>Allow</b>.
        </>
      ),
    },
  ],
  chatgpt: [
    {
      title: "Open the apps page",
      body: (
        <>
          Go to <b>chatgpt.com/plugins</b> (Settings → Apps), click the{" "}
          <b>+ Add</b> button in the top right of the page and choose{" "}
          <b>Add custom MCP server</b>.
        </>
      ),
    },
    {
      title: "Paste the server URL",
      body: (
        <>
          Name it <b>Content Pilot</b>, paste the URL above under{" "}
          <b>Connection</b>, pick <b>OAuth</b> for authentication, accept the
          warning and click <b>Create</b>.
        </>
      ),
    },
    {
      title: "Sign in and choose your websites",
      body: (
        <>
          ChatGPT opens the Client Hub sign-in. Tick the websites ChatGPT may
          edit and click <b>Allow</b>.
        </>
      ),
    },
    {
      title: "Use it in a chat",
      body: (
        <>
          Start a new chat and type <b>@Content Pilot</b>, or just ask about
          your website. If ChatGPT says the actions are unavailable, open the
          app's page and click <b>Refresh</b>.
        </>
      ),
    },
  ],
  gemini: [
    {
      title: "Open the connectors settings",
      body: (
        <>
          In a web browser go to <b>gemini.google.com</b> (custom connectors
          can&apos;t be added from the mobile app yet), open{" "}
          <b>Customize → Connectors</b> and click <b>+ Custom</b>.
        </>
      ),
    },
    {
      title: "Paste the server URL",
      body: (
        <>
          Paste the URL above into <b>MCP Server URL</b>, leave{" "}
          <b>Additional settings</b> (Client ID and secret) empty and click{" "}
          <b>Next</b>. Tick the security notice and click <b>Connect</b>.
        </>
      ),
    },
    {
      title: "Sign in and choose your websites",
      body: (
        <>
          Google asks to link your account: click <b>Agree and continue</b>.
          Gemini then opens the Client Hub sign-in. Tick the websites Gemini may
          edit and click <b>Allow</b>.
        </>
      ),
    },
    {
      title: "Save it and use it in a chat",
      body: (
        <>
          Gemini lists the available actions; click <b>Connect</b> to save the
          connector. In a new chat type <b>@</b>, pick <b>Content Pilot</b> and
          ask for a change.
        </>
      ),
    },
  ],
};

const CLIENTS: Record<
  Client,
  {
    label: string;
    Mark: ComponentType<{ className?: string }>;
    tagline: string;
    settingsUrl: string;
  }
> = {
  claude: {
    label: "Claude",
    Mark: ClaudeMark,
    tagline: "claude.ai, the desktop app and mobile. Free and paid plans.",
    settingsUrl: "https://claude.ai/customize/connectors",
  },
  chatgpt: {
    label: "ChatGPT",
    Mark: ChatGptMark,
    tagline: "chatgpt.com and the desktop app. Free and paid plans.",
    settingsUrl: "https://chatgpt.com/plugins",
  },
  gemini: {
    label: "Gemini",
    Mark: GeminiMark,
    tagline:
      "gemini.google.com in a web browser. Personal Google accounts; Workspace admins can block custom connectors.",
    settingsUrl: "https://gemini.google.com/customize/connectors",
  },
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

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-4 px-6 py-4">
      <span className="bg-coral-soft text-coral-deep flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold">
        {n}
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-ink text-sm font-medium">{title}</p>
        <p className="text-dim text-sm leading-relaxed">{children}</p>
      </div>
    </li>
  );
}

export function McpServersPage() {
  const [client, setClient] = useState<Client>("claude");
  const { Mark } = CLIENTS[client];

  return (
    <>
      <DocumentTitle title="MCP Servers" />
      <PageHeader
        title="MCP Servers"
        description="Connect Claude, ChatGPT or Gemini to your websites for full control: new pages, redesigns, anything. You watch a live preview; nothing goes live until you say publish."
      />

      <ConnectedApps />

      <Card>
        <CardHeader title="Your server URL" divided />
        <div className="flex flex-col gap-3 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-control border-line-strong bg-subtle text-ink min-w-0 flex-1 truncate border px-3 py-2 font-mono text-[13px]">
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
          <p className="text-dim text-[13px]">
            Same URL for every AI app. Sign-in is through your Client Hub
            account; no API keys to paste. Only websites on a plan with AI chat
            appear, and only the ones you tick.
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
              items={(Object.keys(CLIENTS) as Client[]).map((id) => ({
                id,
                label: CLIENTS[id].label,
              }))}
            />
          }
        />
        <div className="border-divider flex flex-wrap items-center gap-3 border-b px-6 py-4">
          <Mark className="size-9" />
          <div className="flex min-w-0 flex-1 basis-[200px] flex-col">
            <p className="text-ink text-sm font-medium">
              {CLIENTS[client].label}
            </p>
            <p className="text-dim text-[13px]">{CLIENTS[client].tagline}</p>
          </div>
          <a
            href={CLIENTS[client].settingsUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "text-coral-text ml-auto inline-flex items-center gap-1 text-[13px] font-medium hover:underline"
            )}
          >
            Open settings <ExternalLink className="size-3.5" />
          </a>
        </div>
        <ol className="divide-divider divide-y">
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
          <ul className="divide-divider divide-y">
            {PROMPTS.map((prompt) => (
              <li key={prompt} className="flex items-center gap-3 px-6 py-3">
                <span className="text-ink flex-1 text-sm">“{prompt}”</span>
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
          <ul className="text-dim flex flex-col gap-3 px-6 pb-6 text-sm leading-relaxed">
            <li>
              <b className="text-ink font-medium">
                Live preview, then publish.
              </b>{" "}
              Every change lands on a preview copy first. The AI must ask you
              before publishing; publishing does exactly what the Publish button
              here does.
            </li>
            <li>
              <b className="text-ink font-medium">Full control.</b> It can add
              new pages, redesign pages and change anything on your site, just
              like the hub chat. It learns your site from its AGENTS.md and can
              run your site&apos;s skills. It never touches secrets and config.
            </li>
            <li>
              <b className="text-ink font-medium">You stay in control.</b>{" "}
              Untick a website when connecting to keep it away from the AI.
              Change its websites or disconnect it anytime under Connected apps
              above.
            </li>
            <li>
              <b className="text-ink font-medium">
                The preview inside the chat.
              </b>{" "}
              ChatGPT shows the live site in the chat. Claude shows it for some
              workspaces; otherwise, and in Gemini, the panel gives you a link
              to open the preview beside the chat.
            </li>
            <li>
              <b className="text-ink font-medium">Everything is logged.</b>{" "}
              Edits made by the AI appear in the website's hub chat as “Edited
              from Claude”, “Edited from ChatGPT” or “Edited from Gemini”.
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
