import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, gt, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import z from "zod";

import { db } from "@workspace/drizzle/pool";
import {
  CHAT_CATALOG_PROVIDERS,
  CHAT_LANGUAGES,
  CHAT_LAUNCHER_STYLES,
  CHAT_MODEL_MODES,
  CHAT_POSITIONS,
  CHAT_STEP_TYPES,
  CHAT_THEMES,
  CHAT_TONES,
  hubChatCatalog,
  hubChatConversation,
  hubChatFaq,
  hubChatKnowledgeSource,
  hubChatMessage,
  hubChatProduct,
  hubChatSeen,
  hubChatSettings,
  hubChatSkill,
  hubChatUnanswered,
  hubProject,
  type ChatDesign,
  type ChatScriptStep,
} from "@workspace/drizzle/schema";

import { authenticatedProcedure, createTRPCRouter } from "../init";
import { hostOf } from "../lib/agency/origins";
import {
  catalogsFor,
  ensureCatalog,
  fetchFeed,
  mapFeedRow,
  replaceProducts,
  syncFeedCatalog,
  syncShopifyCatalog,
  syncStoreCatalog,
} from "../lib/ai-chat/catalog";
import { appendMessage, conversationById, messagesFor } from "../lib/ai-chat/conversations";
import { normalizeShopDomain, verifyShopify } from "../lib/ai-chat/stores/shopify-storefront";
import { detectWixKind } from "../lib/ai-chat/stores/wix";
import { FILE_MAX_BYTES, UNSUPPORTED_FILE_MESSAGE, extractFileText, fileKind } from "../lib/ai-chat/files";
import { closeConversation, handBack, replyAsHuman, takeOver } from "../lib/ai-chat/human";
import { addFileSource, learnWebsite, learnedPages, removeSource } from "../lib/ai-chat/knowledge";
import { isChatAiReady } from "../lib/ai-chat/providers";
import {
  draftDesign,
  ensureChatSettings,
  hasPendingDraft,
  publishChatDesign,
  publishedDesign,
  widgetConfig,
} from "../lib/ai-chat/settings";
import { CHAT_SANDBOX_SCOPE, DEV_API_SNIPPET, HEX_RE, MAX_SUGGESTIONS, embedSnippet, sanitizeText } from "../lib/ai-chat/shared";
import { DEFAULT_SKILLS, ensureSkills } from "../lib/ai-chat/skills";
import { sanitizeParts } from "../lib/ai-chat/types";
import { isProjectOwnerOrAdmin } from "../lib/cms/authz";
import { projectNotifyEmail } from "../lib/project-owner";
import { signScopedToken } from "../lib/cms/edit-token";
import { resolveProjectRole } from "../lib/cms/project-access";
import { requireApp } from "../lib/payment/entitlements";
import { shopifyStoreFor } from "../lib/shopify";
import { deletePrivateObject, getPrivateObjectBytes, presignPrivatePut, presignUpload, publicObjectUrl } from "../lib/r2";
import { rateLimit } from "../middleware/rate-limit";

// AI chat app: settings (Design tab), knowledge, catalog, skills,
// conversations and install status for the hub. DB-only project access (no
// GitHub token) plus the "inbox" plan gate (the AI chat lives under Inbox). Reads need any role, writes
// need full access (owner, admin or a full-access collaborator).

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");
const SANDBOX_TTL = 2 * 60 * 60;

const projectProcedure = authenticatedProcedure
  .input(z.object({ projectId: z.string().uuid() }))
  .use(async ({ next, ctx, input }) => {
    const project = await db.query.hubProject.findFirst({
      where: eq(hubProject.id, input.projectId),
      columns: { id: true, githubConnectedUserId: true, name: true, websiteUrl: true, origins: true, logoKey: true },
    });
    if (!project) throw new TRPCError({ code: "NOT_FOUND" });
    const role = await resolveProjectRole(ctx.session.user, {
      projectId: project.id,
      githubConnectedUserId: project.githubConnectedUserId,
    });
    if (!role) throw new TRPCError({ code: "FORBIDDEN", message: "No access to this project." });
    await requireApp(ctx.session.user, input.projectId, "inbox");
    return next({ ctx: { ...ctx, user: ctx.session.user, role, projectId: input.projectId, project } });
  });

const writeProcedure = projectProcedure.use(async ({ next, ctx }) => {
  if (ctx.role !== "full-access" && !(await isProjectOwnerOrAdmin(ctx.session.user, ctx.projectId))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only full-access members can change the AI chat." });
  }
  return next({ ctx });
});

const designSchema = z.object({
  accent: z.string().regex(HEX_RE, "Use a hex color like #2563EB"),
  theme: z.enum(CHAT_THEMES),
  position: z.enum(CHAT_POSITIONS),
  launcherStyle: z.enum(CHAT_LAUNCHER_STYLES),
  launcherLabel: z.string().trim().max(40),
  assistantName: z.string().trim().max(60),
  logoKey: z.string().max(300).nullable(),
  welcome: z.string().trim().max(400),
  suggestions: z.array(z.string().trim().min(1).max(60)).max(MAX_SUGGESTIONS),
  autoOpenAfterSec: z.number().int().min(0).max(600).nullable(),
  askContactFirst: z.boolean(),
  sound: z.boolean(),
  poweredBy: z.boolean(),
}) satisfies z.ZodType<ChatDesign>;

const stepSchema = z.object({
  type: z.enum(CHAT_STEP_TYPES),
  text: z.string().trim().min(1).max(400),
  note: z.string().trim().max(300).optional(),
  tool: z.string().trim().max(40).optional(),
  part: z.string().trim().max(40).optional(),
  required: z.array(z.string().trim().max(30)).max(6).optional(),
  optionsFrom: z.string().trim().max(60).optional(),
}) satisfies z.ZodType<ChatScriptStep>;

const CONVERSATION_FILTERS = ["all", "needs_reply", "leads"] as const;
const RELEARN_LIMIT = { max: 3, windowMs: 10 * 60 * 1000, scope: "ai-chat-relearn" };
const SYNC_LIMIT = { max: 6, windowMs: 10 * 60 * 1000, scope: "ai-chat-sync" };

const statusOf = async (projectId: string, enabled: boolean) => {
  const [seen] = await db
    .select({ last: sql<Date | null>`max(${hubChatSeen.lastSeenAt})`, pages: count(), host: sql<string | null>`max(${hubChatSeen.host})` })
    .from(hubChatSeen)
    .where(eq(hubChatSeen.projectId, projectId));
  const lastSeenAt = seen?.last ? new Date(seen.last) : null;
  const status: "live" | "not_installed" | "paused" = !enabled ? "paused" : lastSeenAt ? "live" : "not_installed";
  return { status, lastSeenAt: lastSeenAt?.toISOString() ?? null, pages: seen?.pages ?? 0, host: seen?.host ?? null };
};

export const aiChatRouter = createTRPCRouter({
  // ─── Shared header + Design tab ─────────────────────────────
  settings: createTRPCRouter({
    get: projectProcedure.query(async ({ ctx }) => {
      const row = await ensureChatSettings(ctx.projectId);
      const install = await statusOf(ctx.projectId, row.enabled);
      return {
        enabled: row.enabled,
        published: publishedDesign(row),
        draft: draftDesign(row),
        pending: hasPendingDraft(row),
        publishedAt: row.publishedAt?.toISOString() ?? null,
        aiReady: isChatAiReady(),
        businessName: ctx.project.name,
        websiteUrl: ctx.project.websiteUrl,
        preview: widgetConfig(row, draftDesign(row), ctx.project.name, ctx.project.logoKey),
        projectLogoUrl: publicObjectUrl(ctx.project.logoKey),
        canEdit: ctx.role === "full-access" || (await isProjectOwnerOrAdmin(ctx.session.user, ctx.projectId)),
        ...install,
      };
    }),
    saveDraft: writeProcedure.input(z.object({ design: designSchema.partial() })).mutation(async ({ ctx, input }) => {
      const row = await ensureChatSettings(ctx.projectId);
      const draft = { ...(row.draft ?? {}), ...input.design };
      await db.update(hubChatSettings).set({ draft, updatedAt: new Date() }).where(eq(hubChatSettings.id, row.id));
      return { pending: hasPendingDraft({ ...row, draft }) };
    }),
    discardDraft: writeProcedure.mutation(async ({ ctx }) => {
      const row = await ensureChatSettings(ctx.projectId);
      await db.update(hubChatSettings).set({ draft: null, updatedAt: new Date() }).where(eq(hubChatSettings.id, row.id));
    }),
    publish: writeProcedure.mutation(async ({ ctx }) => publishChatDesign(ctx.projectId)),
    setEnabled: writeProcedure.input(z.object({ enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
      const row = await ensureChatSettings(ctx.projectId);
      await db.update(hubChatSettings).set({ enabled: input.enabled, updatedAt: new Date() }).where(eq(hubChatSettings.id, row.id));
    }),
    presignLogo: writeProcedure
      .input(z.object({ filename: z.string().min(1).max(200), contentType: z.string().regex(/^image\/(png|jpe?g|webp|svg\+xml)$/), contentLength: z.number().int().positive().max(2_000_000) }))
      .mutation(async ({ ctx, input }) => {
        const signed = await presignUpload({ ...input, path: `ai-chat/${ctx.projectId}`, naming: "uuid-filename" });
        return signed;
      }),
  }),

  // ─── Knowledge tab ──────────────────────────────────────────
  knowledge: createTRPCRouter({
    get: projectProcedure.query(async ({ ctx }) => {
      const settings = await ensureChatSettings(ctx.projectId);
      const sources = await db.query.hubChatKnowledgeSource.findMany({
        where: eq(hubChatKnowledgeSource.projectId, ctx.projectId),
        orderBy: [asc(hubChatKnowledgeSource.createdAt)],
      });
      const faqs = await db.query.hubChatFaq.findMany({
        where: eq(hubChatFaq.projectId, ctx.projectId),
        orderBy: [asc(hubChatFaq.sort), asc(hubChatFaq.createdAt)],
      });
      const pages = await learnedPages(ctx.projectId);
      const [open] = await db
        .select({ n: count() })
        .from(hubChatUnanswered)
        .where(and(eq(hubChatUnanswered.projectId, ctx.projectId), isNull(hubChatUnanswered.resolvedFaqId), isNull(hubChatUnanswered.dismissedAt)));
      const business = await db.query.hubProject.findFirst({
        where: eq(hubProject.id, ctx.projectId),
        columns: { name: true, phone: true, address: true, hours: true, websiteUrl: true },
      });
      return {
        website: sources.find((s) => s.type === "website") ?? null,
        files: sources.filter((s) => s.type === "file"),
        businessSynced: Boolean(business?.name || business?.phone || business?.address || business?.hours),
        websiteUrl: business?.websiteUrl ?? null,
        pages: pages.map((p) => ({ ...p, path: safePath(p.url), createdAt: p.createdAt.toISOString() })),
        faqs,
        talk: {
          tone: settings.tone,
          instructions: settings.instructions,
          languages: settings.languages,
          modelMode: settings.modelMode,
          bookingUrl: settings.bookingUrl,
        },
        openQuestions: open?.n ?? 0,
      };
    }),
    relearn: writeProcedure.mutation(async ({ ctx }) => {
      await rateLimit(RELEARN_LIMIT.max, RELEARN_LIMIT.windowMs, RELEARN_LIMIT.scope);
      const result = await learnWebsite(ctx.projectId, ctx.project.websiteUrl);
      if (result.error && !result.pages) throw new TRPCError({ code: "BAD_GATEWAY", message: result.error });
      return result;
    }),
    presignFile: writeProcedure
      .input(z.object({ filename: z.string().min(1).max(200), contentType: z.string().max(100), contentLength: z.number().int().positive().max(FILE_MAX_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (!fileKind(input.filename, input.contentType)) throw new TRPCError({ code: "BAD_REQUEST", message: UNSUPPORTED_FILE_MESSAGE });
        const key = `ai-chat/${ctx.projectId}/${crypto.randomUUID()}-${input.filename.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80)}`;
        return presignPrivatePut(key, input.contentType || "application/octet-stream", input.contentLength);
      }),
    ingestFile: writeProcedure
      .input(z.object({ key: z.string().min(1).max(300), filename: z.string().min(1).max(200), contentType: z.string().max(100) }))
      .mutation(async ({ ctx, input }) => {
        if (!input.key.startsWith(`ai-chat/${ctx.projectId}/`)) throw new TRPCError({ code: "FORBIDDEN" });
        const bytes = await getPrivateObjectBytes(input.key);
        if (!bytes) throw new TRPCError({ code: "NOT_FOUND", message: "The upload didn't finish. Try again." });
        if (bytes.byteLength > FILE_MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Files can be up to 10 MB." });
        let text = "";
        try {
          text = await extractFileText(bytes, input.filename, input.contentType);
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Couldn't read that file." });
        }
        const source = await addFileSource(ctx.projectId, { name: input.filename, key: input.key, bytes: bytes.byteLength, contentType: input.contentType }, text);
        return { id: source.id, chars: text.length };
      }),
    removeSource: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const source = await db.query.hubChatKnowledgeSource.findFirst({ where: and(eq(hubChatKnowledgeSource.id, input.id), eq(hubChatKnowledgeSource.projectId, ctx.projectId)) });
      if (!source) throw new TRPCError({ code: "NOT_FOUND" });
      await removeSource(ctx.projectId, input.id);
      if (source.type === "file" && source.meta.key) await deletePrivateObject(source.meta.key).catch(() => undefined);
    }),
    saveTalk: writeProcedure
      .input(
        z.object({
          tone: z.enum(CHAT_TONES).optional(),
          instructions: z.string().max(4000).optional(),
          languages: z.enum(CHAT_LANGUAGES).optional(),
          modelMode: z.enum(CHAT_MODEL_MODES).optional(),
          bookingUrl: z.string().trim().url().max(500).nullable().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const row = await ensureChatSettings(ctx.projectId);
        await db.update(hubChatSettings).set({ ...input, updatedAt: new Date() }).where(eq(hubChatSettings.id, row.id));
      }),
    faqs: createTRPCRouter({
      create: writeProcedure
        .input(z.object({ question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(1500), fromUnansweredId: z.string().uuid().optional() }))
        .mutation(async ({ ctx, input }) => {
          const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(hubChatFaq).where(eq(hubChatFaq.projectId, ctx.projectId));
          const [row] = await db.insert(hubChatFaq).values({ projectId: ctx.projectId, question: input.question, answer: input.answer, sort: n }).returning();
          if (input.fromUnansweredId) {
            await db.update(hubChatUnanswered).set({ resolvedFaqId: row!.id }).where(and(eq(hubChatUnanswered.id, input.fromUnansweredId), eq(hubChatUnanswered.projectId, ctx.projectId)));
          }
          return row!;
        }),
      update: writeProcedure
        .input(z.object({ id: z.string().uuid(), question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(1500) }))
        .mutation(async ({ ctx, input }) => {
          await db.update(hubChatFaq).set({ question: input.question, answer: input.answer, updatedAt: new Date() }).where(and(eq(hubChatFaq.id, input.id), eq(hubChatFaq.projectId, ctx.projectId)));
        }),
      delete: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
        await db.delete(hubChatFaq).where(and(eq(hubChatFaq.id, input.id), eq(hubChatFaq.projectId, ctx.projectId)));
      }),
    }),
    unanswered: createTRPCRouter({
      list: projectProcedure.query(({ ctx }) =>
        db.query.hubChatUnanswered.findMany({
          where: and(eq(hubChatUnanswered.projectId, ctx.projectId), isNull(hubChatUnanswered.resolvedFaqId), isNull(hubChatUnanswered.dismissedAt)),
          orderBy: [desc(hubChatUnanswered.createdAt)],
          limit: 50,
        })
      ),
      dismiss: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
        await db.update(hubChatUnanswered).set({ dismissedAt: new Date() }).where(and(eq(hubChatUnanswered.id, input.id), eq(hubChatUnanswered.projectId, ctx.projectId)));
      }),
    }),
  }),

  // ─── Product catalog (Knowledge tab) ────────────────────────
  catalog: createTRPCRouter({
    get: projectProcedure.query(async ({ ctx }) => {
      const catalogs = await catalogsFor(ctx.projectId);
      const shopify = await shopifyStoreFor(ctx.projectId);
      const manual = catalogs.find((c) => c.provider === "manual");
      const products = manual
        ? await db.query.hubChatProduct.findMany({ where: eq(hubChatProduct.catalogId, manual.id), orderBy: [desc(hubChatProduct.updatedAt)], limit: 200 })
        : [];
      // Public values, but still masked in the hub: the owner pastes them once.
      const mask = (v: string) => (v.length > 4 ? `${"•".repeat(Math.min(12, v.length - 4))}${v.slice(-4)}` : "••••");
      return {
        catalogs: catalogs.map((c) => ({
          ...c,
          lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
          config: c.config
            ? c.config.kind === "shopify_storefront"
              ? { kind: "shopify_storefront" as const, domain: c.config.domain, storefrontToken: mask(c.config.storefrontToken) }
              : { kind: "wix" as const, clientId: mask(c.config.clientId), wixKind: c.config.wixKind ?? null }
            : null,
        })),
        shopifyConnected: Boolean(shopify),
        shopDomain: shopify?.shopDomain ?? null,
        manualProducts: products,
        total: catalogs.reduce((n, c) => n + c.productCount, 0),
      };
    }),
    checkFeed: writeProcedure.input(z.object({ url: z.string().trim().min(1).max(500) })).mutation(async ({ input }) => {
      try {
        const { rows, format, fields } = await fetchFeed(input.url);
        const previews = rows.slice(0, 5).map((r, i) => mapFeedRow(r, {}, i, input.url));
        return {
          format,
          count: rows.length,
          fields,
          preview: previews.map((p) => p.product).filter(Boolean),
          problems: previews.flatMap((p) => p.problems).slice(0, 10),
        };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Couldn't read the feed." });
      }
    }),
    saveFeed: writeProcedure
      .input(
        z.object({
          url: z.string().trim().url().max(500),
          listingUrl: z.string().trim().url().max(500).nullable().optional(),
          fieldMap: z
            .object({
              id: z.string().max(80).optional(),
              name: z.string().max(80).optional(),
              price: z.string().max(80).optional(),
              currency: z.string().max(80).optional(),
              image: z.string().max(80).optional(),
              url: z.string().max(80).optional(),
              details: z.string().max(80).optional(),
              available: z.string().max(80).optional(),
              filters: z.array(z.string().max(40)).max(10).optional(),
            })
            .default({}),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await rateLimit(SYNC_LIMIT.max, SYNC_LIMIT.windowMs, SYNC_LIMIT.scope);
        const catalog = await ensureCatalog(ctx.projectId, "feed");
        await db
          .update(hubChatCatalog)
          .set({ feedUrl: input.url, listingUrl: input.listingUrl ?? null, fieldMap: input.fieldMap, updatedAt: new Date() })
          .where(eq(hubChatCatalog.id, catalog.id));
        try {
          return await syncFeedCatalog({ ...catalog, feedUrl: input.url, listingUrl: input.listingUrl ?? null, fieldMap: input.fieldMap });
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Sync failed." });
        }
      }),
    sync: writeProcedure.input(z.object({ provider: z.enum(CHAT_CATALOG_PROVIDERS) })).mutation(async ({ ctx, input }) => {
      await rateLimit(SYNC_LIMIT.max, SYNC_LIMIT.windowMs, SYNC_LIMIT.scope);
      const catalog = await ensureCatalog(ctx.projectId, input.provider);
      try {
        if (input.provider === "feed") return await syncFeedCatalog(catalog);
        if (input.provider === "manual") return { count: catalog.productCount };
        return await syncStoreCatalog(catalog, ctx.project.websiteUrl);
      } catch (error) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : "Sync failed." });
      }
    }),
    /** Try a store's public access before saving it: proves the token / client id and says what was found. */
    checkStore: writeProcedure
      .input(z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("shopify_storefront"), domain: z.string().trim().min(3).max(200), storefrontToken: z.string().trim().min(8).max(200) }),
        z.object({ kind: z.literal("wix"), clientId: z.string().trim().min(8).max(200) }),
      ]))
      .mutation(async ({ ctx, input }) => {
        try {
          if (input.kind === "shopify_storefront") {
            const v = await verifyShopify({ domain: normalizeShopDomain(input.domain), storefrontToken: input.storefrontToken });
            return { name: v.name, host: v.host, kind: "shopify_storefront" as const, hasProducts: v.hasProducts, count: null as number | null };
          }
          const found = await detectWixKind(input.clientId, ctx.project.websiteUrl);
          return { name: found.kind === "restaurants" ? "Wix Restaurants" : "Wix Stores", host: hostOf(ctx.project.websiteUrl), kind: found.kind, hasProducts: found.products.length > 0, count: found.products.length as number | null };
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Couldn't reach the store." });
        }
      }),
    /** Save a store's public access + the store skill, then sync. Masked values ("••••abcd") keep what is stored. */
    saveStore: writeProcedure
      .input(
        z.object({
          provider: z.enum(["shopify", "wix"]),
          config: z.discriminatedUnion("kind", [
            z.object({ kind: z.literal("shopify_storefront"), domain: z.string().trim().min(3).max(200), storefrontToken: z.string().trim().min(4).max(200) }),
            z.object({ kind: z.literal("wix"), clientId: z.string().trim().min(4).max(200) }),
          ]),
          listingUrl: z.string().trim().url().max(500).nullable().optional(),
          instructions: z.string().max(20_000).default(""),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await rateLimit(SYNC_LIMIT.max, SYNC_LIMIT.windowMs, SYNC_LIMIT.scope);
        const catalog = await ensureCatalog(ctx.projectId, input.provider);
        const prev = catalog.config;
        const keep = (next: string, old?: string) => (next.startsWith("•") && old ? old : next);
        const config =
          input.config.kind === "shopify_storefront"
            ? { kind: "shopify_storefront" as const, domain: normalizeShopDomain(input.config.domain), storefrontToken: keep(input.config.storefrontToken, prev?.kind === "shopify_storefront" ? prev.storefrontToken : undefined) }
            : { kind: "wix" as const, clientId: keep(input.config.clientId, prev?.kind === "wix" ? prev.clientId : undefined), ...(prev?.kind === "wix" && keep(input.config.clientId, prev.clientId) === prev.clientId && prev.wixKind ? { wixKind: prev.wixKind } : {}) };
        const patch = { config, instructions: input.instructions, listingUrl: input.listingUrl === undefined ? catalog.listingUrl : input.listingUrl, updatedAt: new Date() };
        await db.update(hubChatCatalog).set(patch).where(eq(hubChatCatalog.id, catalog.id));
        try {
          return await syncStoreCatalog({ ...catalog, ...patch }, ctx.project.websiteUrl);
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Sync failed." });
        }
      }),
    saveInstructions: writeProcedure
      .input(z.object({ provider: z.enum(["shopify", "wix"]), instructions: z.string().max(20_000) }))
      .mutation(async ({ ctx, input }) => {
        const catalog = await ensureCatalog(ctx.projectId, input.provider);
        await db.update(hubChatCatalog).set({ instructions: input.instructions, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
      }),
    setListingUrl: writeProcedure
      .input(z.object({ provider: z.enum(CHAT_CATALOG_PROVIDERS), listingUrl: z.string().trim().url().max(500).nullable() }))
      .mutation(async ({ ctx, input }) => {
        const catalog = await ensureCatalog(ctx.projectId, input.provider);
        await db.update(hubChatCatalog).set({ listingUrl: input.listingUrl, updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
      }),
    disconnect: writeProcedure.input(z.object({ provider: z.enum(CHAT_CATALOG_PROVIDERS) })).mutation(async ({ ctx, input }) => {
      const catalog = await db.query.hubChatCatalog.findFirst({ where: and(eq(hubChatCatalog.projectId, ctx.projectId), eq(hubChatCatalog.provider, input.provider)) });
      if (!catalog) return;
      await db.delete(hubChatProduct).where(eq(hubChatProduct.catalogId, catalog.id));
      await db.delete(hubChatCatalog).where(eq(hubChatCatalog.id, catalog.id));
    }),
    products: createTRPCRouter({
      save: writeProcedure
        .input(
          z.object({
            id: z.string().uuid().optional(),
            name: z.string().trim().min(1).max(120),
            price: z.number().nonnegative().max(10_000_000).nullable(),
            url: z.string().trim().url().max(500).nullable(),
            imageUrl: z.string().trim().url().max(500).nullable(),
            details: z.string().trim().max(160),
            available: z.boolean().default(true),
            attrs: z.record(z.string().max(30), z.string().max(80)).default({}),
          })
        )
        .mutation(async ({ ctx, input }) => {
          const catalog = await ensureCatalog(ctx.projectId, "manual");
          const existing = catalog.productCount
            ? await db.query.hubChatProduct.findMany({ where: eq(hubChatProduct.catalogId, catalog.id) })
            : [];
          const externalId = input.id ? existing.find((p) => p.id === input.id)?.externalId ?? crypto.randomUUID() : crypto.randomUUID();
          const next = existing
            .filter((p) => p.externalId !== externalId)
            .map((p) => ({ externalId: p.externalId, name: p.name, priceCents: p.priceCents, currency: p.currency, imageUrl: p.imageUrl, url: p.url, details: p.details, attrs: p.attrs, available: p.available }));
          next.push({
            externalId,
            name: input.name,
            priceCents: input.price == null ? null : Math.round(input.price * 100),
            currency: "USD",
            imageUrl: input.imageUrl,
            url: input.url,
            details: input.details,
            attrs: input.attrs,
            available: input.available,
          });
          await replaceProducts(catalog, next);
        }),
      delete: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
        const catalog = await ensureCatalog(ctx.projectId, "manual");
        await db.delete(hubChatProduct).where(and(eq(hubChatProduct.id, input.id), eq(hubChatProduct.catalogId, catalog.id)));
        const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(hubChatProduct).where(eq(hubChatProduct.catalogId, catalog.id));
        await db.update(hubChatCatalog).set({ productCount: n, status: n ? "ready" : "empty", updatedAt: new Date() }).where(eq(hubChatCatalog.id, catalog.id));
      }),
    }),
  }),

  // ─── Skills tab ─────────────────────────────────────────────
  skills: createTRPCRouter({
    list: projectProcedure.query(async ({ ctx }) => {
      const skills = await ensureSkills(ctx.projectId);
      const catalogs = await catalogsFor(ctx.projectId);
      const settings = await ensureChatSettings(ctx.projectId);
      const connected = catalogs.filter((c) => c.productCount > 0).map((c) => c.provider);
      return {
        skills,
        connections: {
          catalog: connected,
          bookingUrl: settings.bookingUrl,
          notifyEmail: await projectNotifyEmail(ctx.projectId),
        },
      };
    }),
    toggle: writeProcedure.input(z.object({ id: z.string().uuid(), enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
      const skill = await db.query.hubChatSkill.findFirst({ where: and(eq(hubChatSkill.id, input.id), eq(hubChatSkill.projectId, ctx.projectId)) });
      if (!skill) throw new TRPCError({ code: "NOT_FOUND" });
      if (skill.type === "answer") throw new TRPCError({ code: "BAD_REQUEST", message: "Answer questions is always on." });
      await db.update(hubChatSkill).set({ enabled: input.enabled, updatedAt: new Date() }).where(eq(hubChatSkill.id, input.id));
    }),
    saveScript: writeProcedure
      .input(
        z.object({
          id: z.string().uuid(),
          name: z.string().trim().min(1).max(60).optional(),
          description: z.string().trim().max(160).optional(),
          script: z.array(stepSchema).min(1).max(20),
          settings: z
            .object({
              perCarousel: z.number().int().min(2).max(10).optional(),
              cardDetails: z.string().max(80).optional(),
              openInNewTab: z.boolean().optional(),
              productButtons: z.array(z.string().max(30)).max(3).optional(),
            })
            .optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id, ...rest } = input;
        const r = await db
          .update(hubChatSkill)
          .set({ ...rest, updatedAt: new Date() })
          .where(and(eq(hubChatSkill.id, id), eq(hubChatSkill.projectId, ctx.projectId)))
          .returning({ id: hubChatSkill.id });
        if (!r.length) throw new TRPCError({ code: "NOT_FOUND" });
      }),
    create: writeProcedure.input(z.object({ name: z.string().trim().min(1).max(60) })).mutation(async ({ ctx, input }) => {
      const skills = await ensureSkills(ctx.projectId);
      if (skills.filter((s) => s.type === "custom").length >= 10) throw new TRPCError({ code: "BAD_REQUEST", message: "Up to 10 custom skills." });
      const [row] = await db
        .insert(hubChatSkill)
        .values({
          projectId: ctx.projectId,
          type: "custom",
          name: input.name,
          description: "A custom script the assistant follows.",
          script: [
            { type: "when", text: "Describe when this skill should start." },
            { type: "say", text: "What the assistant should say." },
          ],
          sort: skills.length,
        })
        .returning();
      return row!;
    }),
    reset: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const skill = await db.query.hubChatSkill.findFirst({ where: and(eq(hubChatSkill.id, input.id), eq(hubChatSkill.projectId, ctx.projectId)) });
      const def = skill && DEFAULT_SKILLS.find((d) => d.type === skill.type);
      if (!skill || !def) throw new TRPCError({ code: "NOT_FOUND" });
      await db.update(hubChatSkill).set({ name: def.name, description: def.description, script: def.script, updatedAt: new Date() }).where(eq(hubChatSkill.id, skill.id));
    }),
    delete: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const skill = await db.query.hubChatSkill.findFirst({ where: and(eq(hubChatSkill.id, input.id), eq(hubChatSkill.projectId, ctx.projectId)) });
      if (!skill) throw new TRPCError({ code: "NOT_FOUND" });
      if (skill.type !== "custom") throw new TRPCError({ code: "BAD_REQUEST", message: "Built-in skills can be turned off, not deleted." });
      await db.delete(hubChatSkill).where(eq(hubChatSkill.id, skill.id));
    }),
  }),

  // ─── Conversations tab ──────────────────────────────────────
  conversations: createTRPCRouter({
    stats: projectProcedure.input(z.object({ days: z.number().int().min(1).max(365).default(30) })).query(async ({ ctx, input }) => {
      const since = new Date(Date.now() - input.days * 86_400_000);
      const base = and(eq(hubChatConversation.projectId, ctx.projectId), eq(hubChatConversation.sandbox, false), gte(hubChatConversation.createdAt, since), gt(hubChatConversation.messageCount, 0));
      const rows = await db
        .select({ outcome: hubChatConversation.outcome, status: hubChatConversation.status, n: count() })
        .from(hubChatConversation)
        .where(base)
        .groupBy(hubChatConversation.outcome, hubChatConversation.status);
      const total = rows.reduce((n, r) => n + r.n, 0);
      const by = (o: string) => rows.filter((r) => r.outcome === o).reduce((n, r) => n + r.n, 0);
      const handed = rows.filter((r) => r.status === "human" || r.outcome === "needs_reply").reduce((n, r) => n + r.n, 0);
      return { total, answered: by("answered") + by("lead"), leads: by("lead"), handed };
    }),
    list: projectProcedure
      .input(z.object({ filter: z.enum(CONVERSATION_FILTERS).default("all"), search: z.string().trim().max(100).optional(), limit: z.number().int().min(1).max(100).default(50) }))
      .query(async ({ ctx, input }) => {
        const where = and(
          eq(hubChatConversation.projectId, ctx.projectId),
          eq(hubChatConversation.sandbox, false),
          gt(hubChatConversation.messageCount, 0),
          input.filter === "needs_reply" ? or(eq(hubChatConversation.outcome, "needs_reply"), eq(hubChatConversation.status, "human")) : undefined,
          input.filter === "leads" ? eq(hubChatConversation.outcome, "lead") : undefined,
          input.search
            ? or(ilike(hubChatConversation.contactName, `%${input.search}%`), ilike(hubChatConversation.contactPhone, `%${input.search}%`), ilike(hubChatConversation.contactEmail, `%${input.search}%`))
            : undefined
        );
        const rows = await db.query.hubChatConversation.findMany({ where, orderBy: [desc(hubChatConversation.lastMessageAt)], limit: input.limit });
        const lasts = rows.length
          ? await db
              .select({ conversationId: hubChatMessage.conversationId, text: hubChatMessage.text, role: hubChatMessage.role, seq: hubChatMessage.seq })
              .from(hubChatMessage)
              .where(
                and(
                  sql`${hubChatMessage.conversationId} in ${rows.map((r) => r.id)}`,
                  sql`${hubChatMessage.role} in ('visitor','assistant','human')`,
                  sql`${hubChatMessage.text} <> ''`
                )
              )
              .orderBy(desc(hubChatMessage.seq))
          : [];
        const lastBy = new Map<string, string>();
        for (const l of lasts) if (!lastBy.has(l.conversationId)) lastBy.set(l.conversationId, l.text);
        const [needs] = await db
          .select({ n: count() })
          .from(hubChatConversation)
          .where(and(eq(hubChatConversation.projectId, ctx.projectId), eq(hubChatConversation.sandbox, false), or(eq(hubChatConversation.outcome, "needs_reply"), eq(hubChatConversation.status, "human"))));
        return {
          needsReply: needs?.n ?? 0,
          items: rows.map((r) => ({
            id: r.id,
            name: r.contactName,
            preview: lastBy.get(r.id) ?? "",
            outcome: r.outcome,
            status: r.status,
            lastMessageAt: r.lastMessageAt.toISOString(),
            messageCount: r.messageCount,
          })),
        };
      }),
    get: projectProcedure.input(z.object({ id: z.string().uuid() })).query(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c || c.sandbox) throw new TRPCError({ code: "NOT_FOUND" });
      const messages = (await messagesFor(c.id)).map((m) => ({
        id: m.id,
        seq: m.seq,
        role: m.role,
        text: m.text,
        parts: sanitizeParts(m.parts),
        toolName: m.toolName,
        authorName: m.authorName,
        model: m.model,
        createdAt: m.createdAt.toISOString(),
      }));
      return {
        id: c.id,
        contact: { name: c.contactName, phone: c.contactPhone, email: c.contactEmail },
        status: c.status,
        outcome: c.outcome,
        startPage: c.startPage,
        messageCount: c.messageCount,
        skillsUsed: c.skillsUsed,
        leadId: c.leadId,
        model: c.modelUsed,
        humanName: c.humanName,
        tokens: c.inputTokens + c.outputTokens,
        createdAt: c.createdAt.toISOString(),
        messages,
      };
    }),
    takeOver: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      await takeOver(c, { id: ctx.user.id, name: ctx.user.name ?? null });
    }),
    reply: writeProcedure.input(z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(2000) })).mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      const row = await replyAsHuman(c, { id: ctx.user.id, name: ctx.user.name ?? null }, sanitizeText(input.text));
      return { id: row.id };
    }),
    handBack: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      await handBack(c);
    }),
    close: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      await closeConversation(c);
    }),
    delete: writeProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      await db.delete(hubChatMessage).where(eq(hubChatMessage.conversationId, c.id));
      await db.delete(hubChatUnanswered).where(eq(hubChatUnanswered.conversationId, c.id));
      await db.delete(hubChatConversation).where(eq(hubChatConversation.id, c.id));
    }),
    /** The visitor question + the assistant's answer around a message: prefills a Q&A. */
    improveAnswer: projectProcedure.input(z.object({ id: z.string().uuid(), messageId: z.string().uuid().optional() })).query(async ({ ctx, input }) => {
      const c = await conversationById(input.id, ctx.projectId);
      if (!c) throw new TRPCError({ code: "NOT_FOUND" });
      const rows = (await messagesFor(c.id)).filter((m) => m.role === "visitor" || m.role === "assistant");
      let idx = input.messageId ? rows.findIndex((m) => m.id === input.messageId) : -1;
      if (idx < 0) idx = rows.length - 1;
      const answer = rows.slice(0, idx + 1).reverse().find((m) => m.role === "assistant");
      const question = rows.slice(0, answer ? rows.indexOf(answer) : idx + 1).reverse().find((m) => m.role === "visitor");
      return { question: question?.text ?? "", answer: answer?.text ?? "" };
    }),
  }),

  // ─── Install tab ────────────────────────────────────────────
  install: projectProcedure.query(async ({ ctx }) => {
    const row = await ensureChatSettings(ctx.projectId);
    const status = await statusOf(ctx.projectId, row.enabled);
    return {
      ...status,
      projectId: ctx.projectId,
      snippet: embedSnippet(API_URL, ctx.projectId),
      devSnippet: DEV_API_SNIPPET,
      websiteHost: hostOf(ctx.project.websiteUrl),
      allowedDomains: row.allowedDomains,
      origins: ctx.project.origins ?? [],
    };
  }),
  setAllowedDomains: writeProcedure.input(z.object({ domains: z.array(z.string().trim().min(1).max(200)).max(10) })).mutation(async ({ ctx, input }) => {
    const row = await ensureChatSettings(ctx.projectId);
    const domains = [...new Set(input.domains.map((d) => hostOf(d)).filter((d): d is string => !!d))];
    await db.update(hubChatSettings).set({ allowedDomains: domains, updatedAt: new Date() }).where(eq(hubChatSettings.id, row.id));
    return domains;
  }),

  /** A sandbox token for the Test chat / Test your assistant panes (draft settings, dry-run tools). */
  test: createTRPCRouter({
    start: projectProcedure.mutation(async ({ ctx }) => {
      const secret = process.env.EDIT_TOKEN_SECRET;
      if (!secret) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "EDIT_TOKEN_SECRET is not set." });
      const row = await ensureChatSettings(ctx.projectId);
      return {
        token: signScopedToken({ scope: CHAT_SANDBOX_SCOPE, projectId: ctx.projectId }, secret, SANDBOX_TTL),
        apiUrl: API_URL,
      };
    }),
  }),

  /** Sidebar badge: chats waiting for a person. */
  attention: projectProcedure.query(async ({ ctx }) => {
    const [row] = await db
      .select({ n: count() })
      .from(hubChatConversation)
      .where(and(eq(hubChatConversation.projectId, ctx.projectId), eq(hubChatConversation.sandbox, false), eq(hubChatConversation.outcome, "needs_reply"), lt(hubChatConversation.needsReplyAt, new Date())));
    return { needsReply: row?.n ?? 0 };
  }),
});

const safePath = (url: string | null) => {
  if (!url) return "";
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};
