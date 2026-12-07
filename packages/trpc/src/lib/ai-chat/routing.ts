import type { ChatModelMode } from "@workspace/drizzle/schema";

import { CHAT_MODELS, type ChatModelId } from "./types";

// Model routing: the fast model answers everything; the smart model takes
// over for the rest of a conversation once a skill with real actions starts
// (or the fast model fumbled tool calls twice). Pure, tested.

export const ACTION_TOOLS = new Set(["search_products", "save_lead", "handoff", "create_checkout"]);

export const pickModel = (input: {
  modelMode: ChatModelMode;
  smart: boolean;
  invalidToolCalls: number;
}): ChatModelId => {
  if (input.modelMode === "fast") return CHAT_MODELS.fast;
  if (input.modelMode === "smart") return CHAT_MODELS.smart;
  if (input.smart || input.invalidToolCalls >= 2) return CHAT_MODELS.smart;
  return CHAT_MODELS.fast;
};

/** Whether this tool call flips the conversation to the smart model (auto mode). */
export const startsAction = (toolName: string, input: unknown) => {
  if (!ACTION_TOOLS.has(toolName)) return false;
  if (toolName === "search_products") {
    const i = (input ?? {}) as { filters?: Record<string, unknown>; minPriceCents?: unknown; maxPriceCents?: unknown };
    return Boolean((i.filters && Object.keys(i.filters).length) || i.minPriceCents != null || i.maxPriceCents != null);
  }
  return true;
};

export const modelLabel = (model: string | null) =>
  model === CHAT_MODELS.smart ? "Smart" : model === CHAT_MODELS.fast ? "Fast" : model ?? "—";
