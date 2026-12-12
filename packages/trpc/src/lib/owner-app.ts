import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";

import { db } from "@workspace/drizzle/pool";
import { hubLoyaltyEvent } from "@workspace/drizzle/schema";

import { getPlaceDetails } from "./places";

// Owner app (iOS, apps/client-hub-ios): server helpers for the ownerApp
// router. Today's loyalty numbers and the Google rating are the only data the
// hub does not already compute.

export type TodayCounts = { stamps: number; redeems: number; joins: number };

/** Stamps / rewards / joins since `start`, undone events excluded (same rule as loyalty.members.list). */
export async function todayCounts(projectId: string, start: Date): Promise<TodayCounts> {
  const [row] = await db
    .select({
      stamps: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'stamp' and ${hubLoyaltyEvent.id} not in (select undone_id from hub_loyalty_event where undone_id is not null))`.mapWith(Number),
      redeems: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'redeem' and ${hubLoyaltyEvent.id} not in (select undone_id from hub_loyalty_event where undone_id is not null))`.mapWith(Number),
      joins: sql<number>`count(*) filter (where ${hubLoyaltyEvent.type} = 'join')`.mapWith(Number),
    })
    .from(hubLoyaltyEvent)
    .where(and(eq(hubLoyaltyEvent.projectId, projectId), gte(hubLoyaltyEvent.createdAt, start)));
  return { stamps: row?.stamps ?? 0, redeems: row?.redeems ?? 0, joins: row?.joins ?? 0 };
}

export type GoogleRating = { rating: number | null; userRatingCount: number | null };

// Places details is a billed call: one per place every 6 hours per api process.
const ratingCache = new LRUCache<string, GoogleRating>({ max: 200, ttl: 6 * 60 * 60 * 1000 });

/** The listing's rating + review count, cached; null when unknown (never throws). */
export async function googleRating(placeId: string | null | undefined): Promise<GoogleRating | null> {
  if (!placeId) return null;
  const hit = ratingCache.get(placeId);
  if (hit) return hit;
  try {
    const place = await getPlaceDetails(placeId);
    const value: GoogleRating = { rating: place.rating ?? null, userRatingCount: place.userRatingCount ?? null };
    ratingCache.set(placeId, value);
    return value;
  } catch (err) {
    console.error("[owner-app] place details failed", err);
    return null;
  }
}
