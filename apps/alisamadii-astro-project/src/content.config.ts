import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// Docs live in folders: the folder is the group (labels/order in src/data/docs.ts), `order` sorts within it.
// `icon` is a key of the icon map in src/data/docs.ts; `section` puts the guide under a small sub-heading
// inside its group (e.g. "For restaurants").
const docs = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number().default(0),
    updatedDate: z.coerce.date().optional(),
    icon: z.string().default("start"),
    section: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { docs };
