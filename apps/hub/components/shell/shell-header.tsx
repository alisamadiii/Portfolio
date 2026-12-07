"use client";

import { useRouter } from "next/navigation";

import { Button } from "@workspace/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";

import { useRepo } from "@/hooks/use-repo";

import { useCanvasEditor } from "@/components/canvas/canvas-editor-context";
import { SessionActions } from "@/components/canvas/session-actions";
import { UsageMeter } from "@/components/ds/layout/usage-meter";
import { ArrowLeft, Info, KeyRound, Settings } from "@/components/icon";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { User } from "@/components/user";

/**
 * Docked top bar. Left: back arrow (to the project's Home) + brand mark.
 * Right: guide, project settings (website URL, full access), preview env
 * variables (full access), user menu,
 * Invite (full access), Publish (content editor+). Images are attached in
 * the chat. Site settings (Domain / Speed / Billing) are routed pages under
 * the project, so there is no Settings tab here.
 */
export function ShellHeader({
  compact = false,
  onToggleDocs,
  onOpenProjectSettings,
  onOpenEnv,
}: {
  /** Phones: guide + environment buttons hidden, session actions in a menu. */
  compact?: boolean;
  onToggleDocs: () => void;
  /** Opens the website project settings dialog (website URL). */
  onOpenProjectSettings: () => void;
  /** Opens the preview's environment variables dialog. */
  onOpenEnv: () => void;
}) {
  const router = useRouter();
  const { projectId } = useCanvasEditor();
  const { myRole } = useRepo();
  const canManage = (myRole ?? "full-access") === "full-access";
  const leaveHref = "/";
  // No confirmation (Ali, 2026-12-07): back to the hub page the user came
  // from, or the project's home when the editor was opened directly.
  const leave = () => {
    // Client-side navigations keep the first load's referrer, so only an
    // outside referrer (another site) means "back" would leave the hub.
    let outside = false;
    try {
      outside = !!document.referrer && new URL(document.referrer).origin !== window.location.origin;
    } catch {
      outside = true;
    }
    if (!outside && window.history.length > 1) router.back();
    else router.push(leaveHref);
  };

  return (
    <header className="bg-background relative flex h-11 shrink-0 items-center gap-2 border-b px-2.5">
      {/* Left */}
      <div className="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Back to project"
          onClick={leave}
        >
          <ArrowLeft className="size-4" />
        </Button>
        <div className="flex items-center gap-2 px-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/agency-icon.png"
            alt=""
            className="size-5 rounded-md"
            width={20}
            height={20}
          />
          <span className="text-[13px] font-bold tracking-tight">Canvas</span>
        </div>
      </div>

      {/* Right */}
      <div className="ml-auto flex items-center gap-1.5">
        {/* AI intro dialog + its "?" button hidden for now: components/shell/ai-intro-dialog.tsx */}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggleDocs}
          aria-label="Open guide"
          className={cn(
            "text-muted-foreground hover:text-foreground",
            compact && "hidden"
          )}
        >
          <Info className="size-5" />
        </Button>
        {canManage && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onOpenProjectSettings}
            aria-label="Project settings"
            className="text-muted-foreground hover:text-foreground"
          >
            <Settings className="size-5" />
          </Button>
        )}
        {canManage && !compact && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onOpenEnv}
                  aria-label="Environment"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <KeyRound className="size-5" />
                </Button>
              }
            />
            <TooltipContent side="bottom">Environment</TooltipContent>
          </Tooltip>
        )}
        <UsageMeter projectId={projectId} className={cn("h-8", compact && "hidden")} />
        <NotificationBell className="size-8" />
        <User align="end" />
        <SessionActions compact={compact} />
      </div>
    </header>
  );
}
