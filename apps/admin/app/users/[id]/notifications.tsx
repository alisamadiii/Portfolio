"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Loader, Send } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";

import { useTRPC } from "@workspace/trpc/client";

const ACCOUNT = "account";

/**
 * Notification tester: sends any hub notification variation (built from its
 * sample data) to this one user, then shows whether their hub is listening
 * and what landed in their bell. Never fans out to a project's other members;
 * no email or SMS.
 */
export const Notifications = () => {
  const { id: userId } = useParams<{ id: string }>();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [attach, setAttach] = useState(ACCOUNT);
  const [sendingAll, setSendingAll] = useState(false);

  const templates = useQuery(trpc.notifications.adminTemplates.queryOptions());
  const projects = useQuery(trpc.notifications.adminProjects.queryOptions({ userId }));
  const status = useQuery(trpc.notifications.adminStatus.queryOptions({ userId }, { refetchInterval: 5000 }));
  const recent = useQuery(trpc.notifications.adminList.queryOptions({ userId }, { refetchInterval: 5000 }));

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.notifications.adminStatus.queryKey({ userId }) }),
      queryClient.invalidateQueries({ queryKey: trpc.notifications.adminList.queryKey({ userId }) }),
    ]);
  const send = useMutation(trpc.notifications.adminSend.mutationOptions({ onSettled: refresh }));
  const projectId = attach === ACCOUNT ? null : attach;

  const sendOne = (key: string, label: string) =>
    send.mutate(
      { userId, key: key as never, projectId },
      {
        onSuccess: () => toast.success(`Sent: ${label}`),
        onError: (e) => toast.error(e.message),
      }
    );

  const sendAll = async () => {
    setSendingAll(true);
    try {
      for (const t of templates.data ?? []) {
        await send.mutateAsync({ userId, key: t.key, projectId });
        await new Promise((r) => setTimeout(r, 300));
      }
      toast.success(`Sent all ${templates.data?.length ?? 0} variations`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setSendingAll(false);
    }
  };

  const liveTabs = status.data?.liveTabs ?? 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Test notifications</CardTitle>
          <CardDescription>
            Only this user receives these (never the rest of a project). In-app bell only: no email or SMS.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Badge variant={liveTabs > 0 ? "default" : "secondary"}>
              {liveTabs > 0 ? `Live: ${liveTabs} tab${liveTabs === 1 ? "" : "s"} open` : "Not connected"}
            </Badge>
            <span className="text-muted-foreground">{status.data?.unread ?? 0} unread</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Select
              items={[
                { value: ACCOUNT, label: "Account (no project)" },
                ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name })),
              ]}
              value={attach}
              onValueChange={(v) => setAttach(String(v))}
            >
              <SelectTrigger className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ACCOUNT}>Account (no project)</SelectItem>
                {(projects.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={sendAll} disabled={sendingAll || !templates.data?.length}>
              {sendingAll ? <Loader className="animate-spin" /> : <Send />}
              Send all
            </Button>
          </div>

          <div className="divide-y rounded-md border">
            {(templates.data ?? []).map((t) => (
              <div key={t.key} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{t.label}</span>
                    <code className="text-xs text-muted-foreground">{t.key}</code>
                  </div>
                  <p className="truncate text-sm">{t.title}</p>
                  {t.body && <p className="truncate text-xs text-muted-foreground">{t.body}</p>}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sendingAll || (send.isPending && send.variables?.key === t.key)}
                  onClick={() => sendOne(t.key, t.label)}
                >
                  Send
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Their recent notifications</CardTitle>
          <CardDescription>The last 20 in this user&apos;s bell. Refreshes every 5 seconds.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.data?.length ? (
            <div className="divide-y rounded-md border">
              {recent.data.map((n) => (
                <div key={n.id} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{n.title}</span>
                  <span className="hidden w-40 truncate text-muted-foreground sm:block">{n.projectName ?? "Account"}</span>
                  <span className="w-28 text-right text-muted-foreground">
                    {formatDistanceToNowStrict(new Date(n.createdAt), { addSuffix: true })}
                  </span>
                  <Badge variant={n.readAt ? "secondary" : "default"}>{n.readAt ? "Read" : "Unread"}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No notifications yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
