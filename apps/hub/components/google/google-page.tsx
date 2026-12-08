"use client";

import { MapPin } from "lucide-react";

import { Skeleton } from "@workspace/ui/components/skeleton";

import { EmptyState } from "@/components/ds/ui/misc";
import { handleCmsError } from "@/lib/trpc-errors";

import { ConnectFlow } from "./connect-flow";
import { GoogleFrame } from "./google-frame";
import { ReviewsTab } from "./reviews-tab";
import { SettingsTab } from "./settings-tab";
import { useGoogle } from "./shared";
import { WidgetTab } from "./widget-tab";

/**
 * Grow → Google. Connected (or still on the Apify scraper): business bar +
 * Reviews | Settings. Otherwise the Connect flow. /google/connect = Connect
 * step 2 again (Change business).
 */
export function GooglePage({ tab }: { tab: "reviews" | "settings" | "widget" | "connect" }) {
  const google = useGoogle();

  if (google.isPending) {
    return (
      <div className="flex flex-col gap-4 p-7">
        <Skeleton className="h-16 rounded-card" />
        <Skeleton className="h-20 rounded-card" />
        <Skeleton className="h-72 rounded-card" />
      </div>
    );
  }
  if (google.isError) {
    return (
      <EmptyState
        icon={<MapPin className="size-5" />}
        title="Couldn't load your Google reviews"
        text={handleCmsError(google.error, "Try again in a moment.")}
      />
    );
  }

  const data = google.data;
  if (tab === "connect") return <ConnectFlow data={data} change={!!data.connection} />;
  if (!data.connection && !data.apify) return <ConnectFlow data={data} />;
  return (
    <GoogleFrame data={data}>
      {tab === "settings" ? (
        <SettingsTab key={JSON.stringify(data.settings)} data={data} />
      ) : tab === "widget" ? (
        <WidgetTab data={data} />
      ) : (
        <ReviewsTab data={data} />
      )}
    </GoogleFrame>
  );
}
