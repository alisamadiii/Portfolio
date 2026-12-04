"use client";

import { parseAsArrayOf, parseAsBoolean, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";

import { isIsoDay, rangeError, type RangeInput, type RangePreset } from "@workspace/trpc/lib/analytics-shared";

export const TABS = ["overview", "events", "compare", "pages", "sources", "search"] as const;
export type Tab = (typeof TABS)[number];

export const PRESETS = [
  { value: "7d", label: "7 days" },
  { value: "28d", label: "28 days" },
  { value: "90d", label: "90 days" },
] as const;

/** What the Compare tab lines an event up against. */
export const COMPARE_MODES = ["period", "page", "landingPage", "channel", "source", "device", "country"] as const;
export type CompareMode = (typeof COMPARE_MODES)[number];

export const OVERVIEW_METRICS = ["sessions", "activeUsers", "keyEvents", "screenPageViews"] as const;
export type OverviewMetric = (typeof OVERVIEW_METRICS)[number];

const parsers = {
  tab: parseAsStringLiteral(TABS).withDefault("overview"),
  range: parseAsStringLiteral(["7d", "28d", "90d"] as const).withDefault("28d"),
  from: parseAsString,
  to: parseAsString,
  cmp: parseAsBoolean.withDefault(true),
  /** Compare tab: the event under the microscope. */
  event: parseAsString,
  /** Events tab: the events drawn on the chart. */
  events: parseAsArrayOf(parseAsString),
  by: parseAsStringLiteral(COMPARE_MODES).withDefault("period"),
  /** Compare tab, custom period B. */
  bfrom: parseAsString,
  bto: parseAsString,
  metric: parseAsStringLiteral(OVERVIEW_METRICS).withDefault("sessions"),
};

/**
 * Everything the Analytics page keeps in the URL, so a view survives a reload
 * and can be shared. `input` is what every report query takes.
 */
export function useAnalyticsParams() {
  const [params, setParams] = useQueryStates(parsers);
  const custom = { from: params.from ?? undefined, to: params.to ?? undefined };
  const isCustom = !!custom.from && !!custom.to && rangeError(custom) === null;
  const input: RangeInput = isCustom ? custom : { range: params.range as RangePreset };
  const periodB =
    params.bfrom && params.bto && isIsoDay(params.bfrom) && isIsoDay(params.bto) && params.bfrom <= params.bto
      ? { from: params.bfrom, to: params.bto }
      : null;
  return { ...params, isCustom, input, periodB, setParams };
}

export type AnalyticsParams = ReturnType<typeof useAnalyticsParams>;
