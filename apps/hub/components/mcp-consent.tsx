"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTRPC } from "@workspace/trpc/client";
import {
  mcpExclusionText,
  mcpNoProjectsText,
  type McpExcludedProject,
  type McpProject,
} from "@workspace/trpc/lib/cms/mcp-shared";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { logos } from "@workspace/ui/lib/company";

import { Loader } from "@/components/icon";
import { AiMark, aiClientKind } from "@/components/mcp/ai-marks";

type Props = {
  clientName: string;
  returnTo: string;
  state: string;
  cancelUrl: string;
  projects: McpProject[] | null;
  /** Visible websites the connector will not expose, with the reason. */
  excluded?: McpExcludedProject[];
  userEmail: string;
};

export function McpConsent({
  clientName: name,
  returnTo,
  state,
  cancelUrl,
  projects,
  excluded = [],
  userEmail,
}: Props) {
  const trpc = useTRPC();
  const approve = useMutation(trpc.mcp.approve.mutationOptions());
  const busy = approve.isPending || approve.isSuccess;
  const kind = aiClientKind(name);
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
          <AiMark kind={kind} />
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
          <div className="flex flex-col gap-2 text-sm" data-testid="mcp-consent-empty">
            {excluded.length ? (
              <>
                <p className="text-muted-foreground">
                  None of your websites can be edited by {name} yet:
                </p>
                <ul className="divide-border divide-y rounded-md border">
                  {excluded.map((project) => (
                    <li key={project.id} className="px-3 py-2">
                      {mcpExclusionText(project)}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-xs">
                  You can still connect; a website appears in {name} as soon as this is fixed.
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">{mcpNoProjectsText(userEmail)}</p>
            )}
          </div>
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
        {total > 0 && excluded.length > 0 && (
          <ul className="text-muted-foreground flex flex-col gap-1 text-xs" data-testid="mcp-consent-excluded">
            {excluded.map((project) => (
              <li key={project.id}>Not available: {mcpExclusionText(project)}</li>
            ))}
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
