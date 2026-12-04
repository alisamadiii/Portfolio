"use client";

import { ChevronDown } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";

import { Button } from "@/components/ds/ui/button";
import { Select } from "@/components/ds/ui/field";

import { MAX_LINES, formatNumber } from "./shared";

type EventOption = { name: string; isKey: boolean; count: number };

/** One event, for the Compare tab. */
export function EventSelect({
  events,
  value,
  onChange,
}: {
  events: EventOption[];
  value: string;
  onChange: (name: string) => void;
}) {
  return (
    <Select
      aria-label="Event"
      className="w-64 max-w-full"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {/* An event from the URL that has no hits in this range still shows. */}
      {value && !events.some((event) => event.name === value) && <option value={value}>{value}</option>}
      {events.map((event) => (
        <option key={event.name} value={event.name}>
          {event.name}
          {event.isKey ? " (key event)" : ""}
        </option>
      ))}
    </Select>
  );
}

/** Which events the Events chart draws, at most one per line color. */
export function EventsMenu({
  events,
  selected,
  onToggle,
}: {
  events: EventOption[];
  selected: string[];
  onToggle: (name: string) => void;
}) {
  const full = selected.length >= MAX_LINES;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="sm" trailingIcon={<ChevronDown className="size-3.5" />} />}
      >
        {selected.length} of {MAX_LINES} events on the chart
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-auto">
        {events.map((event) => {
          const checked = selected.includes(event.name);
          return (
            <DropdownMenuCheckboxItem
              key={event.name}
              checked={checked}
              disabled={!checked && full}
              onCheckedChange={() => onToggle(event.name)}
            >
              <span className="min-w-0 flex-1 truncate">{event.name}</span>
              <span className="pl-3 tabular-nums text-dim">{formatNumber(event.count)}</span>
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
