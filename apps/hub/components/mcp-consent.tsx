"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTRPC } from "@workspace/trpc/client";
import type { McpProject } from "@workspace/trpc/lib/cms/mcp-shared";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { logos } from "@workspace/ui/lib/company";

import { Loader } from "@/components/icon";

type Props = {
  clientName: string;
  returnTo: string;
  state: string;
  cancelUrl: string;
  projects: McpProject[] | null;
  userEmail: string;
};

/** Which AI app is asking, from the OAuth client's registered name. */
const clientKind = (name: string): "claude" | "chatgpt" | "other" =>
  /claude|anthropic/i.test(name) ? "claude" : /chatgpt|openai/i.test(name) ? "chatgpt" : "other";

function ClientIcon({ kind }: { kind: ReturnType<typeof clientKind> }) {
  if (kind === "claude") {
    // Claude's starburst mark on its coral tile.
    return (
      <span className="flex size-11 items-center justify-center rounded-xl bg-[#D97757]" aria-label="Claude">
        <svg viewBox="0 0 24 24" className="size-6 fill-white" aria-hidden="true">
          <path d="M12 2.2c.5 0 .9.4 1 .9l.6 5.1 2.9-4.3a1 1 0 0 1 1.7.9l-1.6 4.9 4.4-2.6a1 1 0 0 1 1.2 1.6l-3.9 3.3 5.1.6a1 1 0 0 1 0 2l-5.1.6 3.9 3.3a1 1 0 0 1-1.2 1.6l-4.4-2.6 1.6 4.9a1 1 0 0 1-1.7.9l-2.9-4.3-.6 5.1a1 1 0 0 1-2 0l-.6-5.1-2.9 4.3a1 1 0 0 1-1.7-.9l1.6-4.9-4.4 2.6a1 1 0 0 1-1.2-1.6l3.9-3.3-5.1-.6a1 1 0 0 1 0-2l5.1-.6-3.9-3.3a1 1 0 0 1 1.2-1.6l4.4 2.6-1.6-4.9a1 1 0 0 1 1.7-.9l2.9 4.3.6-5.1c.1-.5.5-.9 1-.9Z" />
        </svg>
      </span>
    );
  }
  if (kind === "chatgpt") {
    // OpenAI's knot mark.
    return (
      <span className="flex size-11 items-center justify-center rounded-xl bg-black text-white" aria-label="ChatGPT">
        <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
          <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6 6 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.52 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07Zm-9.02 12.61a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5Zm-9.66-4.12a4.47 4.47 0 0 1-.54-3.01l.14.09 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.87Zm16.6 3.86-5.83-3.39L15.12 7.2a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.65Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.78a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68l-.01 6.72Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5Z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="bg-muted text-foreground flex size-11 items-center justify-center rounded-xl" aria-label={clientName(kind)}>
      <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
        <path d="M12 2l1.8 5.6L19.5 9.4l-5.7 1.8L12 17l-1.8-5.8L4.5 9.4l5.7-1.8L12 2Zm6.5 11 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6ZM5 14l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" />
      </svg>
    </span>
  );
}
const clientName = (kind: ReturnType<typeof clientKind>) => (kind === "other" ? "AI app" : kind);

export function McpConsent({ clientName: name, returnTo, state, cancelUrl, projects, userEmail }: Props) {
  const trpc = useTRPC();
  const approve = useMutation(trpc.mcp.approve.mutationOptions());
  const busy = approve.isPending || approve.isSuccess;
  const kind = clientKind(name);
  // Everything ticked by default; untick a site to keep it away from the AI.
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set((projects ?? []).map((project) => project.id))
  );
  const total = projects?.length ?? 0;
  const noneSelected = total > 0 && selected.size === 0;
  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        {/* Hub → AI app: what is being connected to what. */}
        <div className="flex items-center gap-3">
          <img src={logos.default} alt="Client Hub" className="size-11 rounded-xl object-cover" />
          <svg viewBox="0 0 24 24" className="text-muted-foreground size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
          <ClientIcon kind={kind} />
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Connect {name}</h1>
          <p className="text-muted-foreground text-sm">
            {name} wants to edit your websites through Content Pilot. It will see a live preview, make changes you ask for, and publish only when you say so.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">Websites it can edit</p>
          {total > 1 && (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
              onClick={() =>
                setSelected(selected.size === total ? new Set() : new Set(projects!.map((p) => p.id)))
              }
            >
              {selected.size === total ? "Deselect all" : "Select all"}
            </button>
          )}
        </div>
        {projects === null ? (
          <p className="text-muted-foreground text-sm">
            Could not load your websites right now. You can still connect; they will appear in the AI app.
          </p>
        ) : projects.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No websites on this account have AI editing enabled yet. You can still connect; sites appear once their plan includes AI chat.
          </p>
        ) : (
          <ul className="divide-border divide-y rounded-md border text-sm">
            {projects.map((project) => {
              const checked = selected.has(project.id);
              return (
                <li key={project.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => toggle(project.id, value === true)}
                      aria-label={`Allow ${name} to edit ${project.name}`}
                    />
                    <span className={`truncate ${checked ? "" : "text-muted-foreground line-through"}`}>
                      {project.name}
                    </span>
                    <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                      {project.canPublish ? "Edit + publish" : "Edit only"}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-muted-foreground text-xs">
          {total > 0
            ? `Unticked websites stay invisible to ${name}, even if you add more later. `
            : ""}
          Signed in as {userEmail}.
        </p>
      </div>

      {approve.isError && (
        <p className="text-destructive text-sm" role="alert">
          {approve.error.message}
        </p>
      )}

      <div className="flex gap-2">
        <Button
          onClick={() =>
            approve.mutate(
              {
                returnTo,
                state,
                // Only send an allowlist when the user narrowed the list; the
                // "could not load" case grants whatever the hub lists.
                ...(projects && selected.size < total ? { projectIds: [...selected] } : {}),
              },
              { onSuccess: ({ redirectTo }) => window.location.assign(redirectTo) }
            )
          }
          disabled={busy || noneSelected}
        >
          Allow
          {busy && <Loader className="size-4 animate-spin" />}
        </Button>
        <a href={cancelUrl} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </a>
      </div>
    </div>
  );
}
