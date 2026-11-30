"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";
import { TIER_LABELS, tierAllowsAi } from "@workspace/trpc/lib/payment/tiers";

import { projectLink } from "@/lib/paths";

import { DocumentTitle } from "@/components/document-title";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button, ButtonLink } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { Copy, ExternalLink, LockKeyhole } from "@/components/icon";
import { ChatGptMark, ClaudeMark } from "@/components/mcp/ai-marks";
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

type TierSite = {
  id: string;
  name: string | null;
  repo: string;
  websiteUrl: string | null;
  tier: "free" | "basic" | "pro";
};

const siteName = (site: TierSite) =>
  site.name?.trim() ||
  site.websiteUrl?.replace(/^https?:\/\//, "").replace(/\/.*$/, "") ||
  site.repo;

function SiteUpgradeRow({ site }: { site: TierSite }) {
  return (
    <li className="flex items-center gap-3 px-6 py-3">
      <span className="text-ink min-w-0 flex-1 truncate text-sm font-medium">
        {siteName(site)}
      </span>
      <Badge tone="neutral">{TIER_LABELS[site.tier]}</Badge>
      <ButtonLink
        variant="dark"
        size="sm"
        href={projectLink(site.id, "billing")}
      >
        Upgrade
      </ButtonLink>
    </li>
  );
}

/** Every website is on Free: the MCP server is a Basic/Pro feature. */
function McpUpgrade({ sites }: { sites: TierSite[] }) {
  return (
    <Card>
      <div className="flex flex-col items-center px-6 pt-10 pb-6 text-center">
        <span className="bg-coral-soft text-coral-deep inline-flex h-[22px] items-center gap-1.5 rounded px-2 text-xs font-medium">
          <LockKeyhole className="size-3.5" />
          MCP servers · Basic or Pro plan
        </span>
        <div className="mt-5 flex items-center gap-2">
          <ClaudeMark className="size-9" />
          <ChatGptMark className="size-9" />
        </div>
        <h2 className="mt-4 text-[26px] leading-tight font-semibold tracking-[-0.02em] text-balance">
          Edit your websites from Claude or ChatGPT
        </h2>
        <p className="text-dim mt-2 max-w-md text-sm leading-relaxed text-pretty">
          Ask for a change in the AI app you already use, watch it on a live
          preview, then publish. Upgrade a website to Basic or Pro to connect
          it.
        </p>
      </div>
      <ul className="divide-divider border-divider divide-y border-t">
        {sites.map((site) => (
          <SiteUpgradeRow key={site.id} site={site} />
        ))}
      </ul>
    </Card>
  );
}

/** Some websites are on Free: they won't show up in the AI app. */
function FreeSitesNotice({ sites }: { sites: TierSite[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? sites : sites.slice(0, 3);
  return (
    <Card>
      <CardHeader
        title="Not connected on the Free plan"
        divided
        action={
          <span className="text-dim inline-flex items-center gap-1.5 text-[13px]">
            <LockKeyhole className="size-3.5" />
            {sites.length} {sites.length === 1 ? "website" : "websites"}
          </span>
        }
      />
      <p className="text-dim px-6 pt-4 text-[13px]">
        These websites won&apos;t appear in Claude or ChatGPT until they&apos;re on Basic
        or Pro.
      </p>
      <ul className="divide-divider divide-y">
        {shown.map((site) => (
          <SiteUpgradeRow key={site.id} site={site} />
        ))}
      </ul>
      {sites.length > 3 && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="border-divider text-coral-text w-full border-t px-6 py-3 text-left text-[13px] font-medium hover:underline"
        >
          {open ? "Show fewer" : `Show all ${sites.length}`}
        </button>
      )}
    </Card>
  );
}

export function McpServersPage() {
  const [client, setClient] = useState<Client>("claude");
  const trpc = useTRPC();
  const { data: sites, isLoading } = useQuery(
    trpc.cms.tier.mine.queryOptions()
  );
  const freeSites = (sites ?? []).filter((site) => !tierAllowsAi(site.tier));
  // Locked only when the account has websites and none of them can connect.
  const locked = !!sites?.length && freeSites.length === sites.length;

  return (
    <>
      <DocumentTitle title="MCP Servers" />
      <PageHeader
        title="MCP Servers"
        description="Connect Claude or ChatGPT to your websites. The AI edits them while you watch a live preview; nothing goes live until you say publish."
      />

      {/* Outside the plan gate: a downgraded account can still disconnect. */}
      <ConnectedApps />

      {isLoading ? (
        <div className="rounded-card bg-subtle h-40 animate-pulse" />
      ) : locked ? (
        <McpUpgrade sites={freeSites} />
      ) : (
        <>
          {freeSites.length > 0 && <FreeSitesNotice sites={freeSites} />}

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
                account; no API keys to paste. Only websites on the Basic or Pro
                plan appear, and only the ones you tick.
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
            <div className="border-divider flex items-center gap-3 border-b px-6 py-4">
              {client === "claude" ? (
                <ClaudeMark className="size-9" />
              ) : (
                <ChatGptMark className="size-9" />
              )}
              <div className="flex flex-col">
                <p className="text-ink text-sm font-medium">
                  {client === "claude" ? "Claude" : "ChatGPT"}
                </p>
                <p className="text-dim text-[13px]">
                  {client === "claude"
                    ? "claude.ai, the desktop app and mobile. Free and paid plans."
                    : "chatgpt.com and the desktop app. Free and paid plans."}
                </p>
              </div>
              <a
                href={
                  client === "claude"
                    ? "https://claude.ai/customize/connectors"
                    : "https://chatgpt.com/plugins"
                }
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
        </>
      )}

      <div
        className={cn(
          "grid gap-5 lg:grid-cols-2",
          locked && "pointer-events-none opacity-60"
        )}
      >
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
              <b className="text-ink font-medium">
                Same guardrails as the hub chat.
              </b>{" "}
              It can change content, images, styling and sections. On Basic it
              cannot redesign whole pages or create pages; Pro lifts that. It
              never touches secrets and config.
            </li>
            <li>
              <b className="text-ink font-medium">You stay in control.</b>{" "}
              Untick a website when connecting to keep it away from the AI.
              Change its websites or disconnect it anytime under Connected
              apps above.
            </li>
            <li>
              <b className="text-ink font-medium">
                The preview inside the chat.
              </b>{" "}
              ChatGPT shows the live site in the chat. Claude shows it for some
              workspaces; otherwise the panel gives you a link to open the
              preview beside the chat.
            </li>
            <li>
              <b className="text-ink font-medium">Everything is logged.</b>{" "}
              Edits made by the AI appear in the website's hub chat as “Edited
              from Claude” or “Edited from ChatGPT”.
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
