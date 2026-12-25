"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { cn } from "@workspace/ui/lib/utils";

import {
  LEAD_TRACKER_STATUS_META,
  LEAD_TRACKER_STATUSES,
  type LeadTrackerStatus,
} from "@workspace/trpc/lib/lead-tracker/shared";

import { StatusBadge } from "@/components/status-badge";

import { useUpdateLead } from "./use-update-lead";

export const LeadStatusBadge = ({ status }: { status: string }) => {
  const meta = LEAD_TRACKER_STATUS_META[status as LeadTrackerStatus];
  return (
    <StatusBadge tone={meta?.tone ?? "gray"} dot>
      {meta?.label ?? status}
    </StatusBadge>
  );
};

/** The status pill as a menu: pick another status and it saves. */
export const StatusSelect = ({
  placeId,
  name,
  status,
  className,
}: {
  placeId: string;
  name: string;
  status: string;
  className?: string;
}) => {
  const update = useUpdateLead();
  const [confirmHide, setConfirmHide] = useState(false);

  const save = (next: LeadTrackerStatus) =>
    update.mutate({ placeId, patch: { status: next } });

  const pick = (next: string) => {
    if (next === status) return;
    if (next === "hidden") return setConfirmHide(true);
    save(next as LeadTrackerStatus);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Status of ${name}`}
              className={cn("-ml-2 px-2", className)}
            />
          }
        >
          <LeadStatusBadge status={status} />
          <ChevronDown className="text-muted-foreground size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuRadioGroup value={status} onValueChange={pick}>
            {LEAD_TRACKER_STATUSES.map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                <LeadStatusBadge status={value} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {confirmHide && (
        <AlertDialog
          open
          onOpenChange={(open) => !open && setConfirmHide(false)}
        >
          <AlertDialogContent className="md:max-w-96">
            <AlertDialogHeader className="gap-0">
              <AlertDialogTitle className="text-base">
                Hide {name}?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs">
                Hidden leads drop out of the list here, in Lead Finder and in
                the Agency app. Filter by Status › Hidden to bring one back.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <Button
                onClick={() => {
                  save("hidden");
                  setConfirmHide(false);
                }}
              >
                Hide lead
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
};
