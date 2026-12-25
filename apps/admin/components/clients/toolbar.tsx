"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  ListFilter,
  Plus,
  Search,
  X,
} from "lucide-react";

import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Input } from "@workspace/ui/components/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";

import {
  DEFAULT_LEAD_LAYOUT,
  LEAD_FIELDS,
  LEAD_FILTER_OP_LABELS,
  LEAD_FILTER_OPS,
  leadField,
  moveLeadColumn,
  newLeadFilter,
  opNeedsValue,
  type LeadColumnLayout,
  type LeadFilter,
  type LeadFilterOp,
  type LeadSort,
} from "@workspace/trpc/lib/lead-tracker/view-shared";

export type SelectOptions = Record<string, { value: string; label: string }[]>;

type ToolbarProps = {
  search: string;
  onSearch: (value: string) => void;
  filters: LeadFilter[];
  onFilters: (filters: LeadFilter[]) => void;
  sort: LeadSort | null;
  onSort: (sort: LeadSort | null) => void;
  layout: LeadColumnLayout;
  onLayout: (layout: LeadColumnLayout) => void;
  /** Choices for the select fields (status, category). */
  options: SelectOptions;
};

const FIELD_ITEMS = LEAD_FIELDS.map((f) => ({ value: f.id, label: f.label }));

const optionLabel = (options: SelectOptions, fieldId: string, value: string) =>
  options[fieldId]?.find((o) => o.value === value)?.label ?? value;

/** "Status is not Hidden", "Rating is at least 4.5". */
const describeFilter = (filter: LeadFilter, options: SelectOptions) => {
  const label = leadField(filter.field)?.label ?? filter.field;
  const op = LEAD_FILTER_OP_LABELS[filter.op];
  if (!opNeedsValue(filter.op)) return `${label} ${op}`;
  const value = Array.isArray(filter.value)
    ? filter.value.map((v) => optionLabel(options, filter.field, v)).join(", ")
    : (filter.value ?? "");
  return `${label} ${op} ${value || "…"}`;
};

const PickMany = ({
  choices,
  value,
  onChange,
}: {
  choices: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 justify-start font-normal"
        />
      }
    >
      <span className="truncate">
        {value.length === 0
          ? "Pick…"
          : value.length <= 2
            ? value
                .map((v) => choices.find((c) => c.value === v)?.label ?? v)
                .join(", ")
            : `${value.length} picked`}
      </span>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="max-h-72 w-48">
      {choices.map((choice) => (
        <DropdownMenuCheckboxItem
          key={choice.value}
          checked={value.includes(choice.value)}
          onCheckedChange={(checked) =>
            onChange(
              checked
                ? [...value, choice.value]
                : value.filter((v) => v !== choice.value)
            )
          }
        >
          <span className="capitalize">{choice.label}</span>
        </DropdownMenuCheckboxItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

const FilterRow = ({
  filter,
  options,
  onChange,
  onRemove,
}: {
  filter: LeadFilter;
  options: SelectOptions;
  onChange: (filter: LeadFilter) => void;
  onRemove: () => void;
}) => {
  const field = leadField(filter.field) ?? LEAD_FIELDS[0]!;
  const ops = LEAD_FILTER_OPS[field.type].map((op) => ({
    value: op,
    label: LEAD_FILTER_OP_LABELS[op],
  }));

  return (
    <div className="flex items-center gap-1.5">
      <Select
        items={FIELD_ITEMS}
        value={field.id}
        onValueChange={(id) => id && onChange(newLeadFilter(id))}
      >
        <SelectTrigger size="sm" className="w-32 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FIELD_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={ops}
        value={filter.op}
        onValueChange={(op) => {
          if (!op) return;
          const next = op as LeadFilterOp;
          onChange({
            field: field.id,
            op: next,
            value: opNeedsValue(next) ? (filter.value ?? "") : undefined,
          });
        }}
      >
        <SelectTrigger size="sm" className="w-36 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ops.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {field.type === "select" ? (
        <PickMany
          choices={options[field.id] ?? []}
          value={Array.isArray(filter.value) ? filter.value : []}
          onChange={(value) => onChange({ ...filter, value })}
        />
      ) : opNeedsValue(filter.op) ? (
        <Input
          aria-label={`${field.label} value`}
          className="h-7 min-w-0 flex-1"
          type={
            field.type === "number"
              ? "number"
              : field.type === "date"
                ? "date"
                : "text"
          }
          step={field.type === "number" ? "any" : undefined}
          placeholder="Value"
          value={typeof filter.value === "string" ? filter.value : ""}
          onChange={(e) => onChange({ ...filter, value: e.target.value })}
        />
      ) : (
        <span className="flex-1" />
      )}

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Remove filter"
        onClick={onRemove}
      >
        <X />
      </Button>
    </div>
  );
};

const FiltersPanel = ({
  filters,
  onFilters,
  options,
}: Pick<ToolbarProps, "filters" | "onFilters" | "options">) => (
  <>
    {filters.length === 0 ? (
      <p className="text-muted-foreground px-1 text-xs">
        No filters. Every lead is showing, hidden ones too.
      </p>
    ) : (
      <div className="flex flex-col gap-1.5">
        {filters.map((filter, index) => (
          <FilterRow
            key={index}
            filter={filter}
            options={options}
            onChange={(next) =>
              onFilters(filters.map((f, i) => (i === index ? next : f)))
            }
            onRemove={() => onFilters(filters.filter((_, i) => i !== index))}
          />
        ))}
      </div>
    )}
    <div className="flex items-center justify-between">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onFilters([...filters, newLeadFilter("status")])}
      >
        <Plus /> Add filter
      </Button>
      {filters.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onFilters([])}>
          Clear all
        </Button>
      )}
    </div>
  </>
);

const ColumnsPanel = ({
  layout,
  onLayout,
}: Pick<ToolbarProps, "layout" | "onLayout">) => (
  <>
    <ul className="flex flex-col">
      {layout.order.map((id, index) => {
        const field = leadField(id);
        if (!field) return null;
        const shown = !layout.hidden.includes(id);
        return (
          <li key={id} className="flex h-8 items-center gap-2 px-1">
            <Checkbox
              id={`column-${id}`}
              checked={shown}
              disabled={id === "name"}
              onCheckedChange={(checked) =>
                onLayout({
                  ...layout,
                  hidden: checked
                    ? layout.hidden.filter((h) => h !== id)
                    : [...layout.hidden, id],
                })
              }
            />
            <label htmlFor={`column-${id}`} className="flex-1 text-sm">
              {field.label}
            </label>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Move ${field.label} up`}
              disabled={index === 0}
              onClick={() => onLayout(moveLeadColumn(layout, id, -1))}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Move ${field.label} down`}
              disabled={index === layout.order.length - 1}
              onClick={() => onLayout(moveLeadColumn(layout, id, 1))}
            >
              <ArrowDown />
            </Button>
          </li>
        );
      })}
    </ul>
    <Button
      variant="ghost"
      size="sm"
      className="self-start"
      onClick={() => onLayout(DEFAULT_LEAD_LAYOUT)}
    >
      Reset columns
    </Button>
  </>
);

export const ClientsToolbar = ({
  search,
  onSearch,
  filters,
  onFilters,
  sort,
  onSort,
  layout,
  onLayout,
  options,
}: ToolbarProps) => (
  <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <InputGroup className="w-full sm:w-72">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search leads"
          placeholder="Search name, address, phone, notes"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </InputGroup>

      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          <ListFilter /> Filter
          {filters.length > 0 && (
            <span className="text-num text-muted-foreground text-xs">
              {filters.length}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(34rem,calc(100vw-2rem))]"
        >
          <FiltersPanel
            filters={filters}
            onFilters={onFilters}
            options={options}
          />
        </PopoverContent>
      </Popover>

      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          <ArrowUpDown /> Sort
          {sort && (
            <span className="text-muted-foreground text-xs">
              {leadField(sort.field)?.label}
            </span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-96 w-52">
          <DropdownMenuRadioGroup
            value={sort?.field ?? ""}
            onValueChange={(id) =>
              onSort(id ? { field: id, dir: sort?.dir ?? "asc" } : null)
            }
          >
            <DropdownMenuRadioItem value="">
              Nearest first
            </DropdownMenuRadioItem>
            {FIELD_ITEMS.map((item) => (
              <DropdownMenuRadioItem key={item.value} value={item.value}>
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {sort && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={sort.dir}
                onValueChange={(dir) =>
                  onSort({
                    field: sort.field,
                    dir: dir === "desc" ? "desc" : "asc",
                  })
                }
              >
                <DropdownMenuRadioItem value="asc">
                  Ascending
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="desc">
                  Descending
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          <Columns3 /> Columns
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="max-h-[70dvh] w-64 overflow-y-auto"
        >
          <ColumnsPanel layout={layout} onLayout={onLayout} />
        </PopoverContent>
      </Popover>
    </div>

    {filters.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5">
        {filters.map((filter, index) => (
          <span
            key={index}
            className="bg-muted inline-flex h-6 items-center gap-1 rounded-md pr-0.5 pl-2 text-xs"
          >
            <span className="max-w-64 truncate">
              {describeFilter(filter, options)}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              className="size-5"
              aria-label={`Remove filter: ${describeFilter(filter, options)}`}
              onClick={() => onFilters(filters.filter((_, i) => i !== index))}
            >
              <X />
            </Button>
          </span>
        ))}
      </div>
    )}
  </div>
);
