"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@workspace/ui/components/chart";
import { cn } from "@workspace/ui/lib/utils";

import { dayLabel, formatNumber } from "./shared";

export type ChartLine = { key: string; label: string; color: string; dashed?: boolean };
export type ChartMarker = { date: string; n: number };
export type ChartRow = { date: string } & Record<string, number | string | null>;

/**
 * Lines over days with a numbered vertical rule on every day the website
 * changed (the numbers match the "Website changes" card). Solid lines for the
 * period on screen, dashed for the one it is compared with.
 */
export function MarkerChart({
  data,
  lines,
  markers = [],
  className,
  reversed,
  tooltipLabel,
  changes,
}: {
  data: ChartRow[];
  lines: ChartLine[];
  markers?: ChartMarker[];
  className?: string;
  /** Lower is better (search position): 1 sits at the top. */
  reversed?: boolean;
  tooltipLabel?: (row: ChartRow) => string;
  /** Day → what went live that day, listed in the tooltip under the date. */
  changes?: Record<string, string[]>;
}) {
  const config = Object.fromEntries(
    lines.map((line) => [line.key, { label: line.label, color: line.color }])
  ) satisfies ChartConfig;
  const days = new Set(data.map((row) => row.date));
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
        {lines.map((line) => (
          <li key={line.key} className="flex min-w-0 items-center gap-2 text-[13px] text-ink-3">
            <span
              className={cn("w-4 shrink-0 border-t-2", line.dashed && "border-dashed")}
              style={{ borderColor: line.color }}
              aria-hidden
            />
            <span className="truncate">{line.label}</span>
          </li>
        ))}
        {markers.length > 0 && (
          <li className="flex items-center gap-2 text-[13px] text-dim">
            <span className="h-3.5 border-l border-dashed border-ink" aria-hidden />
            Website change
          </li>
        )}
      </ul>
      <ChartContainer config={config} className={cn("aspect-auto h-[clamp(260px,45dvh,520px)] w-full", className)}>
        <LineChart data={data} margin={{ left: 0, right: 12, top: 18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-divider)" />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            minTickGap={data.length > 31 ? 28 : 12}
            tickFormatter={(value: string) => dayLabel(value)}
          />
          <YAxis
            width={44}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            reversed={reversed}
            domain={reversed ? [1, "auto"] : [0, "auto"]}
            tickFormatter={(value: number) => formatNumber(value)}
          />
          <ChartTooltip
            cursor={{ stroke: "var(--color-line-strong)", strokeWidth: 1 }}
            content={
              <ChartTooltipContent
                labelFormatter={(value, payload) => {
                  const row = payload[0]?.payload as ChartRow | undefined;
                  const label =
                    row && tooltipLabel ? tooltipLabel(row) : typeof value === "string" ? dayLabel(value, "EEE, MMM d") : "";
                  const titles = row ? changes?.[row.date] : undefined;
                  if (!titles?.length) return label;
                  const marker = markers.find((m) => m.date === row!.date);
                  return (
                    <div className="flex max-w-[280px] flex-col gap-1.5">
                      <span>{label}</span>
                      <div className="flex flex-col gap-0.5 border-t border-divider pt-1.5 font-normal">
                        <span className="text-dim">
                          {marker ? `Change ${marker.n}: ` : ""}
                          {titles.length === 1 ? "1 change went live" : `${titles.length} changes went live`}
                        </span>
                        {titles.slice(0, 4).map((title, i) => (
                          <span key={i} className="truncate text-ink">
                            {title}
                          </span>
                        ))}
                        {titles.length > 4 && <span className="text-dim">+{titles.length - 4} more</span>}
                      </div>
                    </div>
                  );
                }}
              />
            }
          />
          {markers
            .filter((marker) => days.has(marker.date))
            .map((marker) => (
              <ReferenceLine
                key={marker.date}
                x={marker.date}
                stroke="var(--color-ink)"
                strokeDasharray="3 3"
                strokeOpacity={0.55}
                label={{ value: String(marker.n), position: "top", fill: "var(--color-ink)", fontSize: 11, fontWeight: 600 }}
              />
            ))}
          {lines.map((line) => (
            <Line
              key={line.key}
              dataKey={line.key}
              type="monotone"
              stroke={line.color}
              strokeWidth={2}
              strokeDasharray={line.dashed ? "5 4" : undefined}
              strokeOpacity={line.dashed ? 0.6 : 1}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--color-surface)" }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ChartContainer>
    </div>
  );
}
