"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { toast } from "sonner";

import { Checkbox } from "@workspace/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { useProjectId } from "@/hooks/use-repo";

import { Button } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { Loader } from "@/components/icon";
import { AiMark, aiClientKind } from "@/components/mcp/ai-marks";

type Connection = RouterOutputs["mcp"]["connections"][number];

const ago = (iso: string) => formatDistanceToNow(parseISO(iso), { addSuffix: true });

const websitesLabel = (connection: Connection) => {
  if (connection.allProjects) return "All your websites";
  const [first, ...rest] = connection.projects;
  if (!first) return "No websites";
  return rest.length ? `${first.name} +${rest.length}` : first.name;
};

/**
 * The AI apps (Claude, ChatGPT, Gemini, …) whose MCP access covers the focused
 * project. Each row is one OAuth grant on content-pilot: narrowing its
 * websites or disconnecting applies on the app's next call. Grants scoped to
 * other websites only show up on those projects.
 */
export function ConnectedApps() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const { data: connections } = useQuery(
    trpc.mcp.connections.queryOptions({ projectId }, { enabled: !!projectId })
  );
  const [editing, setEditing] = useState<Connection | null>(null);

  if (!connections?.length) return null;

  return (
    <Card>
      <CardHeader title="Connected apps" divided />
      <ul className="divide-divider divide-y">
        {connections.map((connection) => (
          <ConnectionRow
            key={connection.id}
            connection={connection}
            onEditWebsites={() => setEditing(connection)}
          />
        ))}
      </ul>
      <WebsitesDialog connection={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}

function ConnectionRow({
  connection,
  onEditWebsites,
}: {
  connection: Connection;
  onEditWebsites: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const revoke = useMutation(
    trpc.mcp.revoke.mutationOptions({
      onSuccess: () => {
        toast.success(`${connection.clientName} disconnected.`);
        queryClient.invalidateQueries({ queryKey: trpc.mcp.connections.queryKey() });
      },
      onError: (error) => toast.error(error.message),
    })
  );

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
      <AiMark kind={aiClientKind(connection.clientName)} className="size-9 rounded-lg" />
      <div className="flex min-w-0 flex-1 basis-[180px] flex-col gap-0.5">
        <p className="text-ink truncate text-sm font-medium">{connection.clientName}</p>
        <p className="text-dim text-[13px]">
          Connected {ago(connection.createdAt)} ·{" "}
          {connection.lastUsedAt ? `Last used ${ago(connection.lastUsedAt)}` : "Not used yet"}
        </p>
        <p className="text-dim truncate text-[13px]">Can edit: {websitesLabel(connection)}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={onEditWebsites} disabled={revoke.isPending}>
          Websites
        </Button>
        <Button
          size="sm"
          onClick={() => setConfirming(true)}
          disabled={revoke.isPending}
          icon={revoke.isPending ? <Loader className="size-3.5 animate-spin" /> : undefined}
        >
          Disconnect
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Disconnect ${connection.clientName}?`}
        description={`${connection.clientName} loses access to your websites right away. You can connect it again anytime from the app's connector settings.`}
        confirmLabel="Disconnect"
        danger
        onConfirm={() => revoke.mutate({ grantId: connection.id })}
      />
    </li>
  );
}

function WebsitesDialog({
  connection,
  onClose,
}: {
  connection: Connection | null;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // Everything the user can edit today; the connection's own list may be narrower.
  const { data: list } = useQuery({
    ...trpc.mcp.projects.queryOptions(),
    enabled: connection !== null,
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openedFor, setOpenedFor] = useState<number | null>(null);

  // Seed the ticks once per opened connection.
  if (connection && openedFor !== connection.id) {
    setOpenedFor(connection.id);
    setSelected(new Set(connection.projects.map((p) => p.id)));
  }
  if (!connection && openedFor !== null) setOpenedFor(null);

  const save = useMutation(
    trpc.mcp.setProjects.mutationOptions({
      onSuccess: () => {
        toast.success("Websites updated.");
        queryClient.invalidateQueries({ queryKey: trpc.mcp.connections.queryKey() });
        onClose();
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const projects = list?.projects ?? [];
  const total = projects.length;
  const name = connection?.clientName ?? "";

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Dialog open={connection !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Websites {name} can edit</DialogTitle>
          <DialogDescription>
            Unticked websites stay invisible to {name}. Changes apply on its next request.
          </DialogDescription>
        </DialogHeader>
        {!list ? (
          <div className="rounded-card bg-subtle h-24 animate-pulse" />
        ) : total === 0 ? (
          <p className="text-dim text-sm">None of your websites can be edited from an AI app right now.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {total > 1 && (
              <button
                type="button"
                className="text-dim hover:text-ink self-end text-xs underline-offset-2 hover:underline"
                onClick={() =>
                  setSelected(selected.size === total ? new Set() : new Set(projects.map((p) => p.id)))
                }
              >
                {selected.size === total ? "Deselect all" : "Select all"}
              </button>
            )}
            <ul className="divide-divider border-line max-h-[50vh] divide-y overflow-y-auto rounded-md border text-sm">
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
                      <span className={checked ? "text-ink truncate" : "text-dim truncate line-through"}>
                        {project.name}
                      </span>
                      <span className="text-dim ml-auto shrink-0 text-xs">
                        {project.canPublish ? "Edit + publish" : "Edit only"}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!connection || selected.size === 0 || save.isPending}
            icon={save.isPending ? <Loader className="size-3.5 animate-spin" /> : undefined}
            onClick={() =>
              connection &&
              save.mutate({
                grantId: connection.id,
                // All ticked = unrestricted, so websites added later show up too.
                projectIds: selected.size === total ? null : [...selected],
              })
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
