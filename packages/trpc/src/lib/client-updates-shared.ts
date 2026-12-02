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

// ─── Copy for AI ────────────────────────────────────────────────
// A Markdown brief an AI can act on: the context we sent the client, every
// question with the client's answer, and rules against inventing facts.

const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").trim();

const contentToMarkdown = (block: ClientUpdateBlock): string | null => {
  if (block.type === "note") return plain(block.text);
  if (block.type === "list") {
    return block.items.map((item, i) => `${block.ordered ? `${i + 1}.` : "-"} ${plain(item)}`).join("\n");
  }
  if (block.type === "table") {
    const row = (cells: string[]) => `| ${cells.map((c) => plain(c).replace(/\|/g, "/")).join(" | ")} |`;
    return [
      row(block.columns),
      row(block.columns.map(() => "---")),
      ...block.rows.map((r) => row(block.columns.map((_, i) => r[i] ?? ""))),
    ].join("\n");
  }
  return null;
};

const NO_ANSWER = "No answer";

/** "A: ..." lines (already indented) for one question. */
const answerLines = (q: QuestionBlock, a: ClientUpdateAnswer | undefined): string[] => {
  if (!isAnswered(a)) {
    if (q.type === "compare") {
      const sources = q.sources.map((s) => `${s.name} = ${s.value || "not listed"}`).join("; ");
      return [`  A: ${NO_ANSWER}`, `  (sources: ${sources})`];
    }
    return [`  A: ${NO_ANSWER}`];
  }
  switch (q.type) {
    case "text":
    case "textarea":
    case "choice": {
      const value = (a as string).trim();
      const [first, ...more] = value.split("\n");
      const other = q.type === "choice" && !q.options.includes(value);
      return [
        `  A: ${first}`,
        ...more.map((line) => `     ${line}`),
        ...(other ? ["  (client wrote this instead of picking an option)"] : []),
      ];
    }
    case "compare": {
      const value = (a as string).trim();
      const sources = q.sources.map((s) => `${s.name} = ${s.value || "not listed"}`).join("; ");
      const picked = q.sources.filter((s) => s.value === value).map((s) => s.name);
      const how = picked.length ? `client picked ${picked.join(" / ")}` : "client wrote a new value, none of the sources were right";
      return [`  A: ${value}`, `  (sources: ${sources}; ${how})`];
    }
    case "checklist": {
      const picked = a as string[];
      const rest = q.options.filter((o) => !picked.includes(o));
      return [`  A: ${picked.join(", ")}`, ...(rest.length ? [`  (not picked: ${rest.join(", ")})`] : [])];
    }
    case "grid": {
      const grid = a as Record<string, Record<string, string>>;
      const lines: string[] = [];
      for (const row of q.rows) {
        const cells = q.columns
          .map((col) => [col, grid[row]?.[col]?.trim() ?? ""] as const)
          .filter(([, v]) => v);
        if (!cells.length) continue;
        lines.push(
          q.columns.length === 1
            ? `  - ${plain(row)}: ${cells[0]![1]}`
            : `  - ${plain(row)}: ${cells.map(([c, v]) => `${c} = ${v}`).join("; ")}`
        );
      }
      const empty = q.rows.filter((row) => !q.columns.some((col) => grid[row]?.[col]?.trim()));
      return [
        "  A:",
        ...lines,
        ...(empty.length ? [`  (no answer for: ${empty.map(plain).join(", ")})`] : []),
      ];
    }
  }
};

export function updateToAiBrief(
  update: {
    title: string;
    intro: string;
    sections: ClientUpdateSection[];
    answers: Record<string, ClientUpdateAnswer>;
    answeredAt: Date | string | null;
  },
  project: { name: string | null; websiteUrl: string | null }
): string {
  const { answered, total } = answeredCount(update.sections, update.answers);
  const saved = update.answeredAt
    ? new Date(update.answeredAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "never";
  const meta = [
    project.name && `Business: ${project.name}`,
    project.websiteUrl && `Website: ${project.websiteUrl}`,
    `Answered ${answered} of ${total}`,
    `Last saved ${saved}`,
  ].filter(Boolean);

  const out: string[] = [
    `# Client answers: ${plain(update.title)}`,
    meta.join(" · "),
    "",
    "Instructions for the AI:",
    "- These are the client's own answers to questions we sent them. Use them to update the website (pages, FAQ, structured data), the Google Business Profile copy and other listings.",
    "- Treat every answer as the source of truth. Never invent facts, prices, names, dates or numbers that are not written here.",
    '- "No answer" means unknown: leave that detail as it is on the site and list it as still open.',
    "- Where the client picked between sources (website vs Instagram, etc.), make every place match the picked value.",
    "- Answers are typed by the client: fix spelling and wording when you publish them, but keep the meaning.",
  ];

  if (update.intro.trim()) out.push("", "## Context we sent the client", "", plain(update.intro));

  const open: string[] = [];
  update.sections.forEach((section, i) => {
    out.push("", `## ${i + 1}. ${plain(section.title)}${section.urgent ? " (urgent)" : ""}`);
    if (section.why) out.push(`Why we asked: ${plain(section.why)}`);
    const context = section.blocks.map(contentToMarkdown).filter((c): c is string => !!c);
    if (context.length) out.push("", "Context:", ...context.flatMap((c) => [c, ""]));
    else out.push("");
    for (const block of section.blocks) {
      if (!isQuestion(block)) continue;
      const a = update.answers[block.id];
      if (!isAnswered(a)) open.push(`- ${plain(block.label)} (${plain(section.title)})`);
      out.push(`- Q: ${plain(block.label)}${block.hint ? ` (${plain(block.hint)})` : ""}`, ...answerLines(block, a));
    }
  });

  out.push("", "## Still open", "", open.length ? open.join("\n") : "Nothing. Every question is answered.");
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
