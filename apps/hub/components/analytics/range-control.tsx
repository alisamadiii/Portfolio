"use client";

import { useState } from "react";
import { format, parseISO, subDays } from "date-fns";
import { CalendarDays } from "lucide-react";

import { MAX_CUSTOM_DAYS, dayDiff } from "@workspace/trpc/lib/analytics-shared";
import { Calendar } from "@workspace/ui/components/calendar";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import type { DateRange } from "@workspace/ui/custom/date-range-picker";

import { Button } from "@/components/ds/ui/button";
import { SegmentedTabs } from "@/components/ds/ui/tabs";

import { rangeLabel } from "./shared";
import { PRESETS, type AnalyticsParams } from "./use-analytics-params";

const iso = (date: Date) => format(date, "yyyy-MM-dd");

/** 7 / 28 / 90 days or a custom window, plus the "compare to previous period" switch. */
export function RangeControl({ params }: { params: AnalyticsParams }) {
  const { range, from, to, isCustom, cmp, setParams } = params;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-3">
        <Checkbox checked={cmp} onCheckedChange={(checked) => void setParams({ cmp: checked === true })} />
        Compare to previous period
      </label>
      <SegmentedTabs
        label="Date range"
        value={isCustom ? "" : range}
        onChange={(id) => void setParams({ range: id as typeof range, from: null, to: null })}
        items={PRESETS.map((preset) => ({ id: preset.value, label: preset.label }))}
      />
      <CustomRange
        value={isCustom && from && to ? { from, to } : null}
        onApply={(next) => void setParams({ from: next.from, to: next.to })}
        label="Custom"
      />
    </div>
  );
}

/** Button + two-month calendar; nothing changes until Apply. */
export function CustomRange({
  value,
  onApply,
  onClear,
  label,
}: {
  value: { from: string; to: string } | null;
  onApply: (range: { from: string; to: string }) => void;
  onClear?: () => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const isMobile = useIsMobile();
  const yesterday = subDays(new Date(), 1);
  const tooLong = !!draft?.from && !!draft.to && dayDiff(iso(draft.from), iso(draft.to)) + 1 > MAX_CUSTOM_DAYS;
  const ready = !!draft?.from && !!draft.to && !tooLong;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value ? { from: parseISO(value.from), to: parseISO(value.to) } : undefined);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            size="sm"
            variant={value ? "subtle" : "outline"}
            icon={<CalendarDays className="size-3.5" />}
          />
        }
      >
        {value ? rangeLabel(value.from, value.to) : label}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-[calc(100vw-2rem)] gap-0 p-0">
        <Calendar
          mode="range"
          numberOfMonths={isMobile ? 1 : 2}
          defaultMonth={draft?.from ?? subDays(yesterday, 30)}
          selected={draft}
          onSelect={setDraft}
          disabled={{ after: yesterday }}
        />
        <div className="flex items-center justify-between gap-3 border-t border-divider px-3 py-2">
          <span className="text-[13px] text-dim">
            {tooLong
              ? `Pick at most ${MAX_CUSTOM_DAYS} days.`
              : draft?.from && draft.to
                ? rangeLabel(iso(draft.from), iso(draft.to))
                : "Pick a start and an end date."}
          </span>
          <span className="flex gap-2">
            {onClear && value && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onClear();
                  setOpen(false);
                }}
              >
                Clear
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={!ready}
              onClick={() => {
                if (!draft?.from || !draft.to) return;
                onApply({ from: iso(draft.from), to: iso(draft.to) });
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
