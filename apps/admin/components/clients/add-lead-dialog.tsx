"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { queryClient, useTRPC } from "@workspace/trpc/client";
import {
  LEAD_TRACKER_STATUS_META,
  LEAD_TRACKER_STATUSES,
  type LeadTrackerStatus,
} from "@workspace/trpc/lib/lead-tracker/shared";

const STATUS_ITEMS = LEAD_TRACKER_STATUSES.filter((s) => s !== "hidden").map(
  (value) => ({ value, label: LEAD_TRACKER_STATUS_META[value].label })
);

/** Mounted only while open, so every open starts clean. */
export const AddLeadDialog = ({
  categories,
  onClose,
  onAdded,
}: {
  categories: string[];
  onClose: () => void;
  onAdded: (placeId: string) => void;
}) => {
  const trpc = useTRPC();
  const [text, setText] = useState("");
  // Google is only asked when Search is pressed: every search costs a call.
  const [query, setQuery] = useState("");
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [category, setCategory] = useState(categories[0] ?? "");
  const [status, setStatus] = useState<LeadTrackerStatus>("new");

  const results = useQuery({
    ...trpc.leadTracker.searchPlaces.queryOptions({ query }),
    enabled: query.length >= 2,
    staleTime: Infinity,
    retry: false,
  });

  const add = useMutation(
    trpc.leadTracker.add.mutationOptions({
      onSuccess: (result) => {
        queryClient.invalidateQueries({
          queryKey: trpc.leadTracker.list.queryKey(),
        });
        toast.success(
          result.existed ? "Already in Lead Tracker" : "Lead added"
        );
        onAdded(result.placeId);
      },
      onError: (error) => toast.error(error.message),
    })
  );

  const categoryItems = categories.map((value) => ({ value, label: value }));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a lead</DialogTitle>
          <DialogDescription>
            Find the business on Google. It is saved to Lead Tracker, so it
            shows in the Agency app too.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPlaceId(null);
            setQuery(text.trim());
          }}
        >
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="add-lead-query">
              Business name or Google place id
            </Label>
            <Input
              id="add-lead-query"
              autoFocus
              placeholder="Bunny's Donuts Jacksonville"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={text.trim().length < 2}
            isLoading={results.isFetching}
          >
            <Search /> Search
          </Button>
        </form>

        {results.isFetching ? (
          <Skeleton className="h-24 rounded-lg" />
        ) : results.error ? (
          <p className="text-destructive text-sm">{results.error.message}</p>
        ) : results.data && results.data.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Google found nothing for &ldquo;{query}&rdquo;. Try adding the city.
          </p>
        ) : results.data ? (
          <ul
            role="listbox"
            aria-label="Google results"
            className="max-h-64 divide-y overflow-y-auto rounded-lg border"
          >
            {results.data.map((place) => (
              <li
                key={place.placeId}
                role="option"
                aria-selected={placeId === place.placeId}
              >
                <button
                  type="button"
                  onClick={() => setPlaceId(place.placeId)}
                  className={cn(
                    "hover:bg-muted/50 flex w-full flex-col px-3 py-2 text-left transition-colors",
                    placeId === place.placeId && "bg-muted"
                  )}
                >
                  <span className="text-sm font-medium">{place.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {place.address ?? "No address"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <Label>Category</Label>
            {categoryItems.length > 0 ? (
              <Select
                items={categoryItems}
                value={category}
                onValueChange={(value) => value && setCategory(value)}
              >
                <SelectTrigger className="w-full capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryItems.map((item) => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      className="capitalize"
                    >
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                aria-label="Category"
                placeholder="restaurant"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label>Status</Label>
            <Select
              items={STATUS_ITEMS}
              value={status}
              onValueChange={(value) =>
                value && setStatus(value as LeadTrackerStatus)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!placeId || !category.trim()}
            isLoading={add.isPending}
            onClick={() =>
              placeId &&
              add.mutate({ placeId, category: category.trim(), status })
            }
          >
            Add lead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
