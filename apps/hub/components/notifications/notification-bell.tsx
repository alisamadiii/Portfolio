"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Bell, ClipboardList, CreditCard, Gauge, MessageCircle, Rocket, ShoppingBag, Star, User as UserIcon, UserPlus, Users } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { useTRPC } from "@workspace/trpc/client";
import { notificationIcon, type NotificationIcon, type NotificationItem } from "@workspace/trpc/lib/notifications/types";
import { cn } from "@workspace/ui/lib/utils";

import { selectProject } from "@/app/actions/workspace";
import { useProjectId } from "@/components/workspace-provider";
import { EmptyState, IconTile, LetterTile } from "@/components/ds/ui/misc";
import { useNotificationStream } from "@/hooks/use-notification-stream";

const ICONS: Record<NotificationIcon, typeof Bell> = {
  "user-plus": UserPlus,
  "message-circle": MessageCircle,
  user: UserIcon,
  "credit-card": CreditCard,
  star: Star,
  rocket: Rocket,
  gauge: Gauge,
  users: Users,
  "shopping-bag": ShoppingBag,
  clipboard: ClipboardList,
  bell: Bell,
};

/**
 * Top-bar bell: every notification for the account and all of the person's
 * projects in one list, live over the api's notifications stream. A row from
 * another project switches the workspace to it before opening its link.
 */
export function NotificationBell({ className }: { className?: string }) {
  useNotificationStream();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const currentProjectId = useProjectId();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  const unread = useQuery(trpc.notifications.unreadCount.queryOptions()).data ?? 0;
  const list = useInfiniteQuery(
    trpc.notifications.list.infiniteQueryOptions(
      {},
      { getNextPageParam: (page) => page.nextCursor, enabled: open }
    )
  );
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.notifications.pathKey() });
  const markRead = useMutation(trpc.notifications.markRead.mutationOptions({ onSettled: refresh }));
  const markAllRead = useMutation(trpc.notifications.markAllRead.mutationOptions({ onSettled: refresh }));

  const openItem = (item: NotificationItem) => {
    if (!item.readAt) markRead.mutate({ ids: [item.id] });
    setOpen(false);
    const href = item.href || "/";
    if (item.projectId && item.projectId !== currentProjectId) {
      startTransition(() => selectProject(item.projectId!, href));
    } else if (item.href) {
      router.push(item.href);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            className={cn(
              "relative inline-flex size-9 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral",
              className
            )}
          />
        }
      >
        <Bell className="size-[18px]" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-semibold leading-none text-ink"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] max-w-[calc(100vw-2rem)] gap-0 p-0">
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <span className="text-sm font-semibold text-ink">Notifications</span>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="text-[13px] font-medium text-coral-text hover:underline disabled:opacity-60"
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-[60vh] overflow-y-auto border-t border-divider">
          {list.isPending ? (
            <p className="px-4 py-6 text-[13px] text-dim">Loading…</p>
          ) : list.isError ? (
            <p className="px-4 py-6 text-[13px] text-dim">Couldn&apos;t load notifications.</p>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="size-5" />}
              title="No notifications yet"
              text="New leads, chats, reviews, orders and billing updates show up here."
            />
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.id} className="border-b border-divider last:border-b-0">
                  <Row item={item} onOpen={() => openItem(item)} />
                </li>
              ))}
            </ul>
          )}
          {list.hasNextPage && (
            <button
              type="button"
              onClick={() => list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
              className="w-full border-t border-divider px-4 py-2.5 text-[13px] font-medium text-coral-text hover:bg-hover disabled:opacity-60"
            >
              {list.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Row({ item, onOpen }: { item: NotificationItem; onOpen: () => void }) {
  const Icon = ICONS[notificationIcon(item.type)];
  const when = formatDistanceToNowStrict(new Date(item.createdAt), { addSuffix: true });
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn("flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-hover", !item.readAt && "bg-subtle")}
    >
      {item.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- caller-provided image (logo, avatar)
        <img src={item.imageUrl} alt="" width={36} height={36} className="size-9 shrink-0 rounded-[8px] border border-line object-cover" />
      ) : item.projectId ? (
        <LetterTile name={item.projectName ?? "Project"} size={36} src={item.projectLogoUrl} />
      ) : (
        <IconTile tone="neutral" size={36}>
          <Icon className="size-[18px]" aria-hidden />
        </IconTile>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-ink">{item.title}</span>
        {item.body && <span className="line-clamp-2 text-[13px] text-dim">{item.body}</span>}
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-faint">
          {item.projectName && <span className="truncate">{item.projectName}</span>}
          {item.projectName && <span aria-hidden>·</span>}
          <span className="shrink-0">{when}</span>
        </span>
      </span>
      {!item.readAt && <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-coral" />}
    </button>
  );
}
