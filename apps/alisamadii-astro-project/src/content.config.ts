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

// Blog posts: src/content/blog/<slug>.md → /blog/<slug>. The card (cover word, colors, blurb) lives in
// src/data/posts.ts, keyed by the same slug. FAQ answers carry inline FAQPage JSON-LD in the .md.
const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    keyword: z.string(),
    publishDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: z.string(),
    heroImageAlt: z.string(),
    /** "contain" shows the whole hero over a blurred copy of itself (thumbnails with text); default fills the frame */
    heroFit: z.enum(["cover", "contain"]).default("cover"),
    heroCredit: z.object({ name: z.string(), url: z.string(), pexelsUrl: z.string() }).optional(),
    tags: z.array(z.string()).default([]),
    /** The post's social video (vertical reel), shown as "Prefer to watch?" above the table of contents. seconds = length, for the VideoObject schema */
    video: z.object({ src: z.string(), poster: z.string(), title: z.string(), seconds: z.number() }).optional(),
  }),
});

export const collections = { docs, blog };
