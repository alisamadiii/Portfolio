"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";

import { Check, HelpCircle, X } from "@/components/icon";
import { DocsLink } from "@/components/ds/ui/docs-link";

/**
 * "Learn about AI" button in the chat header. Opens a plain-language guide to
 * what the editing AI can and cannot do, so clients know how to phrase
 * requests. The chat has the same control as the MCP connector (2026-12-05);
 * the only real limits left are the content-pilot denylist (secrets, config)
 * and that the AI cannot see images.
 */
export function AiInfoDialog() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ml-auto h-7 gap-1.5 px-2 text-muted-foreground text-[12px]"
        onClick={() => setOpen(true)}
      >
        <HelpCircle className="size-3.5" />
        Learn about AI
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>How the AI editor works</DialogTitle>
            <DialogDescription>
              Describe the change you want in plain words. The AI finds the
              right spot in your site and edits it, and you watch the preview
              update live. Here is what it does well and where it needs a hand.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 text-[13px] leading-relaxed">
            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 font-semibold">
                <Check className="size-4 text-emerald-500" />
                What it can do
              </h3>
              <ul className="space-y-1.5 text-muted-foreground">
                <li>Change text, headings, buttons and labels anywhere.</li>
                <li>Add new pages, redesign a page, or restyle the whole site.</li>
                <li>Add, remove or reorder sections and list items.</li>
                <li>Add new entries: a team member, a writing, a resource.</li>
                <li>Swap colors, spacing and styling on what you point to.</li>
                <li>
                  Place an image you upload. Click an element in the preview
                  first to tell the AI exactly where to work.
                </li>
                <li>
                  Publish for you when you ask, same as the Publish button, or
                  end the session when you tell it to.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 font-semibold">
                <X className="size-4 text-red-500" />
                What it cannot do
              </h3>
              <ul className="space-y-1.5 text-muted-foreground">
                <li>
                  <span className="font-medium text-foreground">
                    See your photos.
                  </span>{" "}
                  It cannot look at an image, so it cannot crop one or nudge a
                  face into frame. Upload an already-cropped image instead.
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    Change site settings or billing.
                  </span>{" "}
                  It edits your website, never your hub account, secrets or
                  server configuration.
                </li>
              </ul>
              <p className="text-muted-foreground">
                Changed your mind? Ask it to put something back and it reverts
                those files to the live version, or use the Changes button in
                the header.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold">
                Prefer Claude, ChatGPT or Gemini? (recommended)
              </h3>
              <p className="text-muted-foreground">
                Connect the AI you already use through our MCP server. Same
                website, same live preview, same control, with a stronger model
                doing the work. Nothing goes live until you publish.{" "}
                <Link
                  href="/mcp-servers"
                  className="text-coral-text font-medium hover:underline"
                >
                  Set up MCP servers
                </Link>
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold">Getting the best result</h3>
              <ul className="space-y-1.5 text-muted-foreground">
                <li>Click the element you mean before you type.</li>
                <li>One clear change per message beats a long list.</li>
                <li>
                  Name the page or section when the element is not on screen.
                </li>
              </ul>
            </section>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">
              <DocsLink path="client-hub/ai-editing">Read the full guide</DocsLink>
            </span>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              Got it
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
