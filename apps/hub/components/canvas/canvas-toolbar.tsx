"use client";

import { cn } from "@workspace/ui/lib/utils";

import {
  ExternalLink,
  Lock,
  Monitor,
  RotateCw,
  Smartphone,
  Tablet,
} from "@/components/icon";

export type CanvasDevice = "desktop" | "tablet" | "mobile";

/** Preview frame width per device. Desktop fills the canvas. */
export const DEVICE_WIDTH: Record<CanvasDevice, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

const DEVICES: Array<{
  id: CanvasDevice;
  icon: typeof Monitor;
  label: string;
}> = [
  { id: "desktop", icon: Monitor, label: "Desktop" },
  { id: "tablet", icon: Tablet, label: "Tablet" },
  { id: "mobile", icon: Smartphone, label: "Mobile" },
];

/**
 * The canvas controls: device-width toggle, the live page URL, and a Reload
 * button. Purely presentational — state lives in the shell, and the canvas
 * panel header positions this cluster.
 */
export function CanvasToolbar({
  compact = false,
  device,
  onDeviceChange,
  url,
  onReload,
  previewUrl,
}: {
  /** Phones: no device toggle or URL pill, icon-only Reload and Preview. */
  compact?: boolean;
  device: CanvasDevice;
  onDeviceChange: (device: CanvasDevice) => void;
  url: { host: string; path: string } | null;
  onReload: () => void;
  /** Live AI-session preview URL for the current page, or null when no session. */
  previewUrl?: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* Device toggle */}
      <div
        className={cn(
          "border-border flex items-center gap-px rounded-lg border p-0.5",
          compact && "hidden"
        )}
      >
        {DEVICES.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={device === id}
            onClick={() => onDeviceChange(id)}
            className={cn(
              "flex h-6 w-[30px] items-center justify-center rounded-md transition-colors",
              device === id
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="size-3.5" />
          </button>
        ))}
      </div>

      {/* URL pill — path only; the domain is noise inside the editor. */}
      {url && !compact && (
        <div
          title={`${url.host}${url.path}`}
          className="border-border text-muted-foreground flex h-7 w-[140px] items-center gap-1.5 rounded-lg border px-2.5 text-xs"
        >
          <Lock className="text-primary size-3 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{url.path}</span>
        </div>
      )}

      {/* Reload */}
      <button
        type="button"
        onClick={onReload}
        aria-label="Reload"
        className={cn(
          "border-border text-muted-foreground hover:bg-muted flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
          compact && "px-2"
        )}
      >
        <RotateCw className="size-3.5" />
        {!compact && "Reload"}
      </button>

      {/* Open the live AI preview in its own tab */}
      {previewUrl && (
        <a
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Open preview in a new tab"
          className={cn(
            "border-border text-muted-foreground hover:bg-muted flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
            compact && "px-2"
          )}
        >
          <ExternalLink className="size-3.5" />
          {!compact && "Preview"}
        </a>
      )}
    </div>
  );
}
