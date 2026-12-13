import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/index";
import { hubProject, user } from "@workspace/drizzle/schema";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { createBusinessProject } from "../lib/cms/upload-project";
import { provisionInBackground } from "../lib/ga-provision";
import { getPlaceDetails, isAddressResult } from "../lib/places";
import { searchBusinessListings, setProjectBusiness } from "../lib/project-business";
import { BUSINESS_LIMITS } from "../lib/project-business-shared";
import { isProjectSlugFree } from "../lib/project-slug";
import { projectSlug } from "../lib/project-slug-shared";
import { normalizeWebsiteUrl } from "../lib/website-url";
import { adoptPlace } from "./project-business";
import { rateLimit } from "../middleware/rate-limit";

// The hub's /create wizard: find the business on Google Maps, confirm its
// details, and create the workspace (a project with no website yet). The
// website is attached after, in place (deploy.attachGithub / attachUpload /
// attachPlaceholder).

// Places search + details are paid lookups.
const PLACES_LIMIT = { max: 15, windowMs: 10 * 60 * 1000, scope: "workspace-places" };

const field = (max: number) => z.string().trim().max(max).optional();

export const workspaceRouter = createTRPCRouter({
  /**
   * Whether a typed business name is free (names are unique through
   * hub_project.slug), for the hint under the name field in /create and
   * Settings. `projectId` = the project being renamed: its own name and its
   * old names count as free. A name with nothing URL-safe has no slug yet.
   */
  nameAvailable: authenticatedProcedure
    .input(z.object({ name: z.string().trim().max(BUSINESS_LIMITS.name), projectId: z.string().uuid().optional() }))
    .query(async ({ input }) => {
      const slug = projectSlug(input.name);
      return { slug, free: !slug || (await isProjectSlugFree(slug, input.projectId)) };
    }),

  /** Find the business on Google Maps. Runs on submit, never per keystroke. */
  searchPlaces: authenticatedProcedure
    .input(z.object({ query: z.string().trim().min(2).max(200) }))
    .mutation(async ({ input }) => {
      await rateLimit(PLACES_LIMIT.max, PLACES_LIMIT.windowMs, PLACES_LIMIT.scope);
      return searchBusinessListings(input.query);
    }),

  /** The picked listing, for the preview card and to prefill the details step. */
  placeDetails: authenticatedProcedure
    .input(z.object({ placeId: z.string().trim().min(1).max(300) }))
    .mutation(async ({ input }) => {
      await rateLimit(PLACES_LIMIT.max, PLACES_LIMIT.windowMs, PLACES_LIMIT.scope);
      let place;
      try {
        place = await getPlaceDetails(input.placeId);
      } catch (error) {
        console.error("[workspace] place details failed", error);
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "We couldn't load that business from Google Maps.",
        });
      }
      if (isAddressResult(place.types)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That's an address, not a business listing. Pick your business from the results.",
        });
      }
      return {
        placeId: place.id,
        name: place.displayName?.text ?? "",
        category: place.primaryTypeDisplayName?.text ?? null,
        address: place.formattedAddress ?? null,
        phone: place.nationalPhoneNumber ?? null,
        website: place.websiteUri ?? null,
        hours: place.regularOpeningHours?.weekdayDescriptions?.join("\n") ?? null,
        rating: place.rating ?? null,
        ratingCount: place.userRatingCount ?? null,
        lat: place.location?.latitude ?? null,
        lng: place.location?.longitude ?? null,
      };
    }),

  /** Create the workspace with its business details. Fast: no website yet. */
  create: authenticatedProcedure
    .input(
      z.object({
        // Only on the first workspace (the "You" step).
        name: z.string().trim().min(1).max(100).optional(),
        business: z.object({
          name: z.string().trim().min(1).max(BUSINESS_LIMITS.name),
          phone: field(BUSINESS_LIMITS.phone),
          address: field(BUSINESS_LIMITS.address),
          hours: field(BUSINESS_LIMITS.hours),
          website: field(255),
        }),
        placeId: z.string().trim().max(BUSINESS_LIMITS.googlePlaceId).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const websiteUrl = input.business.website ? normalizeWebsiteUrl(input.business.website) : null;
      if (input.business.website && !websiteUrl) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter the live website, e.g. www.example.com",
        });
      }

      if (input.name) {
        await db.update(user).set({ name: input.name }).where(eq(user.id, userId));
      }

      const { projectId } = await createBusinessProject(userId, input.business.name, undefined, { strict: true });

      await setProjectBusiness(projectId, {
        name: input.business.name,
        phone: input.business.phone,
        address: input.business.address,
        hours: input.business.hours,
      });
      if (websiteUrl) {
        await db.update(hubProject).set({ websiteUrl }).where(eq(hubProject.id, projectId));
        // createBusinessProject already made the property; this adds the web stream.
        provisionInBackground(projectId);
      }
      // Typed details win; the listing only fills what was left empty.
      if (input.placeId) {
        await adoptPlace(projectId, input.placeId).catch((error) =>
          console.error("[workspace] adopt place failed", error)
        );
      }

      return { projectId };
    }),

});
