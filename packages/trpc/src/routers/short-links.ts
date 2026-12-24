import { TRPCError } from "@trpc/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/index";
import { shortLink, shortLinkClick } from "@workspace/drizzle/schema";

import { adminProcedure, createTRPCRouter } from "../init";
import { isReservedShortSlug, isShortSlug, randomShortSlug, shortSlug } from "../lib/short-links/shared";

// Admin › Links: short links on alisamadii.com/<slug> (lib/short-links). The
// redirect itself is public (api /api/links/resolve/<slug>).

const TAKEN = "That link name is taken.";

const optionalText = z
  .string()
  .trim()
  .max(200)
  .nullish()
  .transform((v) => v || null);

const linkFields = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((v) => /^https?:\/\//i.test(v), "Use an http(s) link."),
  title: optionalText,
  recipient: optionalText,
  notify: z.boolean().default(false),
  utmSource: optionalText,
  utmMedium: optionalText,
  utmCampaign: optionalText,
  utmContent: optionalText,
  utmTerm: optionalText,
});

/** null when the slug is free for this link, else why not. */
async function slugProblem(slug: string, exceptId?: string): Promise<string | null> {
  if (!isShortSlug(slug)) return "Use 2–60 lowercase letters, numbers and dashes.";
  if (isReservedShortSlug(slug)) return TAKEN;
  const [hit] = await db
    .select({ id: shortLink.id })
    .from(shortLink)
    .where(exceptId ? and(eq(shortLink.slug, slug), ne(shortLink.id, exceptId)) : eq(shortLink.slug, slug))
    .limit(1);
  return hit ? TAKEN : null;
}

async function assertSlug(slug: string, exceptId?: string) {
  const problem = await slugProblem(slug, exceptId);
  if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
}

export const shortLinksRouter = createTRPCRouter({
  list: adminProcedure.query(() => db.select().from(shortLink).orderBy(desc(shortLink.createdAt))),

  slugAvailable: adminProcedure
    .input(z.object({ slug: z.string().trim().toLowerCase(), id: z.string().uuid().optional() }))
    .query(async ({ input }) => {
      const problem = await slugProblem(input.slug, input.id);
      return { available: !problem, message: problem };
    }),

  create: adminProcedure
    .input(linkFields.extend({ slug: z.string().trim().toLowerCase().optional() }))
    .mutation(async ({ ctx, input }) => {
      const { slug: typed, ...fields } = input;
      let slug = typed || shortSlug(fields.title ?? fields.recipient);
      if (!slug) {
        do slug = randomShortSlug();
        while (await slugProblem(slug));
      }
      await assertSlug(slug);
      const [link] = await db
        .insert(shortLink)
        .values({ ...fields, slug, createdBy: ctx.session.user.id })
        .onConflictDoNothing({ target: shortLink.slug })
        .returning();
      if (!link) throw new TRPCError({ code: "CONFLICT", message: TAKEN });
      return link;
    }),

  update: adminProcedure
    .input(linkFields.extend({ id: z.string().uuid(), slug: z.string().trim().toLowerCase() }))
    .mutation(async ({ input }) => {
      const { id, ...fields } = input;
      await assertSlug(fields.slug, id);
      const [link] = await db
        .update(shortLink)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(shortLink.id, id))
        .returning();
      if (!link) throw new TRPCError({ code: "NOT_FOUND" });
      return link;
    }),

  setNotify: adminProcedure
    .input(z.object({ id: z.string().uuid(), on: z.boolean() }))
    .mutation(async ({ input }) => {
      await db.update(shortLink).set({ notify: input.on, updatedAt: new Date() }).where(eq(shortLink.id, input.id));
    }),

  setArchived: adminProcedure
    .input(z.object({ id: z.string().uuid(), archived: z.boolean() }))
    .mutation(async ({ input }) => {
      await db
        .update(shortLink)
        .set({ archivedAt: input.archived ? new Date() : null, updatedAt: new Date() })
        .where(eq(shortLink.id, input.id));
    }),

  clicks: adminProcedure.input(z.object({ id: z.string().uuid() })).query(({ input }) =>
    db
      .select()
      .from(shortLinkClick)
      .where(eq(shortLinkClick.linkId, input.id))
      .orderBy(desc(shortLinkClick.at))
      .limit(100)
  ),
});
