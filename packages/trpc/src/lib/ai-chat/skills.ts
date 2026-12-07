import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubChatSkill, type ChatScriptStep, type ChatSkillType } from "@workspace/drizzle/schema";

import { compilePlaybook } from "./shared";

// The skills every project starts with. Scripts are plain steps the owner
// can edit; the engine compiles them into the system prompt (compilePlaybook)
// and enforces the hard rules itself (tools.ts), whatever the script says.

export type DefaultSkill = {
  type: ChatSkillType;
  name: string;
  description: string;
  enabled: boolean;
  script: ChatScriptStep[];
  sort: number;
};

export const DEFAULT_SKILLS: DefaultSkill[] = [
  {
    type: "answer",
    name: "Answer questions",
    description: "Answers from your Knowledge. Always on.",
    enabled: true,
    sort: 0,
    script: [
      { type: "when", text: "Someone asks about the business, its services, hours, prices or anything on the website." },
      { type: "do", tool: "knowledge", text: "Find the answer in Knowledge", note: "Q&A first, then website pages and files" },
      { type: "say", text: "Answer in 1 to 3 short sentences. If the page with more detail exists, offer its link." },
      { type: "do", tool: "report_unknown", text: "Record the question when nothing in Knowledge answers it", note: "then say so and offer a follow-up" },
    ],
  },
  {
    type: "products",
    name: "Show products",
    description: "Shows matching products in a swipeable carousel. Tapping one opens its page.",
    enabled: true,
    sort: 1,
    script: [
      { type: "when", text: 'Someone asks to see products, cars or one specific item. "Show me your SUVs", "Do you have a Civic?"' },
      { type: "do", tool: "search_products", text: "Search the Product catalog", note: "Filters come from the message: make, model, body type, price. Up to 10, newest first." },
      { type: "show", part: "products", text: "Carousel of matching products", note: "One match: a large card with photos and buttons instead. Tapping a card opens its page." },
      { type: "say", text: "Tap one to see photos and details. Anything else I can find for you?" },
      { type: "ask", text: 'If nothing matches: "Nothing right now. Want me to have the team let you know when one comes in?"', note: "Saves the visitor to Leads with what they were looking for" },
    ],
  },
  {
    type: "leads",
    name: "Capture leads",
    description: "Asks for name and phone when someone wants a quote, then saves them to Leads.",
    enabled: true,
    sort: 2,
    script: [
      { type: "when", text: "Someone wants a quote, a call back, or the assistant can't help." },
      { type: "ask", text: "What name and phone number should the team use?", required: ["name", "phone"] },
      { type: "ask", text: "What do they need help with?", required: ["need"] },
      { type: "do", tool: "save_lead", text: "Save the visitor to Leads" },
      { type: "say", text: "Thanks {name}. The team will reach out today." },
    ],
  },
  {
    type: "handoff",
    name: "Hand off to a person",
    description: "Emails you when a visitor asks for a person or the assistant is unsure.",
    enabled: true,
    sort: 3,
    script: [
      { type: "when", text: "Someone asks for a person, is upset, or the assistant was unsure twice in a row." },
      { type: "do", tool: "handoff", text: "Let the team know" },
      { type: "say", text: "I've let the team know. Someone will reply here or reach out shortly. Can I get your name and phone in case we miss you?" },
    ],
  },
  {
    type: "booking_link",
    name: "Send to booking page",
    description: "Points visitors to your own booking page when they want an appointment.",
    enabled: true,
    sort: 4,
    script: [
      { type: "when", text: "Someone wants to book, schedule or make an appointment." },
      { type: "do", tool: "show_links", text: "Send the booking link", note: "The Booking link from Knowledge, or the booking page learned from the website" },
      { type: "say", text: "You can pick a time here. Want me to have the team call you instead?" },
      { type: "do", tool: "save_lead", text: "Save the visitor to Leads when there is no booking page", note: "ask for name and phone first" },
    ],
  },
];

/** The project's skills, seeded from the defaults on first use. */
export async function ensureSkills(projectId: string) {
  const rows = await db.query.hubChatSkill.findMany({
    where: eq(hubChatSkill.projectId, projectId),
    orderBy: [asc(hubChatSkill.sort), asc(hubChatSkill.createdAt)],
  });
  const have = new Set(rows.map((r) => r.type));
  const missing = DEFAULT_SKILLS.filter((d) => !have.has(d.type));
  if (!missing.length) return rows;
  await db
    .insert(hubChatSkill)
    .values(missing.map((d) => ({ projectId, ...d })))
    .onConflictDoNothing();
  return db.query.hubChatSkill.findMany({
    where: eq(hubChatSkill.projectId, projectId),
    orderBy: [asc(hubChatSkill.sort), asc(hubChatSkill.createdAt)],
  });
}

export const enabledSkills = async (projectId: string) =>
  (await ensureSkills(projectId)).filter((s) => s.enabled || s.type === "answer");

export const skillByType = (projectId: string, type: ChatSkillType) =>
  db.query.hubChatSkill.findFirst({ where: and(eq(hubChatSkill.projectId, projectId), eq(hubChatSkill.type, type)) });

/** Playbooks for the system prompt, in sort order. */
export const playbooksFor = (skills: { name: string; script: ChatScriptStep[]; type: ChatSkillType }[]) =>
  skills.map((s) => compilePlaybook(s.name, s.script)).join("\n\n");

/** Which tools a skill set unlocks. show_choices / show_links / show_contact / save_lead / handoff / report_unknown are always on. */
export const toolsForSkills = (skills: { type: ChatSkillType; enabled: boolean }[]) => {
  const names = new Set(["show_choices", "show_links", "show_contact", "save_lead", "handoff", "report_unknown"]);
  if (skills.some((s) => s.type === "products" && s.enabled)) {
    names.add("search_products");
    names.add("get_product");
    names.add("create_checkout");
    names.add("store_api");
  }
  return names;
};
