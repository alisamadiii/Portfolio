import { z } from "zod";

// Admin › Clients reads lead-finder's own Postgres ("Lead Tracker"), the same
// `leads` table the Agency iOS app works on. Nothing here lives in the hub DB.
// Statuses mirror LEAD_STATUSES in agency-toolkit/apps/lead-finder/src/db/schema.ts.

export const LEAD_TRACKER_STATUSES = [
  "new",
  "designing",
  "design_ready",
  "owner_away",
  "contacted",
  "won",
  "lost",
  "skipped",
  "hidden",
] as const;

export type LeadTrackerStatus = (typeof LEAD_TRACKER_STATUSES)[number];

export type LeadTrackerTone =
  "green" | "red" | "orange" | "gray" | "violet" | "teal";

export const LEAD_TRACKER_STATUS_META: Record<
  LeadTrackerStatus,
  { label: string; tone: LeadTrackerTone }
> = {
  new: { label: "New", tone: "teal" },
  designing: { label: "Designing", tone: "orange" },
  design_ready: { label: "Design ready", tone: "violet" },
  owner_away: { label: "Owner away", tone: "orange" },
  contacted: { label: "Contacted", tone: "violet" },
  won: { label: "Won", tone: "green" },
  lost: { label: "Lost", tone: "red" },
  skipped: { label: "Skipped", tone: "gray" },
  hidden: { label: "Hidden", tone: "gray" },
};

export const leadStatusLabel = (status: string) =>
  LEAD_TRACKER_STATUS_META[status as LeadTrackerStatus]?.label ?? status;

export type TrackedLead = {
  placeId: string;
  name: string;
  category: string;
  primaryType: string | null;
  address: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  distanceMiles: number | null;
  googleMapsUrl: string | null;
  rating: number | null;
  reviewCount: number | null;
  socialUrl: string | null;
  reviewLink: string | null;
  designReady: boolean;
  status: LeadTrackerStatus;
  notes: string | null;
  nfcCardsWrittenAt: string | null;
  claimedAt: string | null;
  firstSeenAt: string | null;
  updatedAt: string | null;
};

/** What lead-finder keeps from Google Place Details (`leads.details`). */
export type TrackedLeadDetails = {
  websiteUri?: string;
  priceLevel?: string;
  editorialSummary?: { text?: string };
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  reviews?: {
    rating?: number;
    text?: { text?: string };
    relativePublishTimeDescription?: string;
    authorAttribution?: { displayName?: string; photoUri?: string };
  }[];
};

export type TrackedLeadVisit = {
  id: string;
  routeName: string;
  status: "pending" | "visited" | "failed";
  failureReason: string | null;
  visitedAt: string | null;
  routeDate: string | null;
};

const text = (max: number) => z.string().trim().max(max);
const nullableText = (max: number) =>
  text(max)
    .nullable()
    .transform((v) => v || null);

export const leadPatchSchema = z
  .object({
    status: z.enum(LEAD_TRACKER_STATUSES),
    designReady: z.boolean(),
    notes: nullableText(5000),
    reviewLink: nullableText(500).refine(
      (v) => !v || /^https?:\/\//i.test(v),
      "Use an http(s) link."
    ),
    name: text(200).min(1),
    category: text(80).min(1),
    phone: nullableText(40),
    address: nullableText(300),
  })
  .partial();

export type LeadPatch = z.infer<typeof leadPatchSchema>;

/** Patch key → `leads` column. Nothing outside this list is ever written. */
export const LEAD_PATCH_COLUMNS = {
  status: "status",
  designReady: "design_ready",
  notes: "notes",
  reviewLink: "review_link",
  name: "name",
  category: "category",
  phone: "phone",
  address: "address",
} as const satisfies Record<keyof LeadPatch, string>;

/**
 * The two rules the phone and the lead-finder dashboard already follow:
 * moving to Design ready ticks the flag, and ticking the flag (with no status
 * given) moves the lead to Design ready.
 */
export const applyStatusRules = (patch: LeadPatch): LeadPatch => {
  if (patch.status === "design_ready") return { ...patch, designReady: true };
  if (patch.designReady === true && !patch.status)
    return { ...patch, status: "design_ready" };
  return patch;
};

/** `SET` fragments + params for a patch, starting at `$firstParam`. */
export const patchAssignments = (patch: LeadPatch, firstParam = 1) => {
  const sets: string[] = [];
  const params: (string | boolean | null)[] = [];
  for (const key of Object.keys(LEAD_PATCH_COLUMNS) as (keyof LeadPatch)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    params.push(value);
    sets.push(
      `${LEAD_PATCH_COLUMNS[key]} = $${firstParam + params.length - 1}`
    );
  }
  return { sets, params };
};

export const haversineMiles = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) *
      Math.cos(rad(lat2)) *
      Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
};

/** Google's "write a review" link, the one the phone puts on NFC cards. */
export const reviewLinkFor = (placeId: string) =>
  `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;

/** A pasted Google place id (ChIJ…) rather than a business name. */
export const looksLikePlaceId = (value: string) =>
  /^[A-Za-z0-9_-]{20,}$/.test(value.trim());
