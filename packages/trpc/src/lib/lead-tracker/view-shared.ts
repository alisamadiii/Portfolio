import {
  LEAD_TRACKER_STATUS_META,
  type LeadTrackerStatus,
  type TrackedLead,
} from "./shared";

// The table on Admin › Clients: which lead fields are columns, and the pure
// filter / sort / search that runs in the browser over `leadTracker.list`.

export type LeadFieldType =
  "text" | "select" | "number" | "date" | "checkbox" | "url";

type LeadValue = string | number | boolean | null;

export type LeadField = {
  id: string;
  label: string;
  type: LeadFieldType;
  value: (lead: TrackedLead) => LeadValue;
  defaultVisible?: boolean;
};

export const LEAD_FIELDS: LeadField[] = [
  {
    id: "name",
    label: "Name",
    type: "text",
    value: (l) => l.name,
    defaultVisible: true,
  },
  {
    id: "status",
    label: "Status",
    type: "select",
    value: (l) => l.status,
    defaultVisible: true,
  },
  {
    id: "category",
    label: "Category",
    type: "select",
    value: (l) => l.category,
    defaultVisible: true,
  },
  { id: "address", label: "Address", type: "text", value: (l) => l.address },
  { id: "phone", label: "Phone", type: "text", value: (l) => l.phone },
  {
    id: "rating",
    label: "Rating",
    type: "number",
    value: (l) => l.rating,
    defaultVisible: true,
  },
  {
    id: "reviewCount",
    label: "Reviews",
    type: "number",
    value: (l) => l.reviewCount,
    defaultVisible: true,
  },
  {
    id: "score",
    label: "Score",
    type: "number",
    value: (l) =>
      l.rating == null || l.reviewCount == null
        ? null
        : Math.round(l.rating * l.reviewCount),
  },
  {
    id: "distanceMiles",
    label: "Distance",
    type: "number",
    value: (l) => l.distanceMiles,
    defaultVisible: true,
  },
  {
    id: "designReady",
    label: "Design ready",
    type: "checkbox",
    value: (l) => l.designReady,
    defaultVisible: true,
  },
  {
    id: "reviewLink",
    label: "Review link",
    type: "url",
    value: (l) => l.reviewLink,
  },
  {
    id: "nfcCardsWrittenAt",
    label: "NFC cards written",
    type: "date",
    value: (l) => l.nfcCardsWrittenAt,
  },
  { id: "notes", label: "Notes", type: "text", value: (l) => l.notes },
  {
    id: "firstSeenAt",
    label: "First seen",
    type: "date",
    value: (l) => l.firstSeenAt,
  },
  {
    id: "updatedAt",
    label: "Updated",
    type: "date",
    value: (l) => l.updatedAt,
    defaultVisible: true,
  },
  {
    id: "googleMapsUrl",
    label: "Maps",
    type: "url",
    value: (l) => l.googleMapsUrl,
  },
];

export const leadField = (id: string) => LEAD_FIELDS.find((f) => f.id === id);

export const LEAD_FILTER_OPS = {
  text: ["contains", "not_contains", "is_empty", "not_empty"],
  url: ["is_empty", "not_empty"],
  select: ["any_of", "none_of"],
  number: ["gte", "lte"],
  date: ["after", "before"],
  checkbox: ["checked", "unchecked"],
} as const satisfies Record<LeadFieldType, readonly string[]>;

export type LeadFilterOp = (typeof LEAD_FILTER_OPS)[LeadFieldType][number];

export const LEAD_FILTER_OP_LABELS: Record<LeadFilterOp, string> = {
  contains: "contains",
  not_contains: "does not contain",
  is_empty: "is empty",
  not_empty: "is not empty",
  any_of: "is",
  none_of: "is not",
  gte: "is at least",
  lte: "is at most",
  after: "is after",
  before: "is before",
  checked: "is checked",
  unchecked: "is not checked",
};

/** Ops that need nothing typed next to them. */
export const opNeedsValue = (op: LeadFilterOp) =>
  !["is_empty", "not_empty", "checked", "unchecked"].includes(op);

export type LeadFilter = {
  field: string;
  op: LeadFilterOp;
  value?: string | string[];
};

export const DEFAULT_LEAD_FILTERS: LeadFilter[] = [
  { field: "status", op: "none_of", value: ["hidden"] },
];

export const newLeadFilter = (fieldId: string): LeadFilter => {
  const field = leadField(fieldId) ?? LEAD_FIELDS[0]!;
  const op = LEAD_FILTER_OPS[field.type][0];
  return {
    field: field.id,
    op,
    value: field.type === "select" ? [] : opNeedsValue(op) ? "" : undefined,
  };
};

/** Keeps only well-formed filters (the list comes from the URL). */
export const parseLeadFilters = (raw: unknown): LeadFilter[] | null => {
  if (!Array.isArray(raw)) return null;
  const filters: LeadFilter[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { field: fieldId, op, value } = item as Record<string, unknown>;
    const field = typeof fieldId === "string" ? leadField(fieldId) : undefined;
    if (
      !field ||
      !(LEAD_FILTER_OPS[field.type] as readonly unknown[]).includes(op)
    )
      continue;
    if (field.type === "select") {
      const values = Array.isArray(value)
        ? value.filter((v): v is string => typeof v === "string")
        : [];
      filters.push({ field: field.id, op: op as LeadFilterOp, value: values });
    } else if (opNeedsValue(op as LeadFilterOp)) {
      filters.push({
        field: field.id,
        op: op as LeadFilterOp,
        value: typeof value === "string" ? value : "",
      });
    } else {
      filters.push({ field: field.id, op: op as LeadFilterOp });
    }
  }
  return filters;
};

const isEmpty = (value: LeadValue) => value == null || value === "";

/** A filter with nothing typed yet lets every lead through. */
const matches = (lead: TrackedLead, filter: LeadFilter) => {
  const field = leadField(filter.field);
  if (!field) return true;
  const value = field.value(lead);
  const typed = typeof filter.value === "string" ? filter.value.trim() : "";

  switch (filter.op) {
    case "is_empty":
      return isEmpty(value);
    case "not_empty":
      return !isEmpty(value);
    case "checked":
      return value === true;
    case "unchecked":
      return value !== true;
    case "contains":
    case "not_contains": {
      if (!typed) return true;
      const has = String(value ?? "")
        .toLowerCase()
        .includes(typed.toLowerCase());
      return filter.op === "contains" ? has : !has;
    }
    case "any_of":
    case "none_of": {
      const picked = Array.isArray(filter.value) ? filter.value : [];
      if (picked.length === 0) return true;
      const has = picked.includes(String(value ?? ""));
      return filter.op === "any_of" ? has : !has;
    }
    case "gte":
    case "lte": {
      const limit = Number(typed);
      if (!typed || Number.isNaN(limit)) return true;
      if (typeof value !== "number") return false;
      return filter.op === "gte" ? value >= limit : value <= limit;
    }
    case "after":
    case "before": {
      if (!typed) return true;
      if (typeof value !== "string" || !value) return false;
      // Compared by calendar day (UTC): "after Dec 1" starts on Dec 2.
      const day = value.slice(0, 10);
      return filter.op === "after" ? day > typed : day < typed;
    }
  }
};

const SEARCHED: (keyof TrackedLead)[] = [
  "name",
  "address",
  "category",
  "phone",
  "notes",
];
const digits = (value: string) => value.replace(/\D/g, "");

export const searchMatches = (lead: TrackedLead, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (
    SEARCHED.some((key) =>
      String(lead[key] ?? "")
        .toLowerCase()
        .includes(q)
    )
  )
    return true;
  // "904274" finds (904) 274-2126.
  const qDigits = digits(q);
  return qDigits.length >= 3 &&
    qDigits.length === q.replace(/[\s().+-]/g, "").length
    ? digits(lead.phone ?? "").includes(qDigits)
    : false;
};

export const filterLeads = (
  leads: TrackedLead[],
  filters: LeadFilter[],
  query = ""
) =>
  leads.filter(
    (lead) =>
      searchMatches(lead, query) &&
      filters.every((filter) => matches(lead, filter))
  );

export type LeadSort = { field: string; dir: "asc" | "desc" };

export const parseLeadSort = (raw: string | null): LeadSort | null => {
  if (!raw) return null;
  const [fieldId, dir] = raw.split(":");
  if (!fieldId || !leadField(fieldId) || (dir !== "asc" && dir !== "desc"))
    return null;
  return { field: fieldId, dir };
};

export const serializeLeadSort = (sort: LeadSort | null) =>
  sort ? `${sort.field}:${sort.dir}` : null;

/** Header click: ascending, then descending, then back to the default order. */
export const nextLeadSort = (
  current: LeadSort | null,
  fieldId: string
): LeadSort | null => {
  if (current?.field !== fieldId) return { field: fieldId, dir: "asc" };
  return current.dir === "asc" ? { field: fieldId, dir: "desc" } : null;
};

const STATUS_ORDER = Object.keys(
  LEAD_TRACKER_STATUS_META
) as LeadTrackerStatus[];

/** No sort = the order the api sent (nearest first). Empty values always go last. */
export const sortLeads = (leads: TrackedLead[], sort: LeadSort | null) => {
  const field = sort ? leadField(sort.field) : undefined;
  if (!sort || !field) return leads;
  const flip = sort.dir === "asc" ? 1 : -1;
  const key = (lead: TrackedLead): LeadValue => {
    const value = field.value(lead);
    if (field.id === "status")
      return STATUS_ORDER.indexOf(value as LeadTrackerStatus);
    return typeof value === "string" ? value.toLowerCase() : value;
  };
  return [...leads].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    if (isEmpty(x) || isEmpty(y))
      return isEmpty(x) === isEmpty(y) ? 0 : isEmpty(x) ? 1 : -1;
    if (typeof x === "string" && typeof y === "string")
      return x.localeCompare(y) * flip;
    return (Number(x) - Number(y)) * flip;
  });
};

export type LeadColumnLayout = { order: string[]; hidden: string[] };

export const DEFAULT_LEAD_LAYOUT: LeadColumnLayout = {
  order: LEAD_FIELDS.map((f) => f.id),
  hidden: LEAD_FIELDS.filter((f) => !f.defaultVisible).map((f) => f.id),
};

/** A saved layout, made safe: unknown ids dropped, new fields appended hidden-by-default. */
export const normalizeLeadLayout = (raw: unknown): LeadColumnLayout => {
  if (!raw || typeof raw !== "object") return DEFAULT_LEAD_LAYOUT;
  const { order, hidden } = raw as Record<string, unknown>;
  const known = (list: unknown) =>
    Array.isArray(list)
      ? [
          ...new Set(
            list.filter(
              (id): id is string => typeof id === "string" && !!leadField(id)
            )
          ),
        ]
      : [];
  const saved = known(order);
  const added = LEAD_FIELDS.map((f) => f.id).filter(
    (id) => !saved.includes(id)
  );
  const addedHidden = added.filter((id) => !leadField(id)?.defaultVisible);
  return {
    order: [...saved, ...added],
    // Name always stays: it is the row's handle.
    hidden: [...new Set([...known(hidden), ...addedHidden])].filter(
      (id) => id !== "name"
    ),
  };
};

export const moveLeadColumn = (
  layout: LeadColumnLayout,
  id: string,
  by: -1 | 1
): LeadColumnLayout => {
  const from = layout.order.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= layout.order.length) return layout;
  const order = [...layout.order];
  [order[from], order[to]] = [order[to]!, order[from]!];
  return { ...layout, order };
};
