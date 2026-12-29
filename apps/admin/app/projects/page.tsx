"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict } from "date-fns";
import { ExternalLink, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { Content } from "@/components/content-admin";
import { StatusBadge } from "@/components/status-badge";

type Project = RouterOutputs["adminProjects"]["list"][number];

const HOUR = 3_600_000;
const PRESETS = [
  { label: "1 hour", ms: HOUR },
  { label: "1 day", ms: 24 * HOUR },
  { label: "7 days", ms: 7 * 24 * HOUR },
  { label: "30 days", ms: 30 * 24 * HOUR },
] as const;

/** `<input type="datetime-local">` value for a date, in the browser's time zone. */
const toLocalInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

/** Re-renders every 30 s so countdowns and expired grants update on their own. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export default function AdminProjectsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(trpc.adminProjects.list.queryOptions());
  const [query, setQuery] = useState("");
  const [granting, setGranting] = useState<Project | null>(null);
  const now = useNow();

  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.adminProjects.list.queryKey() });

  const end = useMutation(
    trpc.adminProjects.endFullAccess.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Full access ended.");
      },
      onError: (e) => toast.error(e.message),
    })
  );

  const activeUntil = (p: Project) =>
    p.fullAccessUntil && new Date(p.fullAccessUntil).getTime() > now ? new Date(p.fullAccessUntil) : null;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = data ?? [];
    const matched = q
      ? all.filter((p) =>
          [p.name, p.slug, p.websiteUrl, p.owner?.name, p.owner?.email].some((v) => v?.toLowerCase().includes(q))
        )
      : all;
    // Running grants first, so nothing is left on by accident.
    return [...matched].sort((a, b) => Number(!!b.fullAccessUntil) - Number(!!a.fullAccessUntil));
  }, [data, query]);

  const activeCount = (data ?? []).filter((p) => activeUntil(p)).length;

  return (
    <Content>
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
        <span className="text-num text-muted-foreground text-xs">{data?.length || ""}</span>
        {activeCount > 0 && (
          <StatusBadge tone="violet" dot>
            {activeCount} with full access
          </StatusBadge>
        )}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects or owners"
            className="h-8 pl-8 text-sm"
          />
        </div>
      </div>

      <p className="text-muted-foreground mb-4 max-w-2xl text-sm">
        Full access gives a project every website feature until the time you pick, for everyone in it. It
        turns itself off at that time. Loyalty keeps its own plan.
      </p>

      {isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !rows.length ? (
        <p className="text-muted-foreground py-12 text-center text-sm">
          {query ? "No project matches." : "No projects yet."}
        </p>
      ) : (
        <div className="bg-card overflow-x-auto rounded-2xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Full access</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => {
                const until = activeUntil(p);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="max-w-[280px]">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      {p.websiteUrl ? (
                        <a
                          href={p.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground hover:text-foreground inline-flex max-w-full items-center gap-1 truncate text-xs"
                        >
                          {p.websiteUrl.replace(/^https?:\/\//, "")}
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground block truncate text-xs">/{p.slug}</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[220px]">
                      {p.owner ? (
                        <>
                          <span className="block truncate text-sm">{p.owner.name}</span>
                          <span className="text-muted-foreground block truncate text-xs">{p.owner.email}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground text-sm">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{p.planLabel ?? "—"}</TableCell>
                    <TableCell>
                      {until ? (
                        <div className="flex flex-col gap-0.5">
                          <StatusBadge tone="violet" dot className="self-start">
                            Until {format(until, "MMM d, h:mm a")}
                          </StatusBadge>
                          <span className="text-muted-foreground text-xs">
                            {formatDistanceToNowStrict(until)} left{p.fullAccessBy ? ` · by ${p.fullAccessBy}` : ""}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">Off</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1.5">
                        {until ? (
                          <>
                            <Button variant="outline" size="sm" onClick={() => setGranting(p)}>
                              Extend
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={end.isPending && end.variables?.projectId === p.id}
                              onClick={() => end.mutate({ projectId: p.id })}
                            >
                              End now
                            </Button>
                          </>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setGranting(p)}>
                            Give full access
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {granting && (
        <GrantDialog
          project={granting}
          currentUntil={activeUntil(granting)}
          onClose={() => setGranting(null)}
          onSaved={() => {
            refresh();
            setGranting(null);
          }}
        />
      )}
    </Content>
  );
}

const GrantDialog = ({
  project,
  currentUntil,
  onClose,
  onSaved,
}: {
  project: Project;
  currentUntil: Date | null;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const trpc = useTRPC();
  // Presets count from the current end when extending, else from now.
  const base = currentUntil?.getTime() ?? Date.now();
  const [preset, setPreset] = useState<number | null>(PRESETS[1].ms);
  const [custom, setCustom] = useState(() => toLocalInput(new Date(base + PRESETS[1].ms)));

  const until = preset !== null ? new Date(base + preset) : custom ? new Date(custom) : null;
  const valid = !!until && !Number.isNaN(until.getTime()) && until.getTime() > Date.now() + 60_000;

  const grant = useMutation(
    trpc.adminProjects.grantFullAccess.mutationOptions({
      onSuccess: ({ fullAccessUntil }) => {
        toast.success(`Full access until ${format(new Date(fullAccessUntil), "MMM d, h:mm a")}.`);
        onSaved();
      },
      onError: (e) => toast.error(e.message),
    })
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{currentUntil ? "Extend full access" : "Give full access"}</DialogTitle>
          <DialogDescription>
            {project.name} gets every website feature until this time, for everyone in the project. Then it goes
            back to {project.planLabel ?? "its plan"} on its own.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-4 gap-2">
            {PRESETS.map((p) => (
              <Button
                key={p.label}
                type="button"
                variant="outline"
                size="sm"
                className={cn(preset === p.ms && "border-foreground bg-accent")}
                onClick={() => {
                  setPreset(p.ms);
                  setCustom(toLocalInput(new Date(base + p.ms)));
                }}
              >
                {currentUntil ? `+${p.label}` : p.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="full-access-until">Ends</Label>
            <Input
              id="full-access-until"
              type="datetime-local"
              value={custom}
              min={toLocalInput(new Date())}
              onChange={(e) => {
                setPreset(null);
                setCustom(e.target.value);
              }}
            />
            {until && valid && (
              <p className="text-muted-foreground text-xs">
                Ends {format(until, "EEE, MMM d 'at' h:mm a")} ({formatDistanceToNowStrict(until)} from now)
              </p>
            )}
            {until && !valid && <p className="text-destructive text-xs">Pick a time in the future.</p>}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid || grant.isPending}
            onClick={() => until && grant.mutate({ projectId: project.id, until })}
          >
            {currentUntil ? "Extend" : "Give full access"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
