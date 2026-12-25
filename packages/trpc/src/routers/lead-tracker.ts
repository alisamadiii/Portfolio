import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { adminProcedure, createTRPCRouter } from "../init";
import {
  addLead,
  getLead,
  leadSettings,
  listLeads,
  updateLead,
} from "../lib/lead-tracker/server";
import {
  LEAD_TRACKER_STATUSES,
  leadPatchSchema,
  looksLikePlaceId,
} from "../lib/lead-tracker/shared";
import { getPlaceDetails, searchPlacesLite } from "../lib/places";

const placeId = z.string().trim().min(1).max(300);

// Admin › Clients: the `leads` table in lead-finder's Postgres (the Agency
// iOS app's data), not the hub database.
export const leadTrackerRouter = createTRPCRouter({
  list: adminProcedure.query(() => listLeads()),

  get: adminProcedure
    .input(z.object({ placeId }))
    .query(({ input }) => getLead(input.placeId)),

  settings: adminProcedure.query(() => leadSettings()),

  update: adminProcedure
    .input(z.object({ placeId, patch: leadPatchSchema }))
    .mutation(({ input }) => updateLead(input.placeId, input.patch)),

  add: adminProcedure
    .input(
      z.object({
        placeId,
        category: z.string().trim().min(1).max(80),
        status: z.enum(LEAD_TRACKER_STATUSES).default("new"),
      })
    )
    .mutation(({ input }) => addLead(input)),

  /** Add lead: a business name, or a pasted Google place id. */
  searchPlaces: adminProcedure
    .input(z.object({ query: z.string().trim().min(2).max(200) }))
    .query(async ({ input }) => {
      if (looksLikePlaceId(input.query)) {
        const place = await getPlaceDetails(input.query).catch(() => null);
        return place
          ? [
              {
                placeId: place.id,
                name: place.displayName?.text ?? "Unnamed business",
                address: place.formattedAddress ?? null,
              },
            ]
          : [];
      }
      const { places, error } = await searchPlacesLite(input.query);
      if (error) throw new TRPCError({ code: "BAD_GATEWAY", message: error });
      return places.map((place) => ({
        placeId: place.id,
        name: place.displayName?.text ?? "Unnamed business",
        address: place.formattedAddress ?? null,
      }));
    }),
});
