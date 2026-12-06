import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import {
  agencyClient,
  hubChatFaq,
  hubChatKnowledgeChunk,
  hubChatKnowledgeSource,
  hubProject,
  type ChatSourceType,
} from "@workspace/drizzle/schema";

import { crawlSite, type CrawledPage } from "./crawl";
import { KNOWLEDGE_CHAR_BUDGET, estimateTokens, sanitizeText } from "./shared";

// Knowledge = what the assistant may answer from: business info (live from
// hub_project + agency_client), Q&A pairs, learned website pages and
// uploaded files. assembleKnowledge builds the prompt block within budget.

export type BusinessFacts = {
  name: string | null;
  websiteUrl: string | null;
  phone: string | null;
  address: string | null;
  hours: string | null;
  bookingUrl: string | null;
  info: Record<string, string[]>;
};

const INFO_LABELS: Record<string, string> = {
  productDescription: "What the business sells",
  features: "Features and services",
  segments: "Who it serves",
  tagline: "Tagline",
  messages: "Key messages",
  differentiators: "What makes it different",
  offers: "Offers",
};

export async function businessFacts(projectId: string, bookingUrl: string | null): Promise<BusinessFacts> {
  const project = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { name: true, websiteUrl: true, phone: true, address: true, hours: true },
  });
  const client = await db.query.agencyClient.findFirst({
    where: eq(agencyClient.projectId, projectId),
    columns: { businessInfo: true },
  });
  return {
    name: project?.name ?? null,
    websiteUrl: project?.websiteUrl ?? null,
    phone: project?.phone ?? null,
    address: project?.address ?? null,
    hours: project?.hours ?? null,
    bookingUrl,
    info: client?.businessInfo ?? {},
  };
}

export const businessInfoText = (facts: BusinessFacts): string => {
  const lines: string[] = [];
  if (facts.name) lines.push(`Business: ${facts.name}`);
  if (facts.websiteUrl) lines.push(`Website: ${facts.websiteUrl}`);
  if (facts.phone) lines.push(`Phone: ${facts.phone}`);
  if (facts.address) lines.push(`Address: ${facts.address}`);
  if (facts.hours) lines.push(`Hours:\n${facts.hours}`);
  if (facts.bookingUrl) lines.push(`Online booking page: ${facts.bookingUrl}`);
  for (const [key, values] of Object.entries(facts.info)) {
    const clean = (values ?? []).map((v) => sanitizeText(v, 400)).filter(Boolean);
    if (!clean.length) continue;
    lines.push(`${INFO_LABELS[key] ?? key}: ${clean.join("; ")}`);
  }
  return lines.join("\n");
};

// ─── Sources ────────────────────────────────────────────────────

export const sourceOf = (projectId: string, type: ChatSourceType) =>
  db.query.hubChatKnowledgeSource.findFirst({
    where: and(eq(hubChatKnowledgeSource.projectId, projectId), eq(hubChatKnowledgeSource.type, type)),
  });

export async function learnWebsite(projectId: string, websiteUrl: string | null) {
  const existing = await sourceOf(projectId, "website");
  const sourceId =
    existing?.id ??
    (
      await db
        .insert(hubChatKnowledgeSource)
        .values({ projectId, type: "website", status: "learning" })
        .returning({ id: hubChatKnowledgeSource.id })
    )[0]!.id;
  const finish = async (meta: Record<string, unknown>, status: "ready" | "error") =>
    db
      .update(hubChatKnowledgeSource)
      .set({ status, meta, updatedAt: new Date() })
      .where(eq(hubChatKnowledgeSource.id, sourceId));

  if (!websiteUrl) {
    await finish({ pages: 0, error: "No website URL on this project yet." }, "error");
    return { pages: 0, error: "No website URL on this project yet." };
  }
  await db.update(hubChatKnowledgeSource).set({ status: "learning" }).where(eq(hubChatKnowledgeSource.id, sourceId));
  const result = await crawlSite(websiteUrl);
  if (result.error && !result.pages.length) {
    await finish({ pages: 0, error: result.error }, "error");
    return { pages: 0, error: result.error };
  }
  await replaceChunks(projectId, sourceId, result.pages);
  await finish({ pages: result.pages.length, skipped: result.skipped }, "ready");
  return { pages: result.pages.length, skipped: result.skipped };
}

async function replaceChunks(projectId: string, sourceId: string, pages: CrawledPage[]) {
  await db.transaction(async (tx) => {
    await tx.delete(hubChatKnowledgeChunk).where(eq(hubChatKnowledgeChunk.sourceId, sourceId));
    if (pages.length) {
      await tx.insert(hubChatKnowledgeChunk).values(
        pages.map((p, i) => ({
          sourceId,
          projectId,
          title: p.title,
          url: p.url,
          text: p.text,
          tokens: estimateTokens(p.text),
          sort: i,
        }))
      );
    }
  });
}

/** Store an uploaded file's extracted text as one source with chunked rows. */
export async function addFileSource(
  projectId: string,
  file: { name: string; key: string; bytes: number; contentType: string },
  text: string
) {
  const [source] = await db
    .insert(hubChatKnowledgeSource)
    .values({
      projectId,
      type: "file",
      status: text ? "ready" : "error",
      meta: { fileName: file.name, key: file.key, bytes: file.bytes, contentType: file.contentType, ...(text ? {} : { error: "No readable text found." }) },
    })
    .returning();
  const chunks = chunkText(text, 3000);
  if (chunks.length) {
    await db.insert(hubChatKnowledgeChunk).values(
      chunks.map((t, i) => ({
        sourceId: source!.id,
        projectId,
        title: chunks.length > 1 ? `${file.name} (part ${i + 1})` : file.name,
        url: null,
        text: t,
        tokens: estimateTokens(t),
        sort: i,
      }))
    );
  }
  return source!;
}

export const chunkText = (text: string, size: number): string[] => {
  const clean = sanitizeText(text, 400_000);
  if (!clean) return [];
  const out: string[] = [];
  let buf = "";
  for (const para of clean.split(/\n{2,}/)) {
    if ((buf + "\n\n" + para).length > size && buf) {
      out.push(buf.trim());
      buf = para;
    } else buf = buf ? buf + "\n\n" + para : para;
    while (buf.length > size) {
      out.push(buf.slice(0, size));
      buf = buf.slice(size);
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.slice(0, 40);
};

export async function removeSource(projectId: string, sourceId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(hubChatKnowledgeChunk).where(and(eq(hubChatKnowledgeChunk.sourceId, sourceId), eq(hubChatKnowledgeChunk.projectId, projectId)));
    await tx.delete(hubChatKnowledgeSource).where(and(eq(hubChatKnowledgeSource.id, sourceId), eq(hubChatKnowledgeSource.projectId, projectId)));
  });
}

export const learnedPages = (projectId: string) =>
  db
    .select({
      id: hubChatKnowledgeChunk.id,
      title: hubChatKnowledgeChunk.title,
      url: hubChatKnowledgeChunk.url,
      tokens: hubChatKnowledgeChunk.tokens,
      createdAt: hubChatKnowledgeChunk.createdAt,
    })
    .from(hubChatKnowledgeChunk)
    .innerJoin(hubChatKnowledgeSource, eq(hubChatKnowledgeSource.id, hubChatKnowledgeChunk.sourceId))
    .where(and(eq(hubChatKnowledgeChunk.projectId, projectId), eq(hubChatKnowledgeSource.type, "website")))
    .orderBy(asc(hubChatKnowledgeChunk.sort));

// ─── Prompt block ───────────────────────────────────────────────

export type KnowledgePack = {
  /** The `<knowledge>` block text. */
  text: string;
  /** Every learned page URL (allowlist for show_links + the `<pages>` index). */
  pageUrls: { url: string; title: string }[];
  faqs: { question: string; answer: string }[];
  facts: BusinessFacts;
  chars: number;
};

/** Q&A first, business info, files, pages in rank order, all inside the char budget. */
export async function assembleKnowledge(projectId: string, bookingUrl: string | null): Promise<KnowledgePack> {
  const facts = await businessFacts(projectId, bookingUrl);
  const faqs = await db.query.hubChatFaq.findMany({
    where: eq(hubChatFaq.projectId, projectId),
    orderBy: [asc(hubChatFaq.sort), asc(hubChatFaq.createdAt)],
  });
  const chunks = await db
    .select({
      title: hubChatKnowledgeChunk.title,
      url: hubChatKnowledgeChunk.url,
      text: hubChatKnowledgeChunk.text,
      type: hubChatKnowledgeSource.type,
      sort: hubChatKnowledgeChunk.sort,
    })
    .from(hubChatKnowledgeChunk)
    .innerJoin(hubChatKnowledgeSource, eq(hubChatKnowledgeSource.id, hubChatKnowledgeChunk.sourceId))
    .where(and(eq(hubChatKnowledgeChunk.projectId, projectId), eq(hubChatKnowledgeSource.status, "ready")))
    .orderBy(asc(hubChatKnowledgeSource.type), asc(hubChatKnowledgeChunk.sort));

  const sections: string[] = [];
  let used = 0;
  const push = (s: string) => {
    if (!s) return false;
    if (used + s.length > KNOWLEDGE_CHAR_BUDGET) return false;
    sections.push(s);
    used += s.length;
    return true;
  };

  const info = businessInfoText(facts);
  push(info ? `<business_info>\n${info}\n</business_info>` : "");
  if (faqs.length) {
    push(
      `<faq>\n${faqs.map((f) => `Q: ${sanitizeText(f.question, 300)}\nA: ${sanitizeText(f.answer, 1500)}`).join("\n\n")}\n</faq>`
    );
  }
  const files = chunks.filter((c) => c.type === "file");
  const pages = chunks.filter((c) => c.type === "website");
  for (const f of files) push(`<file name="${esc(f.title)}">\n${f.text}\n</file>`);
  const pageUrls = pages.filter((p) => p.url).map((p) => ({ url: p.url!, title: p.title }));
  if (pageUrls.length) {
    push(`<pages>\n${pageUrls.map((p) => `- ${p.title}: ${p.url}`).join("\n")}\n</pages>`);
  }
  for (const p of pages) {
    if (!push(`<page url="${esc(p.url ?? "")}" title="${esc(p.title)}">\n${p.text}\n</page>`)) break;
  }

  return {
    text: sections.join("\n\n"),
    pageUrls,
    faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })),
    facts,
    chars: used,
  };
}

const esc = (s: string) => s.replace(/"/g, "&quot;").replace(/</g, "&lt;");
