// Client updates: the admin-authored JSON shape and the answered-count
// helpers. Pure and client-safe: the hub's admin dialog validates with the
// same schema the server saves with.
import z from "zod";

import type {
  ClientUpdateAnswer,
  ClientUpdateBlock,
  ClientUpdateSection,
} from "@workspace/drizzle/schema";

export type { ClientUpdateAnswer, ClientUpdateBlock, ClientUpdateSection };

const id = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9_-]+$/i, "Use letters, numbers, - or _ for ids.");
const label = z.string().trim().min(1).max(500);
const hint = z.string().max(2000).optional();
const short = z.string().trim().min(1).max(200);
const options = z.array(short).min(1).max(50);

const blockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("note"),
    text: z.string().min(1).max(5000),
    tone: z.enum(["info", "warning"]).optional(),
  }),
  z.object({
    type: z.literal("list"),
    items: z.array(z.string().min(1).max(2000)).min(1).max(50),
    ordered: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("table"),
    columns: z.array(z.string().max(200)).min(1).max(10),
    rows: z.array(z.array(z.string().max(500)).max(10)).max(50),
  }),
  z.object({ type: z.literal("text"), id, label, hint, placeholder: z.string().max(200).optional() }),
  z.object({ type: z.literal("textarea"), id, label, hint, placeholder: z.string().max(200).optional() }),
  z.object({ type: z.literal("choice"), id, label, hint, options, other: z.boolean().optional() }),
  z.object({ type: z.literal("checklist"), id, label, hint, options }),
  z.object({
    type: z.literal("grid"),
    id,
    label,
    hint,
    rows: z.array(short).min(1).max(50),
    columns: z.array(short).min(1).max(6),
  }),
  z.object({
    type: z.literal("compare"),
    id,
    label,
    hint,
    sources: z.array(z.object({ name: short, value: z.string().max(1000) })).min(1).max(10),
  }),
]);

const sectionSchema = z.object({
  id,
  title: label,
  why: z.string().max(2000).optional(),
  urgent: z.boolean().optional(),
  blocks: z.array(blockSchema).min(1).max(60),
});

export const sectionsSchema = z
  .array(sectionSchema)
  .min(1)
  .max(40)
  .superRefine((sections, ctx) => {
    const seen = new Set<string>();
    for (const q of questions(sections as ClientUpdateSection[])) {
      if (seen.has(q.id)) ctx.addIssue({ code: "custom", message: `Question id "${q.id}" is used twice.` });
      seen.add(q.id);
    }
  });

export const answerSchema = z.union([
  z.string().max(10_000),
  z.array(z.string().max(200)).max(50),
  z.record(z.string().max(200), z.record(z.string().max(200), z.string().max(2000))),
]);

export type QuestionBlock = Extract<ClientUpdateBlock, { id: string }>;

export const isQuestion = (b: ClientUpdateBlock): b is QuestionBlock => "id" in b;

export const questions = (sections: ClientUpdateSection[]): QuestionBlock[] =>
  sections.flatMap((s) => s.blocks.filter(isQuestion));

/** A grid counts once any cell has text. */
export const isAnswered = (a: ClientUpdateAnswer | undefined): boolean => {
  if (a == null) return false;
  if (typeof a === "string") return a.trim() !== "";
  if (Array.isArray(a)) return a.length > 0;
  return Object.values(a).some((row) => Object.values(row).some((v) => v.trim() !== ""));
};

export const answeredCount = (
  sections: ClientUpdateSection[],
  answers: Record<string, ClientUpdateAnswer>
) => {
  const all = questions(sections);
  return { answered: all.filter((q) => isAnswered(answers[q.id])).length, total: all.length };
};

/** The whole update as the admin pastes it. */
export const updateContentSchema = z.object({
  title: z.string().trim().min(1, "Add a title.").max(200),
  intro: z.string().max(5000).default(""),
  sections: sectionsSchema,
});

export type ClientUpdateContent = z.infer<typeof updateContentSchema>;

/** Parse + validate pasted JSON. Returns the first problem as a readable line. */
export function parseUpdateJson(text: string): { data: ClientUpdateContent } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { error: `Not valid JSON: ${(e as Error).message}` };
  }
  const result = updateContentSchema.safeParse(json);
  if (result.success) return { data: result.data };
  const issue = result.error.issues[0]!;
  return { error: `${issue.path.join(".") || "JSON"}: ${issue.message}` };
}
