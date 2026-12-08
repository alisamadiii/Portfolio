import { useEffect, useState } from "react";
import { ClipboardCheck, Globe, Loader2, MapPin, Megaphone, Sparkles, Star } from "lucide-react";

import { LogoMark } from "../components/logo";
import { cn } from "../lib/cn";
import { fetchPlace } from "../lib/google/fetch-place";
import type { Place } from "../lib/google/place";
import { openReport } from "../lib/messages";
import { runAction, type ActionId } from "./actions";

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const ACTIONS: { id: ActionId; label: string; title: string; Icon: typeof Star }[] = [
  { id: "basic", label: "Basic", title: "Audit core profile details", Icon: ClipboardCheck },
  { id: "website", label: "Website", title: "Audit the website", Icon: Globe },
  { id: "ai", label: "AI", title: "AI audit and writing tools", Icon: Sparkles },
  { id: "rank", label: "Rank", title: "Check rank from another location", Icon: MapPin },
  { id: "review", label: "Review", title: "Audit the reviews", Icon: Star },
  { id: "post", label: "Post", title: "Audit the posts", Icon: Megaphone },
];

/** Categories + audit buttons for one business, under a Maps / Search listing. */
export function ListingBar({
  url,
  place: given,
  compact,
  expectName,
}: {
  url?: string;
  place?: Place | null;
  compact?: boolean;
  /** Heading on screen: data for a different business is stale and stays "Loading". */
  expectName?: string;
}) {
  const [place, setPlace] = useState<Place | null | undefined>(given ?? undefined);
  const [busy, setBusy] = useState<ActionId | null>(null);

  useEffect(() => {
    if (given !== undefined || !url) return;
    let live = true;
    fetchPlace(url).then((r) => {
      if (!live) return;
      if (r && expectName && !sameName(r.place.name, expectName)) return;
      setPlace(r?.place ?? null);
    });
    return () => {
      live = false;
    };
  }, [url, given, expectName]);

  async function act(id: ActionId) {
    if (!place || busy) return;
    setBusy(id);
    try {
      await runAction(id, place);
    } finally {
      setTimeout(() => setBusy(null), 1500);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2 text-[13px]", compact ? "py-1.5" : "py-2.5")}>
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-0.5 inline-flex h-[22px] items-center gap-1.5 text-xs font-medium text-dim">
          <span className="flex size-4 items-center justify-center rounded-[4px] bg-coral text-ink">
            <LogoMark className="size-2.5" />
          </span>
          Categories
        </span>
        {place === undefined && (
          <span className="inline-flex h-[22px] items-center gap-1.5 text-xs text-faint">
            <Loader2 className="size-3 animate-spin" /> Loading
          </span>
        )}
        {place === null && <span className="text-xs text-faint">Not found. Open the listing to load it.</span>}
        {place?.categories.map((c, i) => (
          <span
            key={c}
            className={cn(
              "inline-flex h-[22px] items-center gap-1 rounded px-2 text-xs font-medium",
              i === 0 ? "bg-coral-soft text-coral-deep" : "bg-badge-neutral text-ink-3"
            )}
            title={i === 0 ? "Primary category" : "Secondary category"}
          >
            {i === 0 && <Star className="size-3 fill-current" />}
            {c}
          </span>
        ))}
        {place && (
          <button
            type="button"
            onClick={() => openReport(`/categories?q=${encodeURIComponent(place.categories[0] ?? "")}`)}
            className="inline-flex h-[22px] items-center rounded px-2 text-xs font-medium text-coral-text hover:bg-coral-soft hover:text-coral-deep"
          >
            Find more
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {ACTIONS.map(({ id, label, title, Icon }) => (
          <button
            key={id}
            type="button"
            title={title}
            disabled={!place}
            onClick={() => act(id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-50"
          >
            {busy === id ? <Loader2 className="size-3.5 animate-spin" /> : <Icon className="size-3.5 text-ink-3" />}
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
