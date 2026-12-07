import { z } from "zod";

// AI chat: the shapes shared by the engine, the public widget API and the
// hub. Pure types + zod, no server imports (the hub bundles this file).

export const CHAT_MODELS = {
  fast: "claude-haiku-5-5",
  smart: "claude-sonnet-5-5",
} as const;
export type ChatModelId = (typeof CHAT_MODELS)[keyof typeof CHAT_MODELS];

/** http(s) only: zod's url() would also accept javascript: and data: links. */
const httpUrl = z.string().url().refine((u) => /^https?:\/\//i.test(u), "http(s) URL");

/** A product card inside a carousel or a single product part. */
export const productCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.string(),
  details: z.string(),
  image: z.string(),
  url: z.string(),
});
export type ProductCard = z.infer<typeof productCardSchema>;

// Rich replies the server emits. The widget renders only these and ignores
// anything else (never raw HTML).
export const partSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("choices"), options: z.array(z.string().min(1).max(60)).min(1).max(4) }),
  z.object({
    type: z.literal("links"),
    items: z.array(z.object({ label: z.string().min(1).max(60), url: httpUrl })).min(1).max(4),
  }),
  z.object({
    type: z.literal("products"),
    label: z.string(),
    total: z.number().int().nonnegative(),
    moreUrl: httpUrl.optional(),
    items: z.array(productCardSchema).min(1).max(10),
  }),
  z.object({
    type: z.literal("product"),
    item: productCardSchema,
    images: z.array(z.string()).max(5),
    specs: z.array(z.object({ label: z.string(), value: z.string() })).max(6),
    buttons: z
      .array(z.object({ label: z.string(), url: httpUrl.optional(), say: z.string().optional() }))
      .max(3),
  }),
  z.object({
    type: z.literal("handoff"),
    event: z.enum(["requested", "joined", "left"]),
    name: z.string().optional(),
  }),
  z.object({ type: z.literal("meta"), text: z.string().max(120) }),
  // Tap-to-call / tap-to-email buttons: the business's own phone and email,
  // checked against the knowledge before they leave the server.
  z
    .object({
      type: z.literal("contact"),
      phone: z.string().min(7).max(40).optional(),
      email: z.string().email().max(200).optional(),
    })
    .refine((p) => p.phone || p.email, "phone or email"),
]);
export type Part = z.infer<typeof partSchema>;

/** Keeps only well-formed known parts. */
export const sanitizeParts = (parts: unknown): Part[] => {
  if (!Array.isArray(parts)) return [];
  const out: Part[] = [];
  for (const p of parts) {
    const r = partSchema.safeParse(p);
    if (r.success) out.push(r.data);
  }
  return out;
};

// ─── Server → widget stream events ──────────────────────────────

export type ChatStreamEvent =
  | { type: "typing" }
  | { type: "text.delta"; text: string }
  /** Replaces the bubble's text so far (kept for older widgets; the engine no longer sends it). */
  | { type: "text.replace"; text: string }
  | { type: "part"; part: Part }
  | { type: "meta"; text: string }
  | { type: "done"; messageId: string; text: string; parts: Part[] }
  | { type: "error"; message: string; code?: "rate_limited" | "busy" | "unavailable" | "too_long" }
  // Events stream (human takeover).
  | { type: "message"; id: string; seq: number; role: "human" | "assistant"; name?: string; text: string; parts: Part[] }
  | { type: "handoff.joined"; seq: number; name: string }
  | { type: "handoff.left"; seq: number }
  | { type: "ping" };

// ─── Model provider (Anthropic API in prod, Agent SDK in tests) ─

export type ChatTool = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export type ProviderMessage = { role: "user" | "assistant"; content: string | ContentBlock[] };

export type ProviderRequest = {
  model: ChatModelId;
  /** Ordered system blocks; `cache` marks a block as identical across turns (prompt caching). */
  system: { text: string; cache?: boolean }[];
  messages: ProviderMessage[];
  tools: ChatTool[];
  maxTokens: number;
  maxToolCalls: number;
  runTool: (name: string, input: unknown) => Promise<{ result: unknown; isError?: boolean }>;
  signal: AbortSignal;
};

export type ProviderEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_call"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; name: string; result: unknown; isError?: boolean }
  | {
      type: "usage";
      model: string;
      inputTokens: number;
      outputTokens: number;
      cacheRead?: number;
      cacheWrite?: number;
      costUsd?: number;
    }
  | { type: "done"; stopReason: string }
  | { type: "error"; message: string };

export type ChatProvider = {
  name: "anthropic" | "claude-cli";
  stream: (req: ProviderRequest) => AsyncIterable<ProviderEvent>;
};

/** Public config the widget fetches (GET /api/widget/config). */
export type WidgetConfig = {
  enabled: boolean;
  name: string;
  initial: string;
  logoUrl: string | null;
  status: string;
  accent: string;
  theme: "light" | "dark" | "auto";
  position: "right" | "left";
  launcherStyle: "round" | "label";
  launcherLabel: string;
  welcome: string;
  suggestions: string[];
  /** The client's booking page; "Book" buttons in the chat act like the site's own Book button. */
  bookingUrl: string | null;
  /** Business phone/email for the "we're away" fallback when the plan's daily chat cap is hit. */
  contact: { phone: string | null; email: string | null };
  behavior: {
    autoOpenAfterSec: number | null;
    askContactFirst: boolean;
    sound: boolean;
    poweredBy: boolean;
  };
};
