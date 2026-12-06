"use client";

import { cn } from "@workspace/ui/lib/utils";

/** 36×20 switch: coral track when on, ink knob. Real button with aria-checked. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 disabled:opacity-50",
        checked ? "bg-coral" : "bg-line-strong"
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        )}
      />
    </button>
  );
}
