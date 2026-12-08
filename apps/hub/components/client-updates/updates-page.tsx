"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Copy, Mail, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";
import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";

import { useProjectId } from "@/hooks/use-repo";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { ConfirmDialog } from "@/components/ds/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ds/ui/data-table";
import { EmptyState, Progress } from "@/components/ds/ui/misc";
import { isAdminUser } from "@/lib/authz-shared";
import { handleCmsError } from "@/lib/trpc-errors";

import { useCopyForAi } from "./copy-for-ai";
import { UpdateEditorDialog } from "./update-editor-dialog";

type Row = RouterOutputs["clientUpdates"]["list"][number];

const formatDate = (d: Date | string) =>
  new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Pages from us to the client: notes, comparisons and questions they answer. */
export function UpdatesPage() {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const isAdmin = isAdminUser(useCurrentUser().data?.user ?? null);
  const list = useQuery(trpc.clientUpdates.list.queryOptions({ projectId }));
  // null = closed, "new" = create, otherwise the id being edited.
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [reminding, setReminding] = useState<Row | null>(null);
  const copyForAi = useCopyForAi();

  const remove = useMutation(
    trpc.clientUpdates.remove.mutationOptions({
      onSuccess: () => {
        toast.success("Update deleted.");
        void queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.list.queryKey({ projectId }) });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't delete the update.")),
    })
  );

  const remind = useMutation(
    trpc.clientUpdates.remind.mutationOptions({
      onSuccess: ({ sentTo }) => toast.success(`Reminder sent to ${sentTo}.`),
      onError: (e) => toast.error(handleCmsError(e, "Couldn't send the reminder.")),
    })
  );

  const columns: Column<Row>[] = [
    {
      key: "title",
      header: "Title",
      width: "minmax(220px, 2fr)",
      cell: (r) => <span className="truncate font-medium text-ink">{r.title}</span>,
    },
    {
      key: "progress",
      header: "Answers",
      width: "minmax(180px, 1fr)",
      cell: (r) =>
        r.total === 0 ? (
          <span className="text-dim">Info only</span>
        ) : r.answered === r.total ? (
          <Badge tone="success" dot>
            All {r.total} answered
          </Badge>
        ) : r.completedAt ? (
          <Badge tone="success" dot>
            Done · {r.answered} of {r.total} answered
          </Badge>
        ) : (
          <div className="flex items-center gap-3">
            <Progress value={(r.answered / r.total) * 100} className="w-20" />
            <span>
              {r.answered} of {r.total}
            </span>
          </div>
        ),
    },
    {
      key: "date",
      header: "Last saved",
      width: "130px",
      cell: (r) => (r.answeredAt ? formatDate(r.answeredAt) : "—"),
    },
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "",
            width: "160px",
            align: "end" as const,
            cell: (r: Row) => (
              <div className="flex gap-1">
                <IconAction
                  label="Copy for AI"
                  onClick={() =>
                    void copyForAi.copy(queryClient.fetchQuery(trpc.clientUpdates.get.queryOptions({ projectId, id: r.id })))
                  }
                >
                  <Copy className="size-3.5" />
                </IconAction>
                <IconAction label="Email the owner a reminder" onClick={() => setReminding(r)}>
                  <Mail className="size-3.5" />
                </IconAction>
                <IconAction label="Edit" onClick={() => setEditing(r.id)}>
                  <Pencil className="size-3.5" />
                </IconAction>
                <IconAction label="Delete" onClick={() => setDeleting(r)}>
                  <Trash2 className="size-3.5" />
                </IconAction>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Updates"
        description="Notes and questions from our team about your website and listings. Open one, answer what you can and save. You can come back any time."
        actions={
          isAdmin && (
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              New update
            </Button>
          )
        }
      />
      <Card className="overflow-hidden">
        {list.isPending ? (
          <Skeleton className="m-6 h-[100px]" />
        ) : (
          <DataTable
            columns={columns}
            rows={list.data ?? []}
            rowKey={(r) => r.id}
            onRowClick={(r) => router.push(`/settings/updates/${r.id}`)}
            minWidth={560}
            empty={
              <EmptyState
                icon={<ClipboardList className="size-5" />}
                title="No updates yet"
                text="When we need details from you, or have something to share about your site, it shows up here."
              />
            }
          />
        )}
      </Card>

      {editing && (
        <UpdateEditorDialog
          key={editing}
          projectId={projectId}
          id={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={<>Delete &ldquo;{deleting?.title}&rdquo;?</>}
        description="The update and every answer in it are removed for everyone on this project."
        confirmLabel="Delete update"
        danger
        onConfirm={() => deleting && remove.mutate({ projectId, id: deleting.id })}
      />
      <ConfirmDialog
        open={!!reminding}
        onOpenChange={(open) => !open && setReminding(null)}
        title={<>Send a reminder for &ldquo;{reminding?.title}&rdquo;?</>}
        description="Emails the project owner a link to this update and adds it to their notifications. Only admins see this."
        confirmLabel="Send reminder"
        onConfirm={() => reminding && remind.mutate({ projectId, id: reminding.id })}
      />
    </div>
  );
}

/** Row action: stops the row click from opening the update. */
function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-8 place-items-center rounded-control text-dim hover:bg-subtle hover:text-ink"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}
