import { TRPCError } from "@trpc/server";

import { getPlaceDetails } from "../places";
import { leadTrackerQuery } from "./db";
import {
  applyStatusRules,
  haversineMiles,
  patchAssignments,
  reviewLinkFor,
  type LeadPatch,
  type LeadTrackerStatus,
  type TrackedLead,
  type TrackedLeadDetails,
  type TrackedLeadVisit,
} from "./shared";

// Miles from the home point in `settings`, worked out on every read like the
// phone does. The stored `distance_miles` goes stale when home moves; it is
// only the fallback for a lead or a home without coordinates.
const DISTANCE_SQL = `COALESCE(2 * 3958.8 * asin(least(1, sqrt(
    power(sin(radians(l.lat - home.home_lat) / 2), 2)
    + cos(radians(home.home_lat)) * cos(radians(l.lat)) * power(sin(radians(l.lng - home.home_lng) / 2), 2)
  ))), l.distance_miles)::float8`;

// Timestamps leave as ISO text: the api has no tRPC transformer.
const ts = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

const LEAD_COLUMNS = `
  l.place_id AS "placeId",
  l.name,
  l.category,
  l.primary_type AS "primaryType",
  l.address,
  l.phone,
  l.lat,
  l.lng,
  ${DISTANCE_SQL} AS "distanceMiles",
  l.google_maps_url AS "googleMapsUrl",
  l.rating::float8 AS rating,
  l.review_count AS "reviewCount",
  l.social_url AS "socialUrl",
  l.review_link AS "reviewLink",
  l.design_ready AS "designReady",
  l.status,
  l.notes,
  ${ts("l.nfc_cards_written_at")} AS "nfcCardsWrittenAt",
  ${ts("l.claimed_at")} AS "claimedAt",
  ${ts("l.first_seen_at")} AS "firstSeenAt",
  ${ts("l.updated_at")} AS "updatedAt"`;

const LEADS_FROM = `FROM leads l LEFT JOIN (SELECT home_lat, home_lng FROM settings LIMIT 1) home ON true`;

export const listLeads = () =>
  leadTrackerQuery<TrackedLead>(
    `SELECT ${LEAD_COLUMNS} ${LEADS_FROM}
     ORDER BY "distanceMiles" ASC NULLS LAST, l.review_count * l.rating DESC NULLS LAST`
  );

export const getLead = async (placeId: string) => {
  const [lead] = await leadTrackerQuery<
    TrackedLead & {
      details: TrackedLeadDetails | null;
      detailsFetchedAt: string | null;
    }
  >(
    `SELECT ${LEAD_COLUMNS}, l.details, ${ts("l.details_fetched_at")} AS "detailsFetchedAt"
     ${LEADS_FROM} WHERE l.place_id = $1`,
    [placeId]
  );
  if (!lead)
    throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found." });

  const visits = await leadTrackerQuery<TrackedLeadVisit>(
    `SELECT s.id, r.name AS "routeName", s.status, s.failure_reason AS "failureReason",
            ${ts("s.visited_at")} AS "visitedAt",
            ${ts("COALESCE(r.started_at, r.created_at)")} AS "routeDate"
     FROM route_stops s JOIN routes r ON r.id = s.route_id
     WHERE s.place_id = $1
     ORDER BY COALESCE(s.visited_at, r.started_at, r.created_at) DESC`,
    [placeId]
  );
  return { lead, visits };
};

export const updateLead = async (placeId: string, patch: LeadPatch) => {
  const { sets, params } = patchAssignments(applyStatusRules(patch), 2);
  if (sets.length === 0)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing to save." });

  const rows = await leadTrackerQuery<{ placeId: string }>(
    `UPDATE leads SET ${sets.join(", ")}, updated_at = now() WHERE place_id = $1 RETURNING place_id AS "placeId"`,
    [placeId, ...params]
  );
  if (rows.length === 0)
    throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found." });
  return { placeId };
};

export const leadSettings = async () => {
  const [row] = await leadTrackerQuery<{
    homeLat: number | null;
    homeLng: number | null;
    categories: string[] | null;
  }>(
    `SELECT home_lat AS "homeLat", home_lng AS "homeLng", categories FROM settings LIMIT 1`
  );
  return {
    homeLat: row?.homeLat ?? null,
    homeLng: row?.homeLng ?? null,
    categories: row?.categories ?? [],
  };
};

/**
 * Adds one business by its Google place id, the way the phone's Add lead
 * does: an existing lead is left as it is, except a hidden one comes back
 * with the chosen status.
 */
export const addLead = async (input: {
  placeId: string;
  category: string;
  status: LeadTrackerStatus;
}) => {
  const place = await getPlaceDetails(input.placeId).catch((error: unknown) => {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        error instanceof Error
          ? error.message
          : "Google could not find that place.",
    });
  });
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (lat == null || lng == null) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Google has no location for that place.",
    });
  }

  const { homeLat, homeLng } = await leadSettings();
  const distance =
    homeLat != null && homeLng != null
      ? Math.round(haversineMiles(homeLat, homeLng, lat, lng) * 10) / 10
      : 0;

  const [row] = await leadTrackerQuery<{ placeId: string; inserted: boolean }>(
    `INSERT INTO leads (place_id, name, category, primary_type, address, phone, lat, lng, distance_miles,
                        google_maps_url, rating, review_count, review_link, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7::float8, $8::float8, $9::float8, $10, $11::real, $12::int, $13, $14)
     ON CONFLICT (place_id) DO UPDATE
       SET status = CASE WHEN leads.status = 'hidden' THEN EXCLUDED.status ELSE leads.status END
     RETURNING place_id AS "placeId", (xmax = 0) AS inserted`,
    [
      place.id,
      place.displayName?.text ?? "Unnamed business",
      input.category,
      place.types?.[0] ?? null,
      place.formattedAddress ?? null,
      place.nationalPhoneNumber ?? null,
      lat,
      lng,
      distance,
      place.googleMapsUri ?? null,
      place.rating ?? 0,
      place.userRatingCount ?? 0,
      reviewLinkFor(place.id),
      input.status,
    ]
  );
  return {
    placeId: row?.placeId ?? place.id,
    existed: row ? !row.inserted : false,
  };
};
